//! Shared application paths, logging initialization, common errors, and metadata.

use directories::ProjectDirs;
use std::path::{Path, PathBuf};
use thiserror::Error;
use tracing_subscriber::EnvFilter;

/// Common errors shared across Quizora crates.
#[derive(Debug, Error)]
pub enum CommonError {
    #[error("Failed to resolve per-user application directories")]
    DirectoriesUnavailable,
    #[error("I/O error at {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
}

/// Application metadata and required third-party attributions.
pub struct AppInfo {
    pub product_name: &'static str,
    pub version: &'static str,
    pub copyright: &'static str,
    pub slint_attribution: &'static str,
}

impl AppInfo {
    pub const STUDIO: Self = Self {
        product_name: "Quizora Studio",
        version: env!("CARGO_PKG_VERSION"),
        copyright: "Copyright (c) 2026 Quizora. All rights reserved.",
        slint_attribution:
            "Built with Slint (https://slint.dev) under the Slint Royalty-Free License.",
    };

    pub const VIEWER: Self = Self {
        product_name: "Quizora Viewer",
        version: env!("CARGO_PKG_VERSION"),
        copyright: "Copyright (c) 2026 Quizora. All rights reserved.",
        slint_attribution:
            "Built with Slint (https://slint.dev) under the Slint Royalty-Free License.",
    };
}

/// Per-user application directories (never requires administrator privileges).
#[derive(Debug, Clone)]
pub struct AppPaths {
    pub data_dir: PathBuf,
    pub config_dir: PathBuf,
    pub cache_dir: PathBuf,
    pub logs_dir: PathBuf,
    pub backups_dir: PathBuf,
}

impl AppPaths {
    /// Resolves per-user directories for Quizora 2.0 and ensures they exist.
    pub fn resolve_and_create() -> Result<Self, CommonError> {
        let proj = ProjectDirs::from("com", "Quizora", "Quizora2")
            .ok_or(CommonError::DirectoriesUnavailable)?;

        let data_dir = proj.data_local_dir().to_path_buf();
        let config_dir = proj.config_dir().to_path_buf();
        let cache_dir = proj.cache_dir().to_path_buf();
        let logs_dir = data_dir.join("logs");
        let backups_dir = data_dir.join("backups");

        for dir in [&data_dir, &config_dir, &cache_dir, &logs_dir, &backups_dir] {
            std::fs::create_dir_all(dir).map_err(|source| CommonError::Io {
                path: dir.clone(),
                source,
            })?;
        }

        Ok(Self {
            data_dir,
            config_dir,
            cache_dir,
            logs_dir,
            backups_dir,
        })
    }

    /// Returns the default SQLite database path for Quizora.
    pub fn database_path(&self) -> PathBuf {
        self.data_dir.join("quizora.db")
    }

    /// Returns the default settings JSON path for the given app key.
    pub fn settings_path(&self, app_key: &str) -> PathBuf {
        self.config_dir.join(format!("{app_key}_settings.json"))
    }
}

/// Initializes structured `tracing` logging for the application.
pub fn init_logging(app_name: &str, _log_dir: Option<&Path>) {
    let filter =
        EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info,quizora=debug"));

    let _ = tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(true)
        .try_init();

    tracing::info!(
        app = app_name,
        version = env!("CARGO_PKG_VERSION"),
        "Logging initialized"
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_info_contains_slint_attribution() {
        assert!(AppInfo::STUDIO.slint_attribution.contains("Slint"));
        assert!(AppInfo::VIEWER.slint_attribution.contains("Slint"));
    }
}
