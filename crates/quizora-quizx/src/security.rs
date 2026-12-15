use crate::{
    QuizxError, MAX_COMPRESSED_BYTES, MAX_COMPRESSION_RATIO, MAX_ENTRY_COUNT, MAX_PATH_LENGTH,
    RATIO_CHECK_MIN_BYTES,
};
use std::collections::HashSet;
use std::io::{Read, Seek, SeekFrom};

const MAX_ZIP_COMMENT_BYTES: u64 = 65_535;
const EOCD_MIN_LEN: u64 = 22;
const MAX_CD_BYTES: u64 = 16 * 1024 * 1024;

const FORBIDDEN_EXTENSIONS: &[&str] = &[
    ".html", ".htm", ".js", ".mjs", ".exe", ".bat", ".cmd", ".ps1", ".sh", ".vbs",
];

const ALLOWED_DIR_ENTRIES: &[&str] = &[
    "assets/",
    "assets/images/",
    "assets/audio/",
    "assets/videos/",
];

pub fn has_basic_safe_path_chars(path: &str) -> bool {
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
        if matches!(
            component,
            std::path::Component::ParentDir
                | std::path::Component::RootDir
                | std::path::Component::Prefix(_)
        ) {
            return false;
        }
    }

    true
}

pub fn is_safe_archive_path(path: &str) -> bool {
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

pub fn is_allowed_directory_entry(path: &str) -> bool {
    ALLOWED_DIR_ENTRIES.contains(&path)
}

pub fn check_compression_ratio(compressed: u64, uncompressed: u64) -> Result<(), QuizxError> {
    if uncompressed > RATIO_CHECK_MIN_BYTES {
        if compressed == 0 {
            return Err(QuizxError::LimitExceeded(
                "Zero compressed size for large entry".into(),
            ));
        }
        if uncompressed / compressed > MAX_COMPRESSION_RATIO {
            return Err(QuizxError::LimitExceeded(format!(
                "Compression ratio exceeds {MAX_COMPRESSION_RATIO}:1"
            )));
        }
    }
    Ok(())
}

/// Validates ZIP End-of-Central-Directory and Central Directory headers directly from raw bytes
/// before `zip::ZipArchive` can collapse duplicate entry names.
pub fn validate_zip_central_directory<R: Read + Seek>(
    reader: &mut R,
    file_len: u64,
) -> Result<(), QuizxError> {
    if file_len < EOCD_MIN_LEN {
        return Err(QuizxError::InvalidFormat(
            "Archive too small to contain ZIP End of Central Directory".into(),
        ));
    }
    if file_len > MAX_COMPRESSED_BYTES {
        return Err(QuizxError::LimitExceeded(
            "Package exceeds maximum compressed size (500 MB)".into(),
        ));
    }

    let tail_len_u64 = file_len.min(EOCD_MIN_LEN + MAX_ZIP_COMMENT_BYTES);
    let tail_start = file_len.saturating_sub(tail_len_u64);
    let tail_len = usize::try_from(tail_len_u64)
        .map_err(|_| QuizxError::InvalidFormat("Invalid archive tail length".into()))?;

    reader.seek(SeekFrom::Start(tail_start))?;
    let mut tail = vec![0u8; tail_len];
    reader.read_exact(&mut tail)?;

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

    let pos = eocd_pos.ok_or_else(|| {
        QuizxError::InvalidFormat("Missing or truncated ZIP End of Central Directory".into())
    })?;
    let eocd = &tail[pos..pos + (EOCD_MIN_LEN as usize)];
    let eocd_abs_offset = tail_start + pos as u64;

    let disk_num = u16::from_le_bytes([eocd[4], eocd[5]]);
    let cd_start_disk = u16::from_le_bytes([eocd[6], eocd[7]]);
    if disk_num != 0 || cd_start_disk != 0 {
        return Err(QuizxError::InvalidFormat(
            "Multi-disk ZIP archives are not supported".into(),
        ));
    }

    let total_entries = u16::from_le_bytes([eocd[10], eocd[11]]) as usize;
    let cd_size = u32::from_le_bytes([eocd[12], eocd[13], eocd[14], eocd[15]]) as u64;
    let cd_offset = u32::from_le_bytes([eocd[16], eocd[17], eocd[18], eocd[19]]) as u64;

    if total_entries > MAX_ENTRY_COUNT {
        return Err(QuizxError::LimitExceeded(format!(
            "Archive exceeds maximum entry count ({MAX_ENTRY_COUNT})"
        )));
    }
    if cd_size > MAX_CD_BYTES {
        return Err(QuizxError::LimitExceeded(
            "ZIP Central Directory exceeds maximum allowed size".into(),
        ));
    }
    let cd_end = cd_offset
        .checked_add(cd_size)
        .ok_or_else(|| QuizxError::InvalidFormat("ZIP Central Directory offset overflow".into()))?;
    if cd_end > eocd_abs_offset {
        return Err(QuizxError::InvalidFormat(
            "ZIP Central Directory extends past EOCD".into(),
        ));
    }

    reader.seek(SeekFrom::Start(cd_offset))?;
    let mut cd_buf = vec![0u8; cd_size as usize];
    reader.read_exact(&mut cd_buf)?;

    let mut seen_names = HashSet::with_capacity(total_entries);
    let mut cursor = 0usize;
    let mut parsed_entries = 0usize;

    while cursor < cd_buf.len() {
        if cursor + 46 > cd_buf.len() || &cd_buf[cursor..cursor + 4] != b"PK\x01\x02" {
            return Err(QuizxError::InvalidFormat(
                "Malformed ZIP Central Directory entry".into(),
            ));
        }

        let name_len = u16::from_le_bytes([cd_buf[cursor + 28], cd_buf[cursor + 29]]) as usize;
        let extra_len = u16::from_le_bytes([cd_buf[cursor + 30], cd_buf[cursor + 31]]) as usize;
        let comment_len = u16::from_le_bytes([cd_buf[cursor + 32], cd_buf[cursor + 33]]) as usize;

        let header_end = cursor + 46 + name_len + extra_len + comment_len;
        if header_end > cd_buf.len() {
            return Err(QuizxError::InvalidFormat(
                "Truncated ZIP Central Directory entry".into(),
            ));
        }

        let name = std::str::from_utf8(&cd_buf[cursor + 46..cursor + 46 + name_len])
            .map_err(|_| QuizxError::InvalidFormat("Non-UTF-8 archive entry name".into()))?;

        if !seen_names.insert(name.to_string()) {
            return Err(QuizxError::DuplicateEntry(name.to_string()));
        }

        cursor = header_end;
        parsed_entries += 1;
    }

    if parsed_entries != total_entries {
        return Err(QuizxError::InvalidFormat(
            "ZIP Central Directory entry count mismatch".into(),
        ));
    }

    reader.seek(SeekFrom::Start(0))?;
    Ok(())
}
