// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod db;
mod quizx;

use tauri::Manager;
use std::sync::Mutex;

pub struct AppState {
    pub db: Mutex<rusqlite::Connection>,
    pub startup_file: Mutex<Option<String>>,
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir().expect("Failed to get app data dir");
            std::fs::create_dir_all(&app_data_dir)?;
            let db_path = app_data_dir.join("quizora.db");
            let conn = db::initialize_db(&db_path).expect("Failed to initialize database");

            let startup_file = std::env::args().nth(1).and_then(|arg| {
                if arg.ends_with(".quizx") && std::path::Path::new(&arg).exists() {
                    Some(arg)
                } else {
                    None
                }
            });

            app.manage(AppState {
                db: Mutex::new(conn),
                startup_file: Mutex::new(startup_file),
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::open_quizx_file,
            commands::get_startup_file,
            commands::save_game_session,
            commands::list_session_history,
            commands::get_session_detail,
            commands::delete_session,
            commands::export_csv_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Quizora Viewer");
}
