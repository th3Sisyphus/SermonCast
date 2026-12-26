use rusqlite::{params, Connection};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, State};

pub struct AppDb(pub Mutex<Connection>);
pub struct AppDbPath(pub PathBuf);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbStats {
    pub hymns_count: i64,
    pub books_count: i64,
    pub verses_count: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub filename: String,
    pub size_bytes: u64,
}

fn resolve_db_path(app: &AppHandle) -> Result<PathBuf, String> {
    if cfg!(debug_assertions) {
        let dev_path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../data/sermoncast.db");
        if dev_path.exists() {
            return Ok(dev_path);
        }
    } else if let Ok(exe_path) = std::env::current_exe() {
        if let Some(dir) = exe_path.parent() {
            let portable = dir.join("data/sermoncast.db");
            if portable.exists() {
                return Ok(portable);
            }
        }
    }

    let app_data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&app_data).map_err(|e| e.to_string())?;
    let target = app_data.join("sermoncast.db");

    if !target.exists() {
        let res_dir = app.path().resource_dir().map_err(|e| e.to_string())?;
        let candidates = [
            res_dir.join("data/sermoncast.db"),
            res_dir.join("sermoncast.db"),
        ];
        let source = candidates
            .iter()
            .find(|p| p.exists())
            .ok_or_else(|| format!("Bundled sermoncast.db not found in {}", res_dir.display()))?;
        fs::copy(source, &target).map_err(|e| e.to_string())?;
    }

    Ok(target)
}

pub fn backup_db_conn(
    conn: &Connection,
    db_path: &Path,
    reason: &str,
) -> Result<Option<String>, String> {
    if !db_path.exists() {
        return Ok(None);
    }
    let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");

    let parent = db_path
        .parent()
        .ok_or_else(|| "Folder database tidak valid.".to_string())?;
    let backup_dir = parent.join("backups");
    fs::create_dir_all(&backup_dir).map_err(|e| e.to_string())?;

    let dur = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let safe_reason: String = reason
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
        .collect();
    let filename = format!(
        "sermoncast_{}_{}_{:03}.db.bak",
        if safe_reason.is_empty() { "auto" } else { &safe_reason },
        dur.as_secs(),
        dur.subsec_millis()
    );
    fs::copy(db_path, backup_dir.join(&filename))
        .map_err(|e| format!("Gagal membuat backup database: {e}"))?;

    // Keep only the newest 3 backups.
    let mut entries: Vec<(std::time::SystemTime, String, PathBuf)> = fs::read_dir(&backup_dir)
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            if !name.ends_with(".db.bak") {
                return None;
            }
            let modified = e.metadata().ok()?.modified().unwrap_or(UNIX_EPOCH);
            Some((modified, name, e.path()))
        })
        .collect();
    entries.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)));
    for (_, _, old_path) in entries.into_iter().skip(3) {
        let _ = fs::remove_file(old_path);
    }

    Ok(Some(filename))
}

pub fn run_migrations(conn: &Connection, db_path: Option<&Path>) -> Result<(), String> {
    let ver: i64 = conn
        .query_row("PRAGMA user_version;", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;

    if ver < 1 {
        if let Some(p) = db_path {
            let _ = backup_db_conn(conn, p, "migrate_v1")?;
        }
        let mut stmt = conn
            .prepare("PRAGMA table_info(hymns)")
            .map_err(|e| e.to_string())?;
        let cols: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(1))
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        drop(stmt);

        if !cols.iter().any(|c| c.eq_ignore_ascii_case("user_edited")) {
            conn.execute_batch(
                "ALTER TABLE hymns ADD COLUMN user_edited INTEGER NOT NULL DEFAULT 0;",
            )
            .map_err(|e| e.to_string())?;
        }
        conn.execute_batch("PRAGMA user_version = 1;")
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn open_db(app: &AppHandle) -> Result<(Connection, PathBuf), String> {
    let path = resolve_db_path(app)?;
    let conn = Connection::open(&path)
        .map_err(|e| format!("Failed to open DB at {}: {e}", path.display()))?;
    conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")
        .map_err(|e| e.to_string())?;
    run_migrations(&conn, Some(&path))?;
    Ok((conn, path))
}

#[tauri::command]
pub fn list_db_backups(db_path: State<AppDbPath>) -> Result<Vec<BackupInfo>, String> {
    let Some(parent) = db_path.0.parent() else {
        return Ok(Vec::new());
    };
    let backup_dir = parent.join("backups");
    if !backup_dir.is_dir() {
        return Ok(Vec::new());
    }
    let mut items: Vec<(std::time::SystemTime, BackupInfo)> = fs::read_dir(&backup_dir)
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            if !name.ends_with(".db.bak") {
                return None;
            }
            let meta = e.metadata().ok()?;
            let modified = meta.modified().unwrap_or(UNIX_EPOCH);
            Some((
                modified,
                BackupInfo {
                    filename: name,
                    size_bytes: meta.len(),
                },
            ))
        })
        .collect();
    items.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.filename.cmp(&a.1.filename)));
    Ok(items.into_iter().take(10).map(|(_, info)| info).collect())
}

#[tauri::command]
pub fn db_stats(db: State<AppDb>) -> Result<DbStats, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let hymns_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM hymns", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    let books_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM bible_books", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    let verses_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM bible_verses", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    Ok(DbStats {
        hymns_count,
        books_count,
        verses_count,
    })
}

#[tauri::command]
pub fn get_setting(db: State<AppDb>, key: String) -> Result<Option<String>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT value_json FROM app_settings WHERE key = ?1")
        .map_err(|e| e.to_string())?;
    let mut rows = stmt.query(params![key]).map_err(|e| e.to_string())?;
    if let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let val: String = row.get(0).map_err(|e| e.to_string())?;
        Ok(Some(val))
    } else {
        Ok(None)
    }
}

#[tauri::command]
pub fn set_setting(db: State<AppDb>, key: String, value_json: String) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO app_settings (key, value_json) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
        params![key, value_json],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seed_db_counts_and_fts5() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../data/sermoncast.db");
        let conn = Connection::open(&path).expect("open seed sermoncast.db");

        let hymns: i64 = conn
            .query_row("SELECT COUNT(*) FROM hymns", [], |r| r.get(0))
            .unwrap();
        let books: i64 = conn
            .query_row("SELECT COUNT(*) FROM bible_books", [], |r| r.get(0))
            .unwrap();
        let verses: i64 = conn
            .query_row("SELECT COUNT(*) FROM bible_verses", [], |r| r.get(0))
            .unwrap();
        let fts_hits: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM hymns_fts WHERE hymns_fts MATCH 'Pujilah'",
                [],
                |r| r.get(0),
            )
            .unwrap();

        assert_eq!(hymns, 529);
        assert_eq!(books, 66);
        assert_eq!(verses, 31102);
        assert!(fts_hits >= 1, "expected FTS5 match for 'Pujilah'");
    }
}
