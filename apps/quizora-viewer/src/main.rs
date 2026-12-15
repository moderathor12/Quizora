#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use anyhow::Result;
use quizora_common::{init_logging, AppInfo, AppPaths};

slint::include_modules!();

fn main() -> Result<()> {
    let paths = AppPaths::resolve_and_create()?;
    init_logging("quizora-viewer", Some(&paths.logs_dir));

    let window = ViewerWindow::new()?;
    window.set_app_name(AppInfo::VIEWER.product_name.into());
    window.set_app_version(AppInfo::VIEWER.version.into());
    window.set_copyright_text(AppInfo::VIEWER.copyright.into());
    window.set_slint_attribution(AppInfo::VIEWER.slint_attribution.into());

    tracing::info!("Quizora Viewer window initialized");
    window.run()?;
    Ok(())
}
