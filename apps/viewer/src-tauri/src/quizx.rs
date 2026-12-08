use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{BufReader, Read, Seek, SeekFrom};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use anyhow::{anyhow, Context, Result};

const MAX_COMPRESSED_BYTES: u64 = 500 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES: u64 = 1024 * 1024 * 1024;
const MAX_ENTRY_COUNT: usize = 1_000;
const MAX_JSON_BYTES: u64 = 10 * 1024 * 1024;
const MAX_PATH_LENGTH: usize = 260;
const MAX_COMPRESSION_RATIO: u64 = 100;
const RATIO_CHECK_MIN_BYTES: u64 = 1024 * 1024;

const FORBIDDEN_EXTENSIONS: &[&str] = &[
    ".html", ".htm", ".js", ".mjs", ".exe", ".bat", ".cmd", ".ps1", ".sh", ".vbs",
];

const ALLOWED_DIR_ENTRIES: &[&str] = &[
    "assets/",
    "assets/images/",
    "assets/audio/",
    "assets/videos/",
];

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct OpenQuizxResponse {
    pub manifest: serde_json::Value,
    pub quiz: serde_json::Value,
    #[serde(rename = "assetsBase64")]
    pub assets_base64: HashMap<String, String>,
    pub warnings: Vec<serde_json::Value>,
}

fn has_basic_safe_path_chars(path: &str) -> bool {
    if path.is_empty()
        || path.len() > MAX_PATH_LENGTH
        || path.contains('\0')
        || path.contains('\\')
        || path.contains(':')
        || path.starts_with('/')
    {
        return false;
    }

    if path.split('/').any(|seg| seg == "..") {
        return false;
    }

    let p = std::path::Path::new(path);
    if p.is_absolute() {
        return false;
    }
    for component in p.components() {
        match component {
            std::path::Component::ParentDir
            | std::path::Component::RootDir
            | std::path::Component::Prefix(_) => return false,
            _ => {}
        }
    }

    true
}

fn is_safe_path(path: &str) -> bool {
    if !has_basic_safe_path_chars(path) || path.ends_with('/') {
        return false;
    }

    let lower = path.to_ascii_lowercase();
    if FORBIDDEN_EXTENSIONS.iter().any(|ext| lower.ends_with(ext)) {
        return false;
    }

    if path == "manifest.json" || path == "quiz.json" {
        return true;
    }

    for prefix in ["assets/images/", "assets/audio/", "assets/videos/"] {
        if let Some(rest) = path.strip_prefix(prefix) {
            return !rest.is_empty() && !rest.split('/').any(|seg| seg.is_empty() || seg == ".");
        }
    }

    false
}

fn parse_major_minor(version: &str) -> Option<(u64, u64)> {
    let mut parts = version.split('.');
    let major_str = parts.next()?;
    let minor_str = parts.next()?;
    if parts.next().is_some() {
        return None;
    }
    let major = major_str.parse::<u64>().ok()?;
    let minor = minor_str.parse::<u64>().ok()?;
    Some((major, minor))
}

pub fn sha256_hex(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    hex::encode(hasher.finalize())
}

const MAX_ZIP_COMMENT_BYTES: u64 = 65_535;
const EOCD_MIN_LEN: u64 = 22;
const MAX_CD_BYTES: u64 = 16 * 1024 * 1024; // Bounded 16 MB limit for central directory

/// Validates ZIP End-of-Central-Directory (EOCD) and Central Directory (CD) headers
/// directly from the archive bytes before `zip::ZipArchive` can collapse duplicate names.
fn validate_zip_central_directory<R: Read + Seek>(reader: &mut R, file_len: u64) -> Result<()> {
    if file_len < EOCD_MIN_LEN {
        return Err(anyhow!("Archive too small to contain ZIP End of Central Directory"));
    }
    if file_len > MAX_COMPRESSED_BYTES {
        return Err(anyhow!("Package exceeds maximum compressed size (500 MB)"));
    }

    let tail_len_u64 = file_len.min(EOCD_MIN_LEN + MAX_ZIP_COMMENT_BYTES);
    let tail_start = file_len
        .checked_sub(tail_len_u64)
        .ok_or_else(|| anyhow!("Invalid archive tail offset"))?;
    let tail_len = usize::try_from(tail_len_u64)
        .map_err(|_| anyhow!("Invalid archive tail length"))?;

    reader
        .seek(SeekFrom::Start(tail_start))
        .context("Failed to seek to ZIP End of Central Directory region")?;
    let mut tail = vec![0u8; tail_len];
    reader
        .read_exact(&mut tail)
        .context("Failed to read ZIP End of Central Directory region")?;

    // Scan backwards for EOCD signature PK\x05\x06 whose comment length reaches exact EOF.
    let mut eocd_pos: Option<usize> = None;
    if tail.len() >= EOCD_MIN_LEN as usize {
        for pos in (0..=tail.len() - (EOCD_MIN_LEN as usize)).rev() {
            if &tail[pos..pos + 4] == b"PK\x05\x06" {
                let comment_len = u16::from_le_bytes([tail[pos + 20], tail[pos + 21]]) as usize;
                if pos + (EOCD_MIN_LEN as usize) + comment_len == tail.len() {
                    eocd_pos = Some(pos);
                    break;
                }
            }
        }
    }

    let pos = eocd_pos.ok_or_else(|| anyhow!("Missing or truncated ZIP End of Central Directory"))?;
    let eocd = &tail[pos..pos + (EOCD_MIN_LEN as usize)];
    let eocd_abs_offset = tail_start
        .checked_add(pos as u64)
        .ok_or_else(|| anyhow!("EOCD offset overflow"))?;

    let disk_num = u16::from_le_bytes([eocd[4], eocd[5]]);
    let cd_start_disk = u16::from_le_bytes([eocd[6], eocd[7]]);
    if disk_num != 0 || cd_start_disk != 0 {
        return Err(anyhow!("Multi-disk ZIP archives are not supported"));
    }

    let disk_entries = u16::from_le_bytes([eocd[8], eocd[9]]);
    let total_entries = u16::from_le_bytes([eocd[10], eocd[11]]);
    if disk_entries != total_entries {
        return Err(anyhow!("Inconsistent ZIP central directory entry counts"));
    }
    if total_entries == u16::MAX {
        return Err(anyhow!("ZIP64 archives are not supported"));
    }
    if (total_entries as usize) > MAX_ENTRY_COUNT {
        return Err(anyhow!(
            "Package has too many entries ({} > {})",
            total_entries,
            MAX_ENTRY_COUNT
        ));
    }

    let cd_size_raw = u32::from_le_bytes([eocd[12], eocd[13], eocd[14], eocd[15]]);
    let cd_offset_raw = u32::from_le_bytes([eocd[16], eocd[17], eocd[18], eocd[19]]);
    if cd_size_raw == u32::MAX || cd_offset_raw == u32::MAX {
        return Err(anyhow!("ZIP64 central directory offsets are not supported"));
    }

    let cd_size = cd_size_raw as u64;
    let cd_offset = cd_offset_raw as u64;
    if cd_size > MAX_CD_BYTES {
        return Err(anyhow!("ZIP central directory exceeds maximum allowed size"));
    }

    let cd_end = cd_offset
        .checked_add(cd_size)
        .ok_or_else(|| anyhow!("ZIP central directory offset/size overflow"))?;
    if cd_end > eocd_abs_offset {
        return Err(anyhow!("Invalid ZIP central directory bounds"));
    }

    let cd_size_usize = usize::try_from(cd_size)
        .map_err(|_| anyhow!("ZIP central directory size overflow"))?;
    reader
        .seek(SeekFrom::Start(cd_offset))
        .context("Failed to seek to ZIP central directory")?;
    let mut cd_buf = vec![0u8; cd_size_usize];
    reader
        .read_exact(&mut cd_buf)
        .context("Failed to read ZIP central directory")?;

    let mut cursor: usize = 0;
    let mut seen_cd_names: HashSet<String> = HashSet::with_capacity(total_entries as usize);

    for _ in 0..total_entries {
        let header_fixed_end = cursor
            .checked_add(46)
            .ok_or_else(|| anyhow!("Central directory cursor overflow"))?;
        if header_fixed_end > cd_buf.len() {
            return Err(anyhow!("Truncated central directory entry header"));
        }
        if &cd_buf[cursor..cursor + 4] != b"PK\x01\x02" {
            return Err(anyhow!("Invalid central directory entry signature"));
        }

        let name_len = u16::from_le_bytes([cd_buf[cursor + 28], cd_buf[cursor + 29]]) as usize;
        let extra_len = u16::from_le_bytes([cd_buf[cursor + 30], cd_buf[cursor + 31]]) as usize;
        let comment_len = u16::from_le_bytes([cd_buf[cursor + 32], cd_buf[cursor + 33]]) as usize;

        let name_end = header_fixed_end
            .checked_add(name_len)
            .ok_or_else(|| anyhow!("Central directory filename length overflow"))?;
        let entry_end = name_end
            .checked_add(extra_len)
            .and_then(|v| v.checked_add(comment_len))
            .ok_or_else(|| anyhow!("Central directory variable field length overflow"))?;

        if entry_end > cd_buf.len() {
            return Err(anyhow!("Malformed central directory entry length exceeds central directory"));
        }

        let name = std::str::from_utf8(&cd_buf[header_fixed_end..name_end])
            .context("Central directory entry filename is not valid UTF-8")?;

        if !seen_cd_names.insert(name.to_string()) {
            return Err(anyhow!("Duplicate entry in ZIP central directory: {:?}", name));
        }

        cursor = entry_end;
    }

    if cursor != cd_buf.len() {
        return Err(anyhow!("Central directory size does not match parsed entries"));
    }

    Ok(())
}

pub fn open_quizx_package(path: &str) -> Result<OpenQuizxResponse> {
    let metadata = std::fs::metadata(path)
        .with_context(|| format!("Cannot access file: {}", path))?;
    let file_len = metadata.len();
    if file_len > MAX_COMPRESSED_BYTES {
        return Err(anyhow!("Package exceeds maximum compressed size (500 MB)"));
    }

    let file = File::open(path)
        .with_context(|| format!("Cannot open file: {}", path))?;
    let mut reader = BufReader::new(file);

    let mut magic = [0u8; 4];
    if reader.read_exact(&mut magic).is_err() || &magic != b"PK\x03\x04" {
        return Err(anyhow!("File is not a valid ZIP/quizx archive"));
    }

    validate_zip_central_directory(&mut reader, file_len)?;

    reader.seek(SeekFrom::Start(0))
        .context("Failed to rewind archive reader")?;

    let mut archive = zip::ZipArchive::new(reader)
        .context("Failed to open ZIP archive")?;

    if archive.len() > MAX_ENTRY_COUNT {
        return Err(anyhow!(
            "Package has too many entries ({} > {})",
            archive.len(),
            MAX_ENTRY_COUNT
        ));
    }

    let mut total_uncompressed: u64 = 0;
    let mut seen_names: HashSet<String> = HashSet::with_capacity(archive.len());
    let mut manifest_bytes: Option<Vec<u8>> = None;
    let mut quiz_bytes: Option<Vec<u8>> = None;
    let mut asset_map: HashMap<String, Vec<u8>> = HashMap::new();

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)
            .with_context(|| format!("Failed to read ZIP entry {}", i))?;

        let raw_name = entry.name().to_string();

        if !seen_names.insert(raw_name.clone()) {
            return Err(anyhow!("Duplicate entry in package: {:?}", raw_name));
        }

        if raw_name.ends_with('/') {
            if !has_basic_safe_path_chars(&raw_name) || !ALLOWED_DIR_ENTRIES.contains(&raw_name.as_str()) {
                return Err(anyhow!("Unsafe or disallowed directory in package: {:?}", raw_name));
            }
            continue;
        }

        if !is_safe_path(&raw_name) {
            return Err(anyhow!("Unsafe or disallowed path in package: {:?}", raw_name));
        }

        let remaining_budget = MAX_UNCOMPRESSED_BYTES.saturating_sub(total_uncompressed);
        let is_json_entry = raw_name == "manifest.json" || raw_name == "quiz.json";
        let entry_limit = if is_json_entry {
            remaining_budget.min(MAX_JSON_BYTES)
        } else {
            remaining_budget
        };

        let mut data = Vec::new();
        (&mut entry)
            .take(entry_limit + 1)
            .read_to_end(&mut data)
            .with_context(|| format!("Failed to read entry: {}", raw_name))?;

        let actual_size = data.len() as u64;
        if actual_size > entry_limit {
            if is_json_entry && actual_size > MAX_JSON_BYTES {
                return Err(anyhow!("{} exceeds 10 MB limit", raw_name));
            }
            return Err(anyhow!("Package uncompressed size exceeds 1 GB limit"));
        }

        total_uncompressed += actual_size;

        if actual_size > RATIO_CHECK_MIN_BYTES {
            let compressed_size = entry.compressed_size();
            if actual_size > compressed_size.saturating_mul(MAX_COMPRESSION_RATIO) {
                return Err(anyhow!(
                    "Entry {:?} exceeds maximum compression ratio ({}:1)",
                    raw_name,
                    MAX_COMPRESSION_RATIO
                ));
            }
        }

        match raw_name.as_str() {
            "manifest.json" => manifest_bytes = Some(data),
            "quiz.json" => quiz_bytes = Some(data),
            _ => {
                asset_map.insert(raw_name, data);
            }
        }
    }

    let manifest_data = manifest_bytes.ok_or_else(|| anyhow!("Missing manifest.json in package"))?;
    let quiz_data = quiz_bytes.ok_or_else(|| anyhow!("Missing quiz.json in package"))?;

    let manifest: serde_json::Value = serde_json::from_slice(&manifest_data)
        .context("manifest.json is not valid JSON")?;

    let format_name = manifest.get("format")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if format_name != "quizora-quizx" {
        return Err(anyhow!("Invalid format: {:?}", format_name));
    }

    let format_version = manifest.get("formatVersion")
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow!("VERSION_INCOMPATIBLE: missing formatVersion"))?;
    let (major, minor) = parse_major_minor(format_version)
        .ok_or_else(|| anyhow!("VERSION_INCOMPATIBLE: invalid formatVersion {:?}", format_version))?;
    if major != 1 {
        return Err(anyhow!(
            "VERSION_INCOMPATIBLE: unsupported formatVersion {} (expected 1.x)",
            format_version
        ));
    }

    let mut warnings: Vec<serde_json::Value> = Vec::new();
    if minor != 0 {
        warnings.push(serde_json::json!({
            "code": "VERSION_WARNING",
            "message": format!("Package formatVersion {} differs from supported minor version 1.0", format_version)
        }));
    }

    if let Some(checksum_val) = manifest.get("checksum") {
        let expected_checksum = checksum_val
            .as_str()
            .ok_or_else(|| anyhow!("Invalid checksum field in manifest.json"))?;
        let actual_checksum = sha256_hex(&quiz_data);
        if !actual_checksum.eq_ignore_ascii_case(expected_checksum) {
            return Err(anyhow!("quiz.json checksum mismatch — package may be corrupted"));
        }
    } else {
        warnings.push(serde_json::json!({
            "code": "NO_CHECKSUM",
            "message": "Package has no quiz.json checksum for integrity verification"
        }));
    }

    let quiz: serde_json::Value = serde_json::from_slice(&quiz_data)
        .context("quiz.json is not valid JSON")?;

    let assets_base64: HashMap<String, String> = asset_map
        .into_iter()
        .map(|(path, data)| (path, base64::Engine::encode(&base64::engine::general_purpose::STANDARD, &data)))
        .collect();

    Ok(OpenQuizxResponse {
        manifest,
        quiz,
        assets_base64,
        warnings,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;
    use zip::CompressionMethod;

    fn write_temp_zip(name: &str, entries: &[(&str, &[u8], CompressionMethod)]) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join("quizora_quizx_tests");
        std::fs::create_dir_all(&dir).unwrap();
        let unique = format!("{}_{}_{}.quizx", name, std::process::id(), uuid::Uuid::new_v4());
        let path = dir.join(unique);
        let file = File::create(&path).unwrap();
        let mut writer = zip::ZipWriter::new(file);
        for (entry_name, data, method) in entries {
            let options = SimpleFileOptions::default().compression_method(*method);
            writer.start_file(*entry_name, options).unwrap();
            writer.write_all(data).unwrap();
        }
        writer.finish().unwrap();
        path
    }

    fn valid_manifest(quiz_bytes: &[u8], format_version: &str) -> Vec<u8> {
        serde_json::to_vec(&serde_json::json!({
            "format": "quizora-quizx",
            "formatVersion": format_version,
            "packageId": "11111111-1111-4111-8111-111111111111",
            "title": "Sample Quiz",
            "contentFile": "quiz.json",
            "checksum": sha256_hex(quiz_bytes),
            "questionCount": 1,
            "hasMedia": true
        }))
        .unwrap()
    }

    #[test]
    fn test_is_safe_path() {
        assert!(is_safe_path("manifest.json"));
        assert!(is_safe_path("quiz.json"));
        assert!(is_safe_path("assets/images/logo.png"));
        assert!(is_safe_path("assets/audio/intro.mp3"));
        assert!(is_safe_path("assets/videos/clip.mp4"));

        assert!(!is_safe_path(""));
        assert!(!is_safe_path("../secret.txt"));
        assert!(!is_safe_path("assets/../../etc/passwd"));
        assert!(!is_safe_path("/etc/passwd"));
        assert!(!is_safe_path("file\0.json"));
        assert!(!is_safe_path("assets\\images\\logo.png"));
        assert!(!is_safe_path("C:/windows/system32/cmd.exe"));
        assert!(!is_safe_path("other/file.png"));
        assert!(!is_safe_path("assets/images/"));
        assert!(!is_safe_path("assets/images/xss.html"));
        assert!(!is_safe_path("assets/images/script.JS"));
        assert!(!is_safe_path("assets/audio/run.ps1"));
        assert!(!is_safe_path(&format!("assets/images/{}.png", "a".repeat(250))));
    }

    #[test]
    fn test_sha256_hex() {
        let digest = sha256_hex(b"quizora");
        assert_eq!(digest.len(), 64);
        assert_eq!(digest, sha256_hex(b"quizora"));
        assert_ne!(digest, sha256_hex(b"quizora2"));
    }

    #[test]
    fn test_rejects_missing_file() {
        let res = open_quizx_package("nonexistent_file_12345.quizx");
        assert!(res.is_err());
    }

    #[test]
    fn test_valid_quizora_quizx_package() {
        let quiz = br#"{"id":"q1","title":"Demo","questions":[]}"#;
        let manifest = valid_manifest(quiz, "1.0");
        let img = b"PNGDATA";
        let path = write_temp_zip(
            "valid",
            &[
                ("manifest.json", &manifest, CompressionMethod::Deflated),
                ("quiz.json", quiz, CompressionMethod::Deflated),
                ("assets/images/logo.png", img, CompressionMethod::Stored),
            ],
        );

        let res = open_quizx_package(path.to_str().unwrap()).expect("valid package should open");
        let _ = std::fs::remove_file(&path);

        assert_eq!(res.manifest["format"], "quizora-quizx");
        assert_eq!(res.quiz["id"], "q1");
        assert!(res.assets_base64.contains_key("assets/images/logo.png"));
        assert!(res.warnings.is_empty());
    }

    #[test]
    fn test_minor_version_emits_warning_and_major_rejected() {
        let quiz = br#"{"id":"q1"}"#;
        let manifest_minor = valid_manifest(quiz, "1.2");
        let path_minor = write_temp_zip(
            "minor_warn",
            &[
                ("manifest.json", &manifest_minor, CompressionMethod::Stored),
                ("quiz.json", quiz, CompressionMethod::Stored),
            ],
        );
        let res_minor = open_quizx_package(path_minor.to_str().unwrap()).expect("1.2 should open with warning");
        let _ = std::fs::remove_file(&path_minor);
        assert!(res_minor.warnings.iter().any(|w| w["code"] == "VERSION_WARNING"));

        let manifest_major = valid_manifest(quiz, "2.0");
        let path_major = write_temp_zip(
            "major_err",
            &[
                ("manifest.json", &manifest_major, CompressionMethod::Stored),
                ("quiz.json", quiz, CompressionMethod::Stored),
            ],
        );
        let err_major = open_quizx_package(path_major.to_str().unwrap()).unwrap_err();
        let _ = std::fs::remove_file(&path_major);
        assert!(err_major.to_string().contains("VERSION_INCOMPATIBLE"));
    }

    #[test]
    fn test_format_and_checksum_mismatch() {
        let quiz = br#"{"id":"q1"}"#;
        let bad_format = serde_json::to_vec(&serde_json::json!({
            "format": "quizora-package",
            "formatVersion": "1.0",
            "checksum": sha256_hex(quiz)
        }))
        .unwrap();
        let path_fmt = write_temp_zip(
            "bad_fmt",
            &[
                ("manifest.json", &bad_format, CompressionMethod::Stored),
                ("quiz.json", quiz, CompressionMethod::Stored),
            ],
        );
        let res_fmt = open_quizx_package(path_fmt.to_str().unwrap());
        let _ = std::fs::remove_file(&path_fmt);
        assert!(res_fmt.is_err());

        let bad_checksum = serde_json::to_vec(&serde_json::json!({
            "format": "quizora-quizx",
            "formatVersion": "1.0",
            "checksum": "0".repeat(64)
        }))
        .unwrap();
        let path_chk = write_temp_zip(
            "bad_chk",
            &[
                ("manifest.json", &bad_checksum, CompressionMethod::Stored),
                ("quiz.json", quiz, CompressionMethod::Stored),
            ],
        );
        let res_chk = open_quizx_package(path_chk.to_str().unwrap());
        let _ = std::fs::remove_file(&path_chk);
        assert!(res_chk.is_err());
    }

    #[test]
    fn test_rejects_disallowed_and_traversal_paths_in_archive() {
        let quiz = br#"{"id":"q1"}"#;
        let manifest = valid_manifest(quiz, "1.0");
        let path = write_temp_zip(
            "bad_path",
            &[
                ("manifest.json", &manifest, CompressionMethod::Stored),
                ("quiz.json", quiz, CompressionMethod::Stored),
                ("assets/images/evil.html", b"<script>alert(1)</script>", CompressionMethod::Stored),
            ],
        );
        let res = open_quizx_package(path.to_str().unwrap());
        let _ = std::fs::remove_file(&path);
        assert!(res.is_err());
    }

    #[test]
    fn test_rejects_duplicate_entry() {
        let quiz = br#"{"id":"q1"}"#;
        let manifest = valid_manifest(quiz, "1.0");
        let path = write_temp_zip(
            "dup",
            &[
                ("manifest.json", &manifest, CompressionMethod::Stored),
                ("quiz.json", quiz, CompressionMethod::Stored),
                ("assets/images/a.png", b"1", CompressionMethod::Stored),
                ("assets/images/b.png", b"2", CompressionMethod::Stored),
            ],
        );
        let _guard = TempFileGuard(path.clone());

        // Patch the second distinct entry name to duplicate "assets/images/a.png"
        // in both local file header and central directory (ZipWriter rejects duplicate
        // names during archive creation).
        let mut raw_zip = std::fs::read(&path).unwrap();
        let needle = b"assets/images/b.png";
        let replacement = b"assets/images/a.png";
        let mut patched = 0usize;
        for i in 0..=raw_zip.len().saturating_sub(needle.len()) {
            if &raw_zip[i..i + needle.len()] == needle {
                raw_zip[i..i + needle.len()].copy_from_slice(replacement);
                patched += 1;
            }
        }
        assert_eq!(patched, 2, "expected local and central-directory occurrences");
        std::fs::write(&path, &raw_zip).unwrap();

        let res = open_quizx_package(path.to_str().unwrap());
        let _ = std::fs::remove_file(&path);
        assert!(res.is_err());
        let err_chain = format!("{:#}", res.unwrap_err());
        assert!(
            err_chain.contains("Duplicate") || err_chain.contains("duplicate"),
            "unexpected error chain: {}",
            err_chain
        );
    }

    #[test]
    fn test_rejects_oversized_json_entry() {
        let quiz = br#"{"id":"q1"}"#;
        let manifest = valid_manifest(quiz, "1.0");
        let huge_quiz = vec![b' '; (MAX_JSON_BYTES as usize) + 64];
        let path = write_temp_zip(
            "oversized_json",
            &[
                ("manifest.json", &manifest, CompressionMethod::Deflated),
                ("quiz.json", &huge_quiz, CompressionMethod::Deflated),
            ],
        );
        let res = open_quizx_package(path.to_str().unwrap());
        let _ = std::fs::remove_file(&path);
        assert!(res.is_err());
        assert!(res.unwrap_err().to_string().contains("10 MB"));
    }

    #[test]
    fn test_rejects_high_compression_ratio() {
        let quiz = br#"{"id":"q1"}"#;
        let manifest = valid_manifest(quiz, "1.0");
        // 2 MB of zeros compresses to ~2 KB with Deflate (ratio ~1000:1 > 100:1)
        let zeros = vec![0u8; 2 * 1024 * 1024];
        let path = write_temp_zip(
            "bomb",
            &[
                ("manifest.json", &manifest, CompressionMethod::Stored),
                ("quiz.json", quiz, CompressionMethod::Stored),
                ("assets/images/bomb.png", &zeros, CompressionMethod::Deflated),
            ],
        );
        let res = open_quizx_package(path.to_str().unwrap());
        let _ = std::fs::remove_file(&path);
        assert!(res.is_err());
        assert!(res.unwrap_err().to_string().contains("compression ratio"));
    }

    struct TempFileGuard(std::path::PathBuf);
    impl Drop for TempFileGuard {
        fn drop(&mut self) {
            let _ = std::fs::remove_file(&self.0);
        }
    }

    #[test]
    fn test_allows_zip_comment_with_eocd_like_bytes() {
        let quiz = br#"{"id":"q1"}"#;
        let manifest = valid_manifest(quiz, "1.0");
        let path = write_temp_zip(
            "eocd_comment",
            &[
                ("manifest.json", &manifest, CompressionMethod::Stored),
                ("quiz.json", quiz, CompressionMethod::Stored),
            ],
        );
        let _guard = TempFileGuard(path.clone());

        // Append a ZIP comment containing a spoofed PK\x05\x06 signature and update EOCD comment_len
        let mut raw = std::fs::read(&path).unwrap();
        let eocd_offset = raw.windows(4).rposition(|w| w == b"PK\x05\x06").unwrap();
        let fake_comment = b"comment with PK\x05\x06\x00\x00\x00\x00\xff\xff\xff\xff";
        let comment_len_bytes = (fake_comment.len() as u16).to_le_bytes();
        raw[eocd_offset + 20] = comment_len_bytes[0];
        raw[eocd_offset + 21] = comment_len_bytes[1];
        raw.extend_from_slice(fake_comment);
        std::fs::write(&path, &raw).unwrap();

        let res = open_quizx_package(path.to_str().unwrap());
        assert!(res.is_ok(), "valid archive with EOCD-like comment failed: {:?}", res.err());
    }

    #[test]
    fn test_rejects_truncated_eocd() {
        let quiz = br#"{"id":"q1"}"#;
        let manifest = valid_manifest(quiz, "1.0");
        let path = write_temp_zip(
            "trunc_eocd",
            &[
                ("manifest.json", &manifest, CompressionMethod::Stored),
                ("quiz.json", quiz, CompressionMethod::Stored),
            ],
        );
        let _guard = TempFileGuard(path.clone());

        let mut raw = std::fs::read(&path).unwrap();
        raw.truncate(raw.len() - 5);
        std::fs::write(&path, &raw).unwrap();

        let res = open_quizx_package(path.to_str().unwrap());
        assert!(res.is_err());
    }

    #[test]
    fn test_rejects_invalid_central_directory_offset_and_size() {
        let quiz = br#"{"id":"q1"}"#;
        let manifest = valid_manifest(quiz, "1.0");
        let path = write_temp_zip(
            "bad_cd_bounds",
            &[
                ("manifest.json", &manifest, CompressionMethod::Stored),
                ("quiz.json", quiz, CompressionMethod::Stored),
            ],
        );
        let _guard = TempFileGuard(path.clone());

        let mut raw = std::fs::read(&path).unwrap();
        let eocd_offset = raw.windows(4).rposition(|w| w == b"PK\x05\x06").unwrap();
        // Set cd_offset past eocd_offset
        let bad_offset = (raw.len() as u32).to_le_bytes();
        raw[eocd_offset + 16..eocd_offset + 20].copy_from_slice(&bad_offset);
        std::fs::write(&path, &raw).unwrap();

        let res = open_quizx_package(path.to_str().unwrap());
        assert!(res.is_err());
        assert!(res.unwrap_err().to_string().contains("bounds"));
    }

    #[test]
    fn test_rejects_entry_count_exceeding_limit() {
        let quiz = br#"{"id":"q1"}"#;
        let manifest = valid_manifest(quiz, "1.0");
        let path = write_temp_zip(
            "too_many_entries",
            &[
                ("manifest.json", &manifest, CompressionMethod::Stored),
                ("quiz.json", quiz, CompressionMethod::Stored),
            ],
        );
        let _guard = TempFileGuard(path.clone());

        let mut raw = std::fs::read(&path).unwrap();
        let eocd_offset = raw.windows(4).rposition(|w| w == b"PK\x05\x06").unwrap();
        let over_limit = ((MAX_ENTRY_COUNT as u16) + 1).to_le_bytes();
        raw[eocd_offset + 8..eocd_offset + 10].copy_from_slice(&over_limit);
        raw[eocd_offset + 10..eocd_offset + 12].copy_from_slice(&over_limit);
        std::fs::write(&path, &raw).unwrap();

        let res = open_quizx_package(path.to_str().unwrap());
        assert!(res.is_err());
        assert!(res.unwrap_err().to_string().contains("too many entries"));
    }

    #[test]
    fn test_rejects_malformed_central_directory_entry_lengths() {
        let quiz = br#"{"id":"q1"}"#;
        let manifest = valid_manifest(quiz, "1.0");
        let path = write_temp_zip(
            "malformed_cd_len",
            &[
                ("manifest.json", &manifest, CompressionMethod::Stored),
                ("quiz.json", quiz, CompressionMethod::Stored),
            ],
        );
        let _guard = TempFileGuard(path.clone());

        let mut raw = std::fs::read(&path).unwrap();
        let eocd_offset = raw.windows(4).rposition(|w| w == b"PK\x05\x06").unwrap();
        let cd_offset = u32::from_le_bytes(raw[eocd_offset + 16..eocd_offset + 20].try_into().unwrap()) as usize;
        // Inflate extra_len of first central directory entry beyond cd_size
        let huge_extra = 0x7fff_u16.to_le_bytes();
        raw[cd_offset + 30] = huge_extra[0];
        raw[cd_offset + 31] = huge_extra[1];
        std::fs::write(&path, &raw).unwrap();

        let res = open_quizx_package(path.to_str().unwrap());
        assert!(res.is_err());
        assert!(res.unwrap_err().to_string().contains("Malformed central directory"));
    }
}
