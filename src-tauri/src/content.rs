use crate::db::AppDb;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, State};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SermonOutline {
    pub id: i64,
    pub title: String,
    pub markdown_content: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveOutlineInput {
    pub id: Option<i64>,
    pub title: String,
    pub markdown_content: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomSlide {
    pub id: i64,
    pub name: String,
    pub slide_type: String,
    pub content_or_path: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveCustomSlideInput {
    pub id: Option<i64>,
    pub name: String,
    pub slide_type: String,
    pub content_or_path: Option<String>,
    pub bytes_base64: Option<String>,
    pub file_ext: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceLineup {
    pub id: i64,
    pub name: String,
    pub service_date: Option<String>,
    pub payload_json: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveLineupInput {
    pub id: Option<i64>,
    pub name: String,
    pub service_date: Option<String>,
    pub payload_json: String,
}

fn resolve_media_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = if cfg!(debug_assertions) {
        let dev_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../data/media");
        dev_dir
    } else {
        app.path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("media")
    };
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn validate_media_filename(name: &str) -> Result<&str, String> {
    let trimmed = name.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
    {
        return Err("Nama file media tidak valid.".into());
    }
    Ok(trimmed)
}

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for b in input.bytes() {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' | b'\r' | b'\n' | b' ' | b'\t' => continue,
            _ => return Err("Data base64 tidak valid.".into()),
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xFF) as u8);
        }
    }
    Ok(out)
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((bytes.len() + 2) / 3 * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = *chunk.get(1).unwrap_or(&0) as u32;
        let b2 = *chunk.get(2).unwrap_or(&0) as u32;
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((n >> 6) & 63) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(n & 63) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

// ---------------------------------------------------------------------------
// Sermon Outlines CRUD
// ---------------------------------------------------------------------------

pub fn list_outlines_conn(conn: &Connection) -> Result<Vec<SermonOutline>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, title, markdown_content, updated_at
             FROM sermon_outlines
             ORDER BY updated_at DESC, id DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(SermonOutline {
                id: r.get(0)?,
                title: r.get(1)?,
                markdown_content: r.get(2)?,
                updated_at: r.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string());
    rows
}

pub fn save_outline_conn(
    conn: &Connection,
    input: SaveOutlineInput,
) -> Result<SermonOutline, String> {
    let title = input.title.trim().to_string();
    if title.is_empty() {
        return Err("Judul poin khotbah wajib diisi.".into());
    }

    let id = if let Some(existing_id) = input.id {
        let changed = conn
            .execute(
                "UPDATE sermon_outlines
                 SET title = ?1, markdown_content = ?2, updated_at = datetime('now')
                 WHERE id = ?3",
                params![title, input.markdown_content, existing_id],
            )
            .map_err(|e| e.to_string())?;
        if changed == 0 {
            return Err("Poin khotbah tidak ditemukan.".into());
        }
        existing_id
    } else {
        conn.execute(
            "INSERT INTO sermon_outlines (title, markdown_content) VALUES (?1, ?2)",
            params![title, input.markdown_content],
        )
        .map_err(|e| e.to_string())?;
        conn.last_insert_rowid()
    };

    conn.query_row(
        "SELECT id, title, markdown_content, updated_at FROM sermon_outlines WHERE id = ?1",
        params![id],
        |r| {
            Ok(SermonOutline {
                id: r.get(0)?,
                title: r.get(1)?,
                markdown_content: r.get(2)?,
                updated_at: r.get(3)?,
            })
        },
    )
    .map_err(|e| e.to_string())
}

pub fn delete_outline_conn(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM sermon_outlines WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Custom Slides CRUD
// ---------------------------------------------------------------------------

pub fn list_custom_slides_conn(conn: &Connection) -> Result<Vec<CustomSlide>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, name, slide_type, content_or_path, updated_at
             FROM custom_slides
             ORDER BY id DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(CustomSlide {
                id: r.get(0)?,
                name: r.get(1)?,
                slide_type: r.get(2)?,
                content_or_path: r.get(3)?,
                updated_at: r.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string());
    rows
}

fn sanitize_ext(raw: Option<String>, fallback: &str) -> String {
    let s = raw
        .unwrap_or_default()
        .trim()
        .trim_start_matches('.')
        .to_ascii_lowercase();
    let cleaned: String = s.chars().filter(|c| c.is_ascii_alphanumeric()).collect();
    if cleaned.is_empty() {
        fallback.to_string()
    } else {
        cleaned
    }
}

pub fn save_custom_slide_conn(
    conn: &Connection,
    media_dir: &Path,
    input: SaveCustomSlideInput,
) -> Result<CustomSlide, String> {
    let name = input.name.trim().to_string();
    let slide_type = input.slide_type.trim().to_lowercase();
    if name.is_empty() {
        return Err("Nama slide wajib diisi.".into());
    }
    if !matches!(
        slide_type.as_str(),
        "markdown" | "image" | "pdf" | "google_slides"
    ) {
        return Err(format!("Tipe slide tidak valid: {slide_type}"));
    }

    let content_or_path = match slide_type.as_str() {
        "markdown" => {
            let text = input.content_or_path.unwrap_or_default();
            if text.trim().is_empty() {
                return Err("Konten Markdown wajib diisi.".into());
            }
            text
        }
        "google_slides" => {
            let url = input.content_or_path.unwrap_or_default().trim().to_string();
            if !url.starts_with("https://") {
                return Err("URL Google Slides harus diawali https://.".into());
            }
            url
        }
        "image" | "pdf" => {
            if let Some(b64) = input.bytes_base64.filter(|s| !s.trim().is_empty()) {
                fs::create_dir_all(media_dir).map_err(|e| e.to_string())?;
                let bytes = decode_base64(&b64)?;
                let ext = sanitize_ext(input.file_ext, if slide_type == "pdf" { "pdf" } else { "png" });
                let nanos = SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .map(|d| d.as_nanos())
                    .unwrap_or(0);
                let filename = format!("slide_{nanos}.{ext}");
                fs::write(media_dir.join(&filename), bytes).map_err(|e| e.to_string())?;
                filename
            } else if let Some(existing_name) = input.content_or_path.filter(|s| !s.trim().is_empty()) {
                validate_media_filename(&existing_name)?.to_string()
            } else {
                return Err("File gambar/PDF wajib dipilih.".into());
            }
        }
        _ => unreachable!(),
    };

    let id = if let Some(existing_id) = input.id {
        let changed = conn
            .execute(
                "UPDATE custom_slides
                 SET name = ?1, slide_type = ?2, content_or_path = ?3, updated_at = datetime('now')
                 WHERE id = ?4",
                params![name, slide_type, content_or_path, existing_id],
            )
            .map_err(|e| e.to_string())?;
        if changed == 0 {
            return Err("Slide kustom tidak ditemukan.".into());
        }
        existing_id
    } else {
        conn.execute(
            "INSERT INTO custom_slides (name, slide_type, content_or_path) VALUES (?1, ?2, ?3)",
            params![name, slide_type, content_or_path],
        )
        .map_err(|e| e.to_string())?;
        conn.last_insert_rowid()
    };

    conn.query_row(
        "SELECT id, name, slide_type, content_or_path, updated_at FROM custom_slides WHERE id = ?1",
        params![id],
        |r| {
            Ok(CustomSlide {
                id: r.get(0)?,
                name: r.get(1)?,
                slide_type: r.get(2)?,
                content_or_path: r.get(3)?,
                updated_at: r.get(4)?,
            })
        },
    )
    .map_err(|e| e.to_string())
}

pub fn delete_custom_slide_conn(
    conn: &Connection,
    media_dir: &Path,
    id: i64,
) -> Result<(), String> {
    let row: Option<(String, String)> = conn
        .query_row(
            "SELECT slide_type, content_or_path FROM custom_slides WHERE id = ?1",
            params![id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .ok();
    conn.execute("DELETE FROM custom_slides WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;

    if let Some((stype, path)) = row {
        if matches!(stype.as_str(), "image" | "pdf") {
            if let Ok(valid_name) = validate_media_filename(&path) {
                let target = media_dir.join(valid_name);
                if target.exists() {
                    let _ = fs::remove_file(target);
                }
            }
        }
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Tauri Commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn list_outlines(db: State<AppDb>) -> Result<Vec<SermonOutline>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    list_outlines_conn(&conn)
}

#[tauri::command]
pub fn save_outline(db: State<AppDb>, input: SaveOutlineInput) -> Result<SermonOutline, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    save_outline_conn(&conn, input)
}

#[tauri::command]
pub fn delete_outline(db: State<AppDb>, id: i64) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    delete_outline_conn(&conn, id)
}

#[tauri::command]
pub fn list_custom_slides(db: State<AppDb>) -> Result<Vec<CustomSlide>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    list_custom_slides_conn(&conn)
}

#[tauri::command]
pub fn save_custom_slide(
    app: AppHandle,
    db: State<AppDb>,
    input: SaveCustomSlideInput,
) -> Result<CustomSlide, String> {
    let media_dir = resolve_media_dir(&app)?;
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    save_custom_slide_conn(&conn, &media_dir, input)
}

#[tauri::command]
pub fn read_slide_media(app: AppHandle, filename: String) -> Result<String, String> {
    let valid = validate_media_filename(&filename)?;
    let media_dir = resolve_media_dir(&app)?;
    let bytes = fs::read(media_dir.join(valid))
        .map_err(|e| format!("Gagal membaca file media '{valid}': {e}"))?;
    Ok(encode_base64(&bytes))
}

#[tauri::command]
pub fn delete_custom_slide(
    app: AppHandle,
    db: State<AppDb>,
    id: i64,
) -> Result<(), String> {
    let media_dir = resolve_media_dir(&app)?;
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    delete_custom_slide_conn(&conn, &media_dir, id)
}

// ---------------------------------------------------------------------------
// Service Lineups CRUD
// ---------------------------------------------------------------------------

pub fn list_lineups_conn(conn: &Connection) -> Result<Vec<ServiceLineup>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, name, service_date, payload_json, updated_at
             FROM service_lineups
             ORDER BY COALESCE(service_date, '') DESC, updated_at DESC, id DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(ServiceLineup {
                id: r.get(0)?,
                name: r.get(1)?,
                service_date: r.get(2)?,
                payload_json: r.get(3)?,
                updated_at: r.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string());
    rows
}

pub fn save_lineup_conn(
    conn: &Connection,
    input: SaveLineupInput,
) -> Result<ServiceLineup, String> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err("Nama jadwal ibadah wajib diisi.".into());
    }
    serde_json::from_str::<serde_json::Value>(&input.payload_json)
        .map_err(|e| format!("Format JSON jadwal tidak valid: {e}"))?;
    let sdate = input
        .service_date
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let id = if let Some(existing_id) = input.id {
        let changed = conn
            .execute(
                "UPDATE service_lineups
                 SET name = ?1, service_date = ?2, payload_json = ?3, updated_at = datetime('now')
                 WHERE id = ?4",
                params![name, sdate, input.payload_json, existing_id],
            )
            .map_err(|e| e.to_string())?;
        if changed == 0 {
            return Err("Jadwal ibadah tidak ditemukan.".into());
        }
        existing_id
    } else {
        conn.execute(
            "INSERT INTO service_lineups (name, service_date, payload_json) VALUES (?1, ?2, ?3)",
            params![name, sdate, input.payload_json],
        )
        .map_err(|e| e.to_string())?;
        conn.last_insert_rowid()
    };

    conn.query_row(
        "SELECT id, name, service_date, payload_json, updated_at FROM service_lineups WHERE id = ?1",
        params![id],
        |r| {
            Ok(ServiceLineup {
                id: r.get(0)?,
                name: r.get(1)?,
                service_date: r.get(2)?,
                payload_json: r.get(3)?,
                updated_at: r.get(4)?,
            })
        },
    )
    .map_err(|e| e.to_string())
}

pub fn delete_lineup_conn(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM service_lineups WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn list_lineups(db: State<AppDb>) -> Result<Vec<ServiceLineup>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    list_lineups_conn(&conn)
}

#[tauri::command]
pub fn save_lineup(db: State<AppDb>, input: SaveLineupInput) -> Result<ServiceLineup, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    save_lineup_conn(&conn, input)
}

#[tauri::command]
pub fn delete_lineup(db: State<AppDb>, id: i64) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    delete_lineup_conn(&conn, id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn outlines_and_custom_slides_crud_in_memory() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE sermon_outlines (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 title TEXT NOT NULL,
                 markdown_content TEXT NOT NULL,
                 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
             );
             CREATE TABLE custom_slides (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 name TEXT NOT NULL,
                 slide_type TEXT NOT NULL CHECK(slide_type IN ('markdown', 'image', 'pdf', 'google_slides')),
                 content_or_path TEXT NOT NULL,
                 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
             );
             CREATE TABLE service_lineups (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 name TEXT NOT NULL,
                 service_date TEXT,
                 payload_json TEXT NOT NULL,
                 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
             );",
        )
        .unwrap();

        // Outlines CRUD
        let created = save_outline_conn(
            &conn,
            SaveOutlineInput {
                id: None,
                title: "Kasih Karunia".into(),
                markdown_content: "# Poin 1\nYoh 3:16".into(),
            },
        )
        .unwrap();
        assert_eq!(list_outlines_conn(&conn).unwrap().len(), 1);
        let updated = save_outline_conn(
            &conn,
            SaveOutlineInput {
                id: Some(created.id),
                title: "Kasih Karunia (Revisi)".into(),
                markdown_content: "# Poin 1\n- Sabar\n- Murah hati".into(),
            },
        )
        .unwrap();
        assert_eq!(updated.title, "Kasih Karunia (Revisi)");
        delete_outline_conn(&conn, created.id).unwrap();
        assert!(list_outlines_conn(&conn).unwrap().is_empty());

        // Path traversal rejected
        assert!(validate_media_filename("../secret.db").is_err());
        assert!(validate_media_filename("sub/file.png").is_err());
        assert!(validate_media_filename("sub\\file.png").is_err());
        assert!(validate_media_filename("slide_123.png").is_ok());

        // Custom slides CRUD (markdown + image file)
        let tmp_dir = std::env::temp_dir().join(format!("sermoncast_media_test_{}", std::process::id()));
        let md_slide = save_custom_slide_conn(
            &conn,
            &tmp_dir,
            SaveCustomSlideInput {
                id: None,
                name: "Pengumuman".into(),
                slide_type: "markdown".into(),
                content_or_path: Some("# Warta Gereja\n- Ibadah Jumat 19.00".into()),
                bytes_base64: None,
                file_ext: None,
            },
        )
        .unwrap();
        let img_slide = save_custom_slide_conn(
            &conn,
            &tmp_dir,
            SaveCustomSlideInput {
                id: None,
                name: "Banner".into(),
                slide_type: "image".into(),
                content_or_path: None,
                bytes_base64: Some(encode_base64(b"fake-png-bytes")),
                file_ext: Some(".png".into()),
            },
        )
        .unwrap();
        assert_eq!(list_custom_slides_conn(&conn).unwrap().len(), 2);
        let saved_file = tmp_dir.join(&img_slide.content_or_path);
        assert!(saved_file.exists());

        delete_custom_slide_conn(&conn, &tmp_dir, img_slide.id).unwrap();
        assert!(!saved_file.exists());
        delete_custom_slide_conn(&conn, &tmp_dir, md_slide.id).unwrap();
        assert!(list_custom_slides_conn(&conn).unwrap().is_empty());
        let _ = fs::remove_dir_all(&tmp_dir);

        // Service lineups CRUD + JSON validation
        assert!(save_lineup_conn(
            &conn,
            SaveLineupInput {
                id: None,
                name: "Bad".into(),
                service_date: None,
                payload_json: "{invalid".into(),
            }
        )
        .is_err());

        let l = save_lineup_conn(
            &conn,
            SaveLineupInput {
                id: None,
                name: "Kebaktian Sabat".into(),
                service_date: Some("2026-12-26".into()),
                payload_json: r#"{"sermon":{"title":"Kasih"}}"#.into(),
            },
        )
        .unwrap();
        assert_eq!(list_lineups_conn(&conn).unwrap().len(), 1);
        let l2 = save_lineup_conn(
            &conn,
            SaveLineupInput {
                id: Some(l.id),
                name: "Sabat Pagi".into(),
                service_date: Some("2026-12-26".into()),
                payload_json: r#"{"sermon":{"title":"Iman"}}"#.into(),
            },
        )
        .unwrap();
        assert_eq!(l2.name, "Sabat Pagi");
        delete_lineup_conn(&conn, l.id).unwrap();
        assert!(list_lineups_conn(&conn).unwrap().is_empty());
    }
}
