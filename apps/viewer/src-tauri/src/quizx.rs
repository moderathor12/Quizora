use std::collections::HashMap;
use std::io::Read;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use anyhow::{anyhow, Context, Result};

const MAX_COMPRESSED_BYTES: u64 = 500 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES: u64 = 1024 * 1024 * 1024;
const MAX_ENTRIES: usize = 1_000;
const MAX_JSON_BYTES: u64 = 10 * 1024 * 1024;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct OpenQuizxResponse {
    pub manifest: serde_json::Value,
    pub quiz: serde_json::Value,
    #[serde(rename = "assetsBase64")]
    pub assets_base64: HashMap<String, String>,
    pub warnings: Vec<serde_json::Value>,
}

fn is_safe_path(path: &str) -> bool {
    if path.is_empty() || path.contains('\0') {
        return false;
    }
    let p = std::path::Path::new(path);
    if p.is_absolute() {
        return false;
    }
    for component in p.components() {
        match component {
            std::path::Component::ParentDir => return false,
            std::path::Component::RootDir => return false,
            _ => {}
        }
    }
    !path.starts_with('/')
}

pub fn sha256_hex(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    hex::encode(hasher.finalize())
}

pub fn open_quizx_package(path: &str) -> Result<OpenQuizxResponse> {
    let file_data = std::fs::read(path)
        .with_context(|| format!("Cannot read file: {}", path))?;

    if file_data.len() < 4 || &file_data[0..4] != b"PK\x03\x04" {
        return Err(anyhow!("File is not a valid ZIP/quizx archive"));
    }

    if file_data.len() as u64 > MAX_COMPRESSED_BYTES {
        return Err(anyhow!("Package exceeds maximum compressed size (500 MB)"));
    }

    let cursor = std::io::Cursor::new(&file_data);
    let mut archive = zip::ZipArchive::new(cursor)
        .context("Failed to open ZIP archive")?;

    if archive.len() > MAX_ENTRIES {
        return Err(anyhow!(
            "Package has too many entries ({} > {})",
            archive.len(),
            MAX_ENTRIES
        ));
    }

    let mut total_uncompressed: u64 = 0;
    let mut manifest_bytes: Option<Vec<u8>> = None;
    let mut quiz_bytes: Option<Vec<u8>> = None;
    let mut asset_map: HashMap<String, Vec<u8>> = HashMap::new();

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)
            .with_context(|| format!("Failed to read ZIP entry {}", i))?;

        let raw_name = entry.name().to_string();

        if !is_safe_path(&raw_name) {
            return Err(anyhow!("Unsafe path in package: {:?}", raw_name));
        }

        if raw_name.ends_with('/') {
            continue;
        }

        total_uncompressed += entry.size();
        if total_uncompressed > MAX_UNCOMPRESSED_BYTES {
            return Err(anyhow!("Package uncompressed size exceeds 1 GB limit"));
        }

        let mut data = Vec::new();
        entry.read_to_end(&mut data)
            .with_context(|| format!("Failed to read entry: {}", raw_name))?;

        match raw_name.as_str() {
            "manifest.json" => {
                if data.len() as u64 > MAX_JSON_BYTES {
                    return Err(anyhow!("manifest.json exceeds 10 MB limit"));
                }
                manifest_bytes = Some(data);
            }
            "quiz.json" => {
                if data.len() as u64 > MAX_JSON_BYTES {
                    return Err(anyhow!("quiz.json exceeds 10 MB limit"));
                }
                quiz_bytes = Some(data);
            }
            _ => {
                asset_map.insert(raw_name, data);
            }
        }
    }

    let manifest_data = manifest_bytes.ok_or_else(|| anyhow!("Missing manifest.json in package"))?;
    let quiz_data = quiz_bytes.ok_or_else(|| anyhow!("Missing quiz.json in package"))?;

    let manifest: serde_json::Value = serde_json::from_slice(&manifest_data)
        .context("manifest.json is not valid JSON")?;

    let format_name = manifest.get("formatName")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if format_name != "quizora-package" {
        return Err(anyhow!("Invalid format name: {:?}", format_name));
    }

    let format_version = manifest.get("formatVersion")
        .and_then(|v| v.as_str())
        .unwrap_or("0.0.0");
    let major = format_version.split('.').next().unwrap_or("0");
    if major != "1" {
        return Err(anyhow!(
            "Incompatible package format version: {} (expected 1.x.x)",
            format_version
        ));
    }

    let mut warnings: Vec<serde_json::Value> = Vec::new();
    if let Some(expected_checksum) = manifest.get("quizChecksum").and_then(|v| v.as_str()) {
        let actual_checksum = sha256_hex(&quiz_data);
        if actual_checksum != expected_checksum {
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

    #[test]
    fn test_is_safe_path() {
        assert!(is_safe_path("manifest.json"));
        assert!(is_safe_path("assets/images/logo.png"));
        assert!(!is_safe_path(""));
        assert!(!is_safe_path("../secret.txt"));
        assert!(!is_safe_path("assets/../../etc/passwd"));
        assert!(!is_safe_path("/etc/passwd"));
        assert!(!is_safe_path("file\0.json"));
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
}
