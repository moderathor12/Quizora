use crate::{QuizxError, QuizxLimits};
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

pub fn normalize_archive_path(path: &str) -> String {
    path.trim_start_matches("./")
        .split('/')
        .filter(|s| !s.is_empty() && *s != ".")
        .collect::<Vec<_>>()
        .join("/")
        .to_ascii_lowercase()
}

pub fn has_basic_safe_path_chars(path: &str, max_len: usize) -> bool {
    if path.is_empty()
        || path.len() > max_len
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

pub fn is_safe_archive_path(path: &str, max_len: usize) -> bool {
    if !has_basic_safe_path_chars(path, max_len) || path.ends_with('/') {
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

pub fn check_compression_ratio(
    compressed: u64,
    uncompressed: u64,
    limits: &QuizxLimits,
) -> Result<(), QuizxError> {
    if uncompressed > limits.ratio_check_min_bytes {
        if compressed == 0 {
            return Err(QuizxError::ResourceLimitExceeded(
                "Zero compressed size for large entry".into(),
            ));
        }
        if uncompressed / compressed > limits.max_compression_ratio {
            return Err(QuizxError::ResourceLimitExceeded(format!(
                "Compression ratio exceeds {}:1",
                limits.max_compression_ratio
            )));
        }
    }
    Ok(())
}

/// Validates ZIP End-of-Central-Directory and Central Directory headers directly from raw bytes
/// before `zip::ZipArchive` can collapse duplicate entry names or allocate oversized buffers.
pub fn validate_zip_central_directory<R: Read + Seek>(
    reader: &mut R,
    file_len: u64,
    limits: &QuizxLimits,
) -> Result<(), QuizxError> {
    if file_len < EOCD_MIN_LEN {
        return Err(QuizxError::InvalidArchive(
            "Archive too small to contain ZIP End of Central Directory".into(),
        ));
    }
    if file_len > limits.max_compressed_bytes {
        return Err(QuizxError::ResourceLimitExceeded(format!(
            "Package exceeds maximum compressed size ({} bytes)",
            limits.max_compressed_bytes
        )));
    }

    let tail_len_u64 = file_len.min(EOCD_MIN_LEN + MAX_ZIP_COMMENT_BYTES);
    let tail_start = file_len
        .checked_sub(tail_len_u64)
        .ok_or_else(|| QuizxError::InvalidArchive("Invalid archive tail offset".into()))?;
    let tail_len = usize::try_from(tail_len_u64)
        .map_err(|_| QuizxError::InvalidArchive("Invalid archive tail length".into()))?;

    reader.seek(SeekFrom::Start(tail_start))?;
    let mut tail = vec![0u8; tail_len];
    reader.read_exact(&mut tail)?;

    let mut eocd_pos: Option<usize> = None;
    if tail.len() >= EOCD_MIN_LEN as usize {
        for pos in (0..=tail.len() - (EOCD_MIN_LEN as usize)).rev() {
            if &tail[pos..pos + 4] == b"PK\x05\x06" {
                let comment_len = u16::from_le_bytes([tail[pos + 20], tail[pos + 21]]) as usize;
                if pos
                    .checked_add(EOCD_MIN_LEN as usize)
                    .and_then(|v| v.checked_add(comment_len))
                    == Some(tail.len())
                {
                    eocd_pos = Some(pos);
                    break;
                }
            }
        }
    }

    let pos = eocd_pos.ok_or_else(|| {
        QuizxError::InvalidArchive("Missing or truncated ZIP End of Central Directory".into())
    })?;
    let eocd = &tail[pos..pos + (EOCD_MIN_LEN as usize)];
    let eocd_abs_offset = tail_start
        .checked_add(pos as u64)
        .ok_or_else(|| QuizxError::InvalidArchive("EOCD offset overflow".into()))?;

    let disk_num = u16::from_le_bytes([eocd[4], eocd[5]]);
    let cd_start_disk = u16::from_le_bytes([eocd[6], eocd[7]]);
    if disk_num != 0 || cd_start_disk != 0 {
        return Err(QuizxError::InvalidArchive(
            "Multi-disk ZIP archives are not supported".into(),
        ));
    }

    let total_entries = u16::from_le_bytes([eocd[10], eocd[11]]) as usize;
    let cd_size = u32::from_le_bytes([eocd[12], eocd[13], eocd[14], eocd[15]]) as u64;
    let cd_offset = u32::from_le_bytes([eocd[16], eocd[17], eocd[18], eocd[19]]) as u64;

    if total_entries > limits.max_entry_count {
        return Err(QuizxError::ResourceLimitExceeded(format!(
            "Archive exceeds maximum entry count ({})",
            limits.max_entry_count
        )));
    }
    if cd_size > MAX_CD_BYTES {
        return Err(QuizxError::ResourceLimitExceeded(
            "ZIP Central Directory exceeds maximum allowed size".into(),
        ));
    }
    let cd_end = cd_offset.checked_add(cd_size).ok_or_else(|| {
        QuizxError::InvalidArchive("ZIP Central Directory offset overflow".into())
    })?;
    if cd_end > eocd_abs_offset {
        return Err(QuizxError::InvalidArchive(
            "ZIP Central Directory extends past EOCD".into(),
        ));
    }

    reader.seek(SeekFrom::Start(cd_offset))?;
    let mut cd_buf = vec![0u8; cd_size as usize];
    reader.read_exact(&mut cd_buf)?;

    let mut seen_exact = HashSet::with_capacity(total_entries);
    let mut seen_normalized = HashSet::with_capacity(total_entries);
    let mut cursor = 0usize;
    let mut parsed_entries = 0usize;
    let mut declared_total_uncompressed = 0u64;

    while cursor < cd_buf.len() {
        let header_min_end = cursor
            .checked_add(46)
            .ok_or_else(|| QuizxError::InvalidArchive("CD cursor overflow".into()))?;
        if header_min_end > cd_buf.len() || &cd_buf[cursor..cursor + 4] != b"PK\x01\x02" {
            return Err(QuizxError::InvalidArchive(
                "Malformed ZIP Central Directory entry".into(),
            ));
        }

        let method = u16::from_le_bytes([cd_buf[cursor + 10], cd_buf[cursor + 11]]);
        if method != 0 && method != 8 {
            return Err(QuizxError::InvalidArchive(format!(
                "Unsupported ZIP compression method ({method})"
            )));
        }

        let declared_comp = u32::from_le_bytes([
            cd_buf[cursor + 20],
            cd_buf[cursor + 21],
            cd_buf[cursor + 22],
            cd_buf[cursor + 23],
        ]) as u64;
        let declared_uncomp = u32::from_le_bytes([
            cd_buf[cursor + 24],
            cd_buf[cursor + 25],
            cd_buf[cursor + 26],
            cd_buf[cursor + 27],
        ]) as u64;

        check_compression_ratio(declared_comp, declared_uncomp, limits)?;
        declared_total_uncompressed = declared_total_uncompressed
            .checked_add(declared_uncomp)
            .ok_or_else(|| {
                QuizxError::ResourceLimitExceeded("Uncompressed size overflow".into())
            })?;
        if declared_total_uncompressed > limits.max_uncompressed_bytes {
            return Err(QuizxError::ResourceLimitExceeded(format!(
                "Declared uncompressed size exceeds {} bytes",
                limits.max_uncompressed_bytes
            )));
        }

        let name_len = u16::from_le_bytes([cd_buf[cursor + 28], cd_buf[cursor + 29]]) as usize;
        let extra_len = u16::from_le_bytes([cd_buf[cursor + 30], cd_buf[cursor + 31]]) as usize;
        let comment_len = u16::from_le_bytes([cd_buf[cursor + 32], cd_buf[cursor + 33]]) as usize;

        let name_end = header_min_end
            .checked_add(name_len)
            .ok_or_else(|| QuizxError::InvalidArchive("CD name length overflow".into()))?;
        let header_end = name_end
            .checked_add(extra_len)
            .and_then(|v| v.checked_add(comment_len))
            .ok_or_else(|| QuizxError::InvalidArchive("CD header length overflow".into()))?;

        if header_end > cd_buf.len() {
            return Err(QuizxError::InvalidArchive(
                "Truncated ZIP Central Directory entry".into(),
            ));
        }

        let name = std::str::from_utf8(&cd_buf[header_min_end..name_end])
            .map_err(|_| QuizxError::CorruptedFile("Non-UTF-8 archive entry name".into()))?;

        if !seen_exact.insert(name.to_string()) {
            return Err(QuizxError::DuplicateEntry(name.to_string()));
        }

        let normalized = normalize_archive_path(name);
        if !normalized.is_empty() && !seen_normalized.insert(normalized) {
            return Err(QuizxError::DuplicateEntry(name.to_string()));
        }

        cursor = header_end;
        parsed_entries += 1;
    }

    if parsed_entries != total_entries {
        return Err(QuizxError::InvalidArchive(
            "ZIP Central Directory entry count mismatch".into(),
        ));
    }

    reader.seek(SeekFrom::Start(0))?;
    Ok(())
}
