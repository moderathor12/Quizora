use crate::security::{
    check_compression_ratio, is_allowed_directory_entry, is_safe_archive_path,
    validate_zip_central_directory,
};
use crate::{
    LoadedQuizxPackage, QuizxError, QuizxManifest, QuizxWarning, MAX_COMPRESSED_BYTES,
    MAX_ENTRY_COUNT, MAX_JSON_BYTES, MAX_UNCOMPRESSED_BYTES, QUIZX_CONTENT_FILE, QUIZX_FORMAT_NAME,
    QUIZX_FORMAT_VERSION_MAJOR, QUIZX_FORMAT_VERSION_MINOR,
};
use quizora_media::sha256_hex;
use quizora_schema::Quiz;
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{BufReader, Cursor, Read, Seek, SeekFrom};
use std::path::Path;
use zip::ZipArchive;

fn read_bounded_bytes<R: Read>(reader: &mut R, max_bytes: u64) -> Result<Vec<u8>, QuizxError> {
    let mut limited = reader.take(max_bytes.saturating_add(1));
    let mut buf = Vec::new();
    limited.read_to_end(&mut buf)?;
    if buf.len() as u64 > max_bytes {
        return Err(QuizxError::LimitExceeded(format!(
            "Entry exceeds maximum allowed size ({max_bytes} bytes)"
        )));
    }
    Ok(buf)
}

fn parse_major_minor(version: &str) -> Option<(u64, u64)> {
    let mut parts = version.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next()?.parse::<u64>().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor))
}

/// Reads and strictly validates a `.quizx` package from disk.
pub fn read_quizx_file(path: &Path) -> Result<LoadedQuizxPackage, QuizxError> {
    let file = File::open(path)?;
    let len = file.metadata()?.len();
    if len > MAX_COMPRESSED_BYTES {
        return Err(QuizxError::LimitExceeded(
            "Package exceeds maximum compressed size (500 MB)".into(),
        ));
    }
    read_quizx_reader(BufReader::new(file), len)
}

/// Reads and strictly validates a `.quizx` package from an in-memory byte slice.
pub fn read_quizx_bytes(bytes: &[u8]) -> Result<LoadedQuizxPackage, QuizxError> {
    let len = bytes.len() as u64;
    if len > MAX_COMPRESSED_BYTES {
        return Err(QuizxError::LimitExceeded(
            "Package exceeds maximum compressed size (500 MB)".into(),
        ));
    }
    read_quizx_reader(Cursor::new(bytes), len)
}

fn read_quizx_reader<R: Read + Seek>(
    mut reader: R,
    file_len: u64,
) -> Result<LoadedQuizxPackage, QuizxError> {
    validate_zip_central_directory(&mut reader, file_len)?;
    reader.seek(SeekFrom::Start(0))?;

    let mut archive =
        ZipArchive::new(reader).map_err(|e| QuizxError::InvalidFormat(e.to_string()))?;

    if archive.len() > MAX_ENTRY_COUNT {
        return Err(QuizxError::LimitExceeded(format!(
            "Archive exceeds maximum entry count ({MAX_ENTRY_COUNT})"
        )));
    }

    let mut seen_names = HashSet::new();
    let mut manifest_bytes: Option<Vec<u8>> = None;
    let mut quiz_bytes: Option<Vec<u8>> = None;
    let mut assets: HashMap<String, Vec<u8>> = HashMap::new();
    let mut total_uncompressed: u64 = 0;

    for idx in 0..archive.len() {
        let mut entry = archive
            .by_index(idx)
            .map_err(|e| QuizxError::InvalidFormat(e.to_string()))?;
        let name = entry.name().to_string();

        if !seen_names.insert(name.clone()) {
            return Err(QuizxError::DuplicateEntry(name));
        }

        if entry.is_dir() {
            if is_allowed_directory_entry(&name) {
                continue;
            }
            return Err(QuizxError::UnsafePath(name));
        }

        if !is_safe_archive_path(&name) {
            return Err(QuizxError::UnsafePath(name));
        }

        let compressed_size = entry.compressed_size();
        let remaining_budget = MAX_UNCOMPRESSED_BYTES.saturating_sub(total_uncompressed);
        let entry_limit = if name == "manifest.json" || name == "quiz.json" {
            MAX_JSON_BYTES.min(remaining_budget)
        } else {
            remaining_budget
        };

        let bytes = read_bounded_bytes(&mut entry, entry_limit)?;
        let actual_uncompressed = bytes.len() as u64;
        total_uncompressed = total_uncompressed.saturating_add(actual_uncompressed);

        if total_uncompressed > MAX_UNCOMPRESSED_BYTES {
            return Err(QuizxError::LimitExceeded(
                "Archive exceeds maximum uncompressed size (1 GB)".into(),
            ));
        }

        check_compression_ratio(compressed_size, actual_uncompressed)?;

        if name == "manifest.json" {
            manifest_bytes = Some(bytes);
        } else if name == "quiz.json" {
            quiz_bytes = Some(bytes);
        } else {
            assets.insert(name, bytes);
        }
    }

    let manifest_raw =
        manifest_bytes.ok_or_else(|| QuizxError::InvalidFormat("Missing manifest.json".into()))?;
    let quiz_raw =
        quiz_bytes.ok_or_else(|| QuizxError::InvalidFormat("Missing quiz.json".into()))?;

    let manifest: QuizxManifest = serde_json::from_slice(&manifest_raw)
        .map_err(|e| QuizxError::InvalidFormat(format!("Invalid manifest.json: {e}")))?;

    if manifest.format != QUIZX_FORMAT_NAME {
        return Err(QuizxError::InvalidFormat(format!(
            "Unsupported format identifier: {}",
            manifest.format
        )));
    }
    if manifest.content_file != QUIZX_CONTENT_FILE {
        return Err(QuizxError::InvalidFormat(format!(
            "Unsupported contentFile: {}",
            manifest.content_file
        )));
    }

    let (pkg_major, pkg_minor) = parse_major_minor(&manifest.format_version).ok_or_else(|| {
        QuizxError::InvalidFormat(format!(
            "Invalid formatVersion '{}'",
            manifest.format_version
        ))
    })?;

    if pkg_major != QUIZX_FORMAT_VERSION_MAJOR {
        return Err(QuizxError::VersionIncompatible(
            manifest.format_version.clone(),
        ));
    }

    let mut warnings = Vec::new();
    if pkg_minor != QUIZX_FORMAT_VERSION_MINOR {
        warnings.push(QuizxWarning {
            code: "VERSION_WARNING".into(),
            message: format!(
                "Package minor version {} differs from current {}",
                manifest.format_version,
                crate::QUIZX_FORMAT_VERSION
            ),
        });
    }

    if let Some(expected_checksum) = &manifest.checksum {
        let actual = sha256_hex(&quiz_raw);
        if !actual.eq_ignore_ascii_case(expected_checksum) {
            return Err(QuizxError::ChecksumMismatch);
        }
    }

    let quiz: Quiz = serde_json::from_slice(&quiz_raw)
        .map_err(|e| QuizxError::InvalidFormat(format!("Invalid quiz.json: {e}")))?;

    Ok(LoadedQuizxPackage {
        manifest,
        quiz,
        assets,
        warnings,
    })
}
