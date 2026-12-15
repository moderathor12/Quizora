//! Media asset validation, MIME detection, size bounds, and SHA-256 hashing.

use quizora_schema::MediaType;
use sha2::{Digest, Sha256};
use thiserror::Error;

pub const MAX_IMAGE_BYTES: u64 = 25 * 1024 * 1024;
pub const MAX_AUDIO_BYTES: u64 = 100 * 1024 * 1024;
pub const MAX_VIDEO_BYTES: u64 = 250 * 1024 * 1024;

#[derive(Debug, Error)]
pub enum MediaError {
    #[error("Unsupported media extension: {0}")]
    UnsupportedExtension(String),
    #[error("Media asset exceeds maximum allowed size ({size} > {limit} bytes)")]
    FileTooLarge { size: u64, limit: u64 },
}

/// Computes lowercase hex SHA-256 digest of raw media bytes.
pub fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hex::encode(hasher.finalize())
}

/// Infers `MediaType` and canonical MIME type from a filename extension.
pub fn detect_media_type(filename: &str) -> Result<(MediaType, &'static str), MediaError> {
    let ext = filename
        .rsplit('.')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();

    match ext.as_str() {
        "png" => Ok((MediaType::Image, "image/png")),
        "jpg" | "jpeg" => Ok((MediaType::Image, "image/jpeg")),
        "webp" => Ok((MediaType::Image, "image/webp")),
        "gif" => Ok((MediaType::Image, "image/gif")),
        "mp3" => Ok((MediaType::Audio, "audio/mpeg")),
        "wav" => Ok((MediaType::Audio, "audio/wav")),
        "ogg" => Ok((MediaType::Audio, "audio/ogg")),
        "mp4" => Ok((MediaType::Video, "video/mp4")),
        "webm" => Ok((MediaType::Video, "video/webm")),
        other => Err(MediaError::UnsupportedExtension(other.to_string())),
    }
}
