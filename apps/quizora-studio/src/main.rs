#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use anyhow::Result;
use quizora_common::{init_logging, AppInfo, AppPaths};

slint::include_modules!();

fn main() -> Result<()> {
    let paths = AppPaths::resolve_and_create()?;
    init_logging("quizora-studio", Some(&paths.logs_dir));

    let window = StudioWindow::new()?;
    window.set_app_name(AppInfo::STUDIO.product_name.into());
    window.set_app_version(AppInfo::STUDIO.version.into());
    window.set_copyright_text(AppInfo::STUDIO.copyright.into());
    window.set_slint_attribution(AppInfo::STUDIO.slint_attribution.into());

    tracing::info!("Quizora Studio window initialized");
    window.run()?;
    Ok(())
}
