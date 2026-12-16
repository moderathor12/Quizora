use crate::security::is_safe_archive_path;
use crate::{
    QuizxError, QuizxLimits, QuizxManifest, QUIZX_CONTENT_FILE, QUIZX_FORMAT_NAME,
    QUIZX_FORMAT_VERSION,
};
use chrono::Utc;
use quizora_media::sha256_hex;
use quizora_schema::Quiz;
use std::collections::HashMap;
use std::fs::File;
use std::io::Write;
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

/// Exports a `Quiz` and its media assets to a `.quizx` file atomically
/// with deterministic archive entry ordering.
pub fn write_quizx_atomic(
    dest_path: &Path,
    quiz: &Quiz,
    assets: &HashMap<String, Vec<u8>>,
) -> Result<QuizxManifest, QuizxError> {
    let limits = QuizxLimits::default();
    let quiz_json = serde_json::to_vec_pretty(quiz)
        .map_err(|e| QuizxError::InvalidArchive(format!("Failed to serialize quiz: {e}")))?;
    let checksum = sha256_hex(&quiz_json);

    let manifest = QuizxManifest {
        format: QUIZX_FORMAT_NAME.to_string(),
        format_version: QUIZX_FORMAT_VERSION.to_string(),
        package_id: quiz.id,
        title: quiz.title.clone(),
        author: quiz.author.clone(),
        description: quiz.description.clone(),
        created_at: quiz.created_at,
        exported_at: Utc::now(),
        engine_version: env!("CARGO_PKG_VERSION").to_string(),
        minimum_viewer_version: "1.0.0".to_string(),
        content_file: QUIZX_CONTENT_FILE.to_string(),
        checksum: Some(checksum),
        question_count: quiz.questions.len(),
        has_media: !assets.is_empty(),
    };

    let manifest_json = serde_json::to_vec_pretty(&manifest)
        .map_err(|e| QuizxError::InvalidArchive(format!("Failed to serialize manifest: {e}")))?;

    let parent = dest_path.parent().unwrap_or_else(|| Path::new("."));
    std::fs::create_dir_all(parent)?;
    let tmp_path = parent.join(format!(".tmp-{}.quizx", uuid::Uuid::new_v4()));

    let mut sorted_assets: Vec<(&String, &Vec<u8>)> = assets.iter().collect();
    sorted_assets.sort_by(|a, b| a.0.cmp(b.0));

    let write_result = (|| -> Result<(), QuizxError> {
        let file = File::create(&tmp_path)?;
        let mut zip = ZipWriter::new(file);
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

        zip.start_file("manifest.json", options)
            .map_err(|e| QuizxError::InvalidArchive(e.to_string()))?;
        zip.write_all(&manifest_json)?;

        zip.start_file("quiz.json", options)
            .map_err(|e| QuizxError::InvalidArchive(e.to_string()))?;
        zip.write_all(&quiz_json)?;

        for (asset_path, bytes) in sorted_assets {
            if !is_safe_archive_path(asset_path, limits.max_path_length) {
                return Err(QuizxError::UnsafePath(asset_path.clone()));
            }
            zip.start_file(asset_path, options)
                .map_err(|e| QuizxError::InvalidArchive(e.to_string()))?;
            zip.write_all(bytes)?;
        }

        let file = zip
            .finish()
            .map_err(|e| QuizxError::InvalidArchive(e.to_string()))?;
        file.sync_all()?;
        Ok(())
    })();

    if let Err(err) = write_result {
        let _ = std::fs::remove_file(&tmp_path);
        return Err(err);
    }

    if dest_path.exists() {
        std::fs::remove_file(dest_path)?;
    }
    std::fs::rename(&tmp_path, dest_path)?;

    Ok(manifest)
}
