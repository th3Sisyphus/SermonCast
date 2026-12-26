use crate::db::{backup_db_conn, AppDb, AppDbPath};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::State;

pub const DEFAULT_MANIFEST_URL: &str =
    "https://github.com/th3Sisyphus/SermonCast/releases/latest/download/content-manifest.json";

fn default_kr() -> String {
    "KR".to_string()
}

fn default_id() -> String {
    "id".to_string()
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IncomingSection {
    #[serde(alias = "section_type")]
    pub section_type: String,
    pub label: String,
    #[serde(alias = "order_index")]
    pub order_index: Option<i64>,
    pub body: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IncomingHymn {
    #[serde(alias = "book_code", default = "default_kr")]
    pub book_code: String,
    pub number: i64,
    #[serde(default = "default_id")]
    pub lang: String,
    pub title: String,
    pub sections: Vec<IncomingSection>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentManifest {
    pub content_version: String,
    pub hymns_url: Option<String>,
    pub hymns: Option<Vec<IncomingHymn>>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentSyncReport {
    pub content_version: String,
    pub added: usize,
    pub updated: usize,
    pub skipped_local_edit: usize,
    pub skipped_custom: usize,
    pub backup_file: Option<String>,
    pub notes: Option<String>,
}

fn validate_sync_url(url: &str) -> Result<&str, String> {
    let trimmed = url.trim();
    if trimmed.starts_with("https://")
        || trimmed.starts_with("http://127.0.0.1")
        || trimmed.starts_with("http://localhost")
    {
        return Ok(trimmed);
    }
    Err("URL sinkron harus diawali https:// (atau http://localhost untuk pengujian).".into())
}

fn resolve_relative_url(base_url: &str, target: &str) -> String {
    if target.starts_with("https://") || target.starts_with("http://") {
        return target.to_string();
    }
    match base_url.rfind('/') {
        Some(idx) => format!("{}/{}", &base_url[..idx], target.trim_start_matches('/')),
        None => target.to_string(),
    }
}

fn fetch_json_url(url: &str) -> Result<String, String> {
    let agent = ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(10))
        .build();
    let resp = agent
        .get(url)
        .call()
        .map_err(|e| format!("Gagal terhubung ke server update ({e}). Pastikan koneksi internet aktif."))?;
    resp.into_string()
        .map_err(|e| format!("Gagal membaca respons dari server: {e}"))
}

pub fn apply_hymns_sync_conn(
    conn: &mut Connection,
    content_version: &str,
    incoming: &[IncomingHymn],
    notes: Option<String>,
    backup_file: Option<String>,
) -> Result<ContentSyncReport, String> {
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut added = 0usize;
    let mut updated = 0usize;
    let mut skipped_local_edit = 0usize;
    let mut skipped_custom = 0usize;

    for h in incoming {
        let book_code = h.book_code.trim().to_uppercase();
        let lang = h.lang.trim().to_lowercase();
        let title = h.title.trim().to_string();
        if book_code.is_empty() || h.number <= 0 || title.is_empty() {
            continue;
        }

        let mut normalized_sections: Vec<(String, String, i64, String)> = h
            .sections
            .iter()
            .enumerate()
            .filter_map(|(i, s)| {
                let body = s.body.trim().to_string();
                if body.is_empty() {
                    return None;
                }
                let stype = match s.section_type.as_str() {
                    "verse" | "chorus" | "bridge" => s.section_type.clone(),
                    _ => "verse".to_string(),
                };
                let label = if s.label.trim().is_empty() {
                    if stype == "chorus" {
                        "Reff".to_string()
                    } else {
                        (i + 1).to_string()
                    }
                } else {
                    s.label.trim().to_string()
                };
                let order_idx = s.order_index.unwrap_or((i + 1) as i64);
                Some((stype, label, order_idx, body))
            })
            .collect();
        if normalized_sections.is_empty() {
            continue;
        }
        normalized_sections.sort_by_key(|s| s.2);
        let incoming_cmp: Vec<(String, String, String)> = normalized_sections
            .iter()
            .map(|(t, l, _, b)| (t.clone(), l.clone(), b.clone()))
            .collect();

        let existing: Option<(i64, i64, i64, String)> = tx
            .query_row(
                "SELECT id, is_custom, user_edited, title FROM hymns
                 WHERE book_code = ?1 AND number = ?2 AND lang = ?3",
                params![book_code, h.number, lang],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .ok();

        match existing {
            None => {
                tx.execute(
                    "INSERT INTO hymns (book_code, number, lang, title, is_custom, user_edited)
                     VALUES (?1, ?2, ?3, ?4, 0, 0)",
                    params![book_code, h.number, lang, title],
                )
                .map_err(|e| e.to_string())?;
                let hid = tx.last_insert_rowid();
                let mut body_parts = Vec::with_capacity(normalized_sections.len());
                for (idx, (stype, label, _, body)) in normalized_sections.iter().enumerate() {
                    tx.execute(
                        "INSERT INTO hymn_sections (hymn_id, section_type, label, order_index, body)
                         VALUES (?1, ?2, ?3, ?4, ?5)",
                        params![hid, stype, label, (idx + 1) as i64, body],
                    )
                    .map_err(|e| e.to_string())?;
                    body_parts.push(body.as_str());
                }
                tx.execute(
                    "INSERT INTO hymns_fts (hymn_id, number, title, body) VALUES (?1, ?2, ?3, ?4)",
                    params![hid, h.number.to_string(), title, body_parts.join("\n")],
                )
                .map_err(|e| e.to_string())?;
                added += 1;
            }
            Some((_, is_custom, _, _)) if is_custom != 0 => {
                skipped_custom += 1;
            }
            Some((_, _, user_edited, _)) if user_edited != 0 => {
                skipped_local_edit += 1;
            }
            Some((hid, _, _, existing_title)) => {
                let mut stmt = tx
                    .prepare(
                        "SELECT section_type, label, body FROM hymn_sections
                         WHERE hymn_id = ?1 ORDER BY order_index ASC",
                    )
                    .map_err(|e| e.to_string())?;
                let existing_secs: Vec<(String, String, String)> = stmt
                    .query_map(params![hid], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
                    .map_err(|e| e.to_string())?
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(|e| e.to_string())?;
                drop(stmt);

                if existing_title == title && existing_secs == incoming_cmp {
                    continue;
                }

                tx.execute(
                    "UPDATE hymns SET title = ?1, updated_at = datetime('now') WHERE id = ?2",
                    params![title, hid],
                )
                .map_err(|e| e.to_string())?;
                tx.execute("DELETE FROM hymn_sections WHERE hymn_id = ?1", params![hid])
                    .map_err(|e| e.to_string())?;
                tx.execute("DELETE FROM hymns_fts WHERE hymn_id = ?1", params![hid])
                    .map_err(|e| e.to_string())?;

                let mut body_parts = Vec::with_capacity(normalized_sections.len());
                for (idx, (stype, label, _, body)) in normalized_sections.iter().enumerate() {
                    tx.execute(
                        "INSERT INTO hymn_sections (hymn_id, section_type, label, order_index, body)
                         VALUES (?1, ?2, ?3, ?4, ?5)",
                        params![hid, stype, label, (idx + 1) as i64, body],
                    )
                    .map_err(|e| e.to_string())?;
                    body_parts.push(body.as_str());
                }
                tx.execute(
                    "INSERT INTO hymns_fts (hymn_id, number, title, body) VALUES (?1, ?2, ?3, ?4)",
                    params![hid, h.number.to_string(), title, body_parts.join("\n")],
                )
                .map_err(|e| e.to_string())?;
                updated += 1;
            }
        }
    }

    tx.commit().map_err(|e| e.to_string())?;

    Ok(ContentSyncReport {
        content_version: content_version.to_string(),
        added,
        updated,
        skipped_local_edit,
        skipped_custom,
        backup_file,
        notes,
    })
}

#[tauri::command]
pub async fn sync_content_from_url(
    db: State<'_, AppDb>,
    db_path: State<'_, AppDbPath>,
    manifest_url: Option<String>,
) -> Result<ContentSyncReport, String> {
    let raw_url = manifest_url
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_MANIFEST_URL.to_string());
    let valid_url = validate_sync_url(&raw_url)?.to_string();

    let (manifest, hymns) = tauri::async_runtime::spawn_blocking(move || {
        let manifest_text = fetch_json_url(&valid_url)?;
        let manifest: ContentManifest = serde_json::from_str(&manifest_text)
            .map_err(|e| format!("Format content-manifest.json tidak valid: {e}"))?;
        let hymns = if let Some(inline) = manifest.hymns.clone() {
            inline
        } else if let Some(hymns_url_raw) = manifest.hymns_url.clone() {
            let full_url = resolve_relative_url(&valid_url, &hymns_url_raw);
            validate_sync_url(&full_url)?;
            let hymns_text = fetch_json_url(&full_url)?;
            serde_json::from_str::<Vec<IncomingHymn>>(&hymns_text)
                .map_err(|e| format!("Format file data pujian tidak valid: {e}"))?
        } else {
            return Err("Manifest tidak memuat daftar pujian maupun hymnsUrl.".into());
        };
        Ok::<_, String>((manifest, hymns))
    })
    .await
    .map_err(|e| format!("Gagal menjalankan sinkronisasi: {e}"))??;

    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    let backup_file = backup_db_conn(&conn, &db_path.0, "sync")?;
    let report = apply_hymns_sync_conn(
        &mut conn,
        &manifest.content_version,
        &hymns,
        manifest.notes,
        backup_file,
    )?;

    let now_secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let _ = conn.execute(
        "INSERT INTO app_settings (key, value_json) VALUES ('sync.lastContentVersion', ?1)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
        params![serde_json::to_string(&report.content_version).unwrap_or_default()],
    );
    let _ = conn.execute(
        "INSERT INTO app_settings (key, value_json) VALUES ('sync.lastSyncEpoch', ?1)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
        params![now_secs.to_string()],
    );

    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::run_migrations;
    use std::fs;

    #[test]
    fn sync_merge_preserves_custom_and_user_edited_hymns() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             CREATE TABLE hymns (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 book_code TEXT NOT NULL DEFAULT 'KR',
                 number INTEGER NOT NULL,
                 lang TEXT NOT NULL DEFAULT 'id',
                 title TEXT NOT NULL,
                 is_custom INTEGER NOT NULL DEFAULT 0,
                 user_edited INTEGER NOT NULL DEFAULT 0,
                 updated_at TEXT NOT NULL DEFAULT (datetime('now')),
                 UNIQUE(book_code, number, lang)
             );
             CREATE TABLE hymn_sections (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 hymn_id INTEGER NOT NULL REFERENCES hymns(id) ON DELETE CASCADE,
                 section_type TEXT NOT NULL,
                 label TEXT NOT NULL,
                 order_index INTEGER NOT NULL,
                 body TEXT NOT NULL
             );
             CREATE VIRTUAL TABLE hymns_fts USING fts5(hymn_id UNINDEXED, number, title, body);
             CREATE TABLE service_lineups (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
             INSERT INTO service_lineups VALUES (1, 'Sabat Gereja');
             INSERT INTO hymns (book_code, number, lang, title, is_custom, user_edited) VALUES ('KR', 1, 'id', 'Judul Lama', 0, 0);
             INSERT INTO hymn_sections (hymn_id, section_type, label, order_index, body) VALUES (1, 'verse', '1', 1, 'Lirik lama');
             INSERT INTO hymns_fts (hymn_id, number, title, body) VALUES (1, '1', 'Judul Lama', 'Lirik lama');
             INSERT INTO hymns (book_code, number, lang, title, is_custom, user_edited) VALUES ('KR', 2, 'id', 'Editan Lokal', 0, 1);
             INSERT INTO hymn_sections (hymn_id, section_type, label, order_index, body) VALUES (2, 'verse', '1', 1, 'Tetap pakai ini');
             INSERT INTO hymns (book_code, number, lang, title, is_custom, user_edited) VALUES ('KR', 531, 'id', 'Lagu Gereja Sendiri', 1, 0);
             INSERT INTO hymn_sections (hymn_id, section_type, label, order_index, body) VALUES (3, 'verse', '1', 1, 'Kustom');",
        )
        .unwrap();

        let incoming = vec![
            IncomingHymn {
                book_code: "KR".into(),
                number: 1,
                lang: "id".into(),
                title: "Pujilah Allah Yang Esa".into(),
                sections: vec![IncomingSection {
                    section_type: "verse".into(),
                    label: "1".into(),
                    order_index: Some(1),
                    body: "Lirik diperbaiki".into(),
                }],
            },
            IncomingHymn {
                book_code: "KR".into(),
                number: 2,
                lang: "id".into(),
                title: "Judul Remote".into(),
                sections: vec![IncomingSection {
                    section_type: "verse".into(),
                    label: "1".into(),
                    order_index: Some(1),
                    body: "Remote".into(),
                }],
            },
            IncomingHymn {
                book_code: "KR".into(),
                number: 531,
                lang: "id".into(),
                title: "Remote Clash".into(),
                sections: vec![IncomingSection {
                    section_type: "verse".into(),
                    label: "1".into(),
                    order_index: Some(1),
                    body: "Remote".into(),
                }],
            },
            IncomingHymn {
                book_code: "KR".into(),
                number: 462,
                lang: "id".into(),
                title: "Lagu Baru Lengkap".into(),
                sections: vec![IncomingSection {
                    section_type: "verse".into(),
                    label: "1".into(),
                    order_index: Some(1),
                    body: "Syukur baru".into(),
                }],
            },
        ];

        let rep = apply_hymns_sync_conn(&mut conn, "2026.12.27", &incoming, None, None).unwrap();
        assert_eq!(rep.added, 1);
        assert_eq!(rep.updated, 1);
        assert_eq!(rep.skipped_local_edit, 1);
        assert_eq!(rep.skipped_custom, 1);

        let t1: String = conn.query_row("SELECT title FROM hymns WHERE number=1", [], |r| r.get(0)).unwrap();
        let t2: String = conn.query_row("SELECT title FROM hymns WHERE number=2", [], |r| r.get(0)).unwrap();
        let t531: String = conn.query_row("SELECT title FROM hymns WHERE number=531", [], |r| r.get(0)).unwrap();
        let fts_462: i64 = conn.query_row("SELECT COUNT(*) FROM hymns_fts WHERE hymns_fts MATCH 'Syukur'", [], |r| r.get(0)).unwrap();
        let lineups_cnt: i64 = conn.query_row("SELECT COUNT(*) FROM service_lineups", [], |r| r.get(0)).unwrap();

        assert_eq!(t1, "Pujilah Allah Yang Esa");
        assert_eq!(t2, "Editan Lokal");
        assert_eq!(t531, "Lagu Gereja Sendiri");
        assert_eq!(fts_462, 1);
        assert_eq!(lineups_cnt, 1);
    }

    #[test]
    fn migration_v0_to_v1_and_backup_pruning() {
        let dir = std::env::temp_dir().join(format!("sermoncast_mig_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let db_path = dir.join("sermoncast.db");

        let conn = Connection::open(&db_path).unwrap();
        conn.execute_batch(
            "CREATE TABLE hymns (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 book_code TEXT NOT NULL,
                 number INTEGER NOT NULL,
                 lang TEXT NOT NULL,
                 title TEXT NOT NULL,
                 is_custom INTEGER NOT NULL DEFAULT 0
             );
             INSERT INTO hymns (book_code, number, lang, title) VALUES ('KR', 1, 'id', 'Lagu Lama');",
        )
        .unwrap();

        run_migrations(&conn, Some(&db_path)).unwrap();
        let ver: i64 = conn.query_row("PRAGMA user_version;", [], |r| r.get(0)).unwrap();
        assert_eq!(ver, 1);
        let ue: i64 = conn.query_row("SELECT user_edited FROM hymns WHERE number=1", [], |r| r.get(0)).unwrap();
        assert_eq!(ue, 0);

        for i in 0..4 {
            backup_db_conn(&conn, &db_path, &format!("test_{i}")).unwrap();
            std::thread::sleep(Duration::from_millis(5));
        }
        let bak_count = fs::read_dir(dir.join("backups"))
            .unwrap()
            .filter_map(Result::ok)
            .filter(|e| e.file_name().to_string_lossy().ends_with(".db.bak"))
            .count();
        assert!(bak_count <= 3, "expected <= 3 backups, got {bak_count}");

        drop(conn);
        let _ = fs::remove_dir_all(&dir);
    }
}
