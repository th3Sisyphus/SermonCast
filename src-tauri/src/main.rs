#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bible;
mod content;
mod db;
mod hymns;
mod state;
mod sync;
mod windows;

use bible::{
    delete_bible_version, get_bible_chapter, import_bible_file, list_bible_books,
    list_bible_versions, search_bible_text,
};
use content::{
    delete_custom_slide, delete_lineup, delete_outline, list_custom_slides, list_lineups,
    list_outlines, read_slide_media, save_custom_slide, save_lineup, save_outline,
};
use db::{db_stats, get_setting, list_db_backups, open_db, set_setting, AppDb, AppDbPath};
use hymns::{delete_hymn, get_hymn, save_hymn, search_hymns};
use state::{get_projection_state, set_projection_state, ProjectionState, SharedProjection};
use std::sync::Mutex;
use sync::sync_content_from_url;
use tauri::{Manager, WindowEvent};
use windows::{close_display_window, get_display_status, list_monitors, open_display_window};

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let (conn, db_path) = open_db(app.handle())?;
            app.manage(AppDb(Mutex::new(conn)));
            app.manage(AppDbPath(db_path));
            app.manage(SharedProjection(Mutex::new(ProjectionState::default())));

            if let Some(op_win) = app.get_webview_window("operator") {
                let handle = app.handle().clone();
                op_win.on_window_event(move |event| {
                    if matches!(event, WindowEvent::CloseRequested { .. }) {
                        for label in ["projector", "stage"] {
                            if let Some(w) = handle.get_webview_window(label) {
                                let _ = w.close();
                            }
                        }
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db_stats,
            get_setting,
            set_setting,
            list_db_backups,
            sync_content_from_url,
            search_hymns,
            get_hymn,
            save_hymn,
            delete_hymn,
            list_bible_versions,
            list_bible_books,
            get_bible_chapter,
            search_bible_text,
            import_bible_file,
            delete_bible_version,
            list_outlines,
            save_outline,
            delete_outline,
            list_custom_slides,
            save_custom_slide,
            read_slide_media,
            delete_custom_slide,
            list_lineups,
            save_lineup,
            delete_lineup,
            get_projection_state,
            set_projection_state,
            list_monitors,
            get_display_status,
            open_display_window,
            close_display_window,
        ])
        .run(tauri::generate_context!())
        .expect("error while running SermonCast");
}
