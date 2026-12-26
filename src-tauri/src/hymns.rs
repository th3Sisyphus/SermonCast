use crate::db::AppDb;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HymnSummary {
    pub id: i64,
    pub book_code: String,
    pub number: i64,
    pub lang: String,
    pub title: String,
    pub is_custom: bool,
    pub section_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HymnSection {
    pub id: i64,
    pub section_type: String,
    pub label: String,
    pub order_index: i64,
    pub body: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HymnDetail {
    pub id: i64,
    pub book_code: String,
    pub number: i64,
    pub lang: String,
    pub title: String,
    pub is_custom: bool,
    pub sections: Vec<HymnSection>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveSectionInput {
    pub section_type: String,
    pub label: String,
    pub body: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveHymnInput {
    pub id: Option<i64>,
    pub book_code: String,
    pub number: i64,
    pub lang: String,
    pub title: String,
    pub sections: Vec<SaveSectionInput>,
}

fn build_fts_query(raw: &str) -> Option<String> {
    let tokens: Vec<String> = raw
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty())
        .map(|t| format!("{t}*"))
        .collect();
    if tokens.is_empty() {
        None
    } else {
        Some(tokens.join(" "))
    }
}

pub fn search_hymns_conn(
    conn: &Connection,
    query: &str,
    limit: i64,
) -> Result<Vec<HymnSummary>, String> {
    let q = query.trim();
    let lim = limit.clamp(1, 100);

    let map_row = |r: &rusqlite::Row<'_>| -> rusqlite::Result<HymnSummary> {
        Ok(HymnSummary {
            id: r.get(0)?,
            book_code: r.get(1)?,
            number: r.get(2)?,
            lang: r.get(3)?,
            title: r.get(4)?,
            is_custom: r.get::<_, i64>(5)? != 0,
            section_count: r.get(6)?,
        })
    };

    if q.is_empty() {
        let mut stmt = conn
            .prepare(
                "SELECT h.id, h.book_code, h.number, h.lang, h.title, h.is_custom,
                        (SELECT COUNT(*) FROM hymn_sections s WHERE s.hymn_id = h.id)
                 FROM hymns h
                 ORDER BY h.book_code ASC, h.number ASC
                 LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;
        return stmt
            .query_map(params![lim], map_row)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string());
    }

    if q.chars().all(|c| c.is_ascii_digit()) {
        let exact = q.parse::<i64>().unwrap_or(-1);
        let mut stmt = conn
            .prepare(
                "SELECT h.id, h.book_code, h.number, h.lang, h.title, h.is_custom,
                        (SELECT COUNT(*) FROM hymn_sections s WHERE s.hymn_id = h.id)
                 FROM hymns h
                 WHERE CAST(h.number AS TEXT) LIKE (?1 || '%')
                 ORDER BY (h.number = ?2) DESC, h.number ASC, h.book_code ASC
                 LIMIT ?3",
            )
            .map_err(|e| e.to_string())?;
        return stmt
            .query_map(params![q, exact, lim], map_row)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string());
    }

    if let Some(fts_q) = build_fts_query(q) {
        let mut stmt = conn
            .prepare(
                "SELECT h.id, h.book_code, h.number, h.lang, h.title, h.is_custom,
                        (SELECT COUNT(*) FROM hymn_sections s WHERE s.hymn_id = h.id)
                 FROM hymns_fts f
                 JOIN hymns h ON h.id = f.hymn_id
                 WHERE hymns_fts MATCH ?1
                 ORDER BY bm25(hymns_fts, 0.0, 5.0, 10.0, 1.0), h.number ASC
                 LIMIT ?2",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![fts_q, lim], map_row)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        if !rows.is_empty() {
            return Ok(rows);
        }
    }

    let mut stmt = conn
        .prepare(
            "SELECT h.id, h.book_code, h.number, h.lang, h.title, h.is_custom,
                    (SELECT COUNT(*) FROM hymn_sections s WHERE s.hymn_id = h.id)
             FROM hymns h
             WHERE h.title LIKE ('%' || ?1 || '%')
             ORDER BY h.number ASC
             LIMIT ?2",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![q, lim], map_row)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string());
    rows
}

pub fn get_hymn_conn(conn: &Connection, id: i64) -> Result<HymnDetail, String> {
    let (hid, book_code, number, lang, title, is_custom) = conn
        .query_row(
            "SELECT id, book_code, number, lang, title, is_custom FROM hymns WHERE id = ?1",
            params![id],
            |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, i64>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, i64>(5)? != 0,
                ))
            },
        )
        .map_err(|_| format!("Lagu dengan ID {id} tidak ditemukan."))?;

    let mut stmt = conn
        .prepare(
            "SELECT id, section_type, label, order_index, body
             FROM hymn_sections
             WHERE hymn_id = ?1
             ORDER BY order_index ASC",
        )
        .map_err(|e| e.to_string())?;
    let sections = stmt
        .query_map(params![hid], |r| {
            Ok(HymnSection {
                id: r.get(0)?,
                section_type: r.get(1)?,
                label: r.get(2)?,
                order_index: r.get(3)?,
                body: r.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    Ok(HymnDetail {
        id: hid,
        book_code,
        number,
        lang,
        title,
        is_custom,
        sections,
    })
}

pub fn save_hymn_conn(conn: &mut Connection, input: SaveHymnInput) -> Result<HymnDetail, String> {
    let book_code = input.book_code.trim().to_uppercase();
    let lang = input.lang.trim().to_lowercase();
    let title = input.title.trim().to_string();

    if book_code.is_empty() {
        return Err("Kode buku lagu wajib diisi.".into());
    }
    if input.number <= 0 {
        return Err("Nomor lagu harus lebih dari 0.".into());
    }
    if lang.is_empty() {
        return Err("Bahasa lagu wajib diisi.".into());
    }
    if title.is_empty() {
        return Err("Judul lagu wajib diisi.".into());
    }

    let valid_sections: Vec<(String, String, String)> = input
        .sections
        .into_iter()
        .filter_map(|s| {
            let body = s.body.trim().to_string();
            if body.is_empty() {
                return None;
            }
            let stype = match s.section_type.as_str() {
                "verse" | "chorus" | "bridge" => s.section_type,
                _ => return None,
            };
            Some((stype, s.label.trim().to_string(), body))
        })
        .collect();

    if valid_sections.is_empty() {
        return Err("Minimal satu bait atau reff berisi lirik wajib diisi.".into());
    }

    let tx = conn.transaction().map_err(|e| e.to_string())?;

    let hymn_id = if let Some(id) = input.id {
        let changed = tx
            .execute(
                "UPDATE hymns
                 SET book_code = ?1, number = ?2, lang = ?3, title = ?4, user_edited = 1, updated_at = datetime('now')
                 WHERE id = ?5",
                params![book_code, input.number, lang, title, id],
            )
            .map_err(|e| {
                if e.to_string().contains("UNIQUE") {
                    "Nomor lagu tersebut sudah ada untuk buku dan bahasa ini.".to_string()
                } else {
                    e.to_string()
                }
            })?;
        if changed == 0 {
            return Err(format!("Lagu dengan ID {id} tidak ditemukan."));
        }
        tx.execute("DELETE FROM hymn_sections WHERE hymn_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM hymns_fts WHERE hymn_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        id
    } else {
        tx.execute(
            "INSERT INTO hymns (book_code, number, lang, title, is_custom)
             VALUES (?1, ?2, ?3, ?4, 1)",
            params![book_code, input.number, lang, title],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE") {
                "Nomor lagu tersebut sudah ada untuk buku dan bahasa ini.".to_string()
            } else {
                e.to_string()
            }
        })?;
        tx.last_insert_rowid()
    };

    let mut full_body_parts = Vec::with_capacity(valid_sections.len());
    for (idx, (stype, raw_label, body)) in valid_sections.into_iter().enumerate() {
        let label = if !raw_label.is_empty() {
            raw_label
        } else if stype == "chorus" {
            "Reff".to_string()
        } else if stype == "bridge" {
            "Bridge".to_string()
        } else {
            (idx + 1).to_string()
        };
        tx.execute(
            "INSERT INTO hymn_sections (hymn_id, section_type, label, order_index, body)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![hymn_id, stype, label, (idx + 1) as i64, body],
        )
        .map_err(|e| e.to_string())?;
        full_body_parts.push(body);
    }

    tx.execute(
        "INSERT INTO hymns_fts (hymn_id, number, title, body) VALUES (?1, ?2, ?3, ?4)",
        params![hymn_id, input.number.to_string(), title, full_body_parts.join("\n")],
    )
    .map_err(|e| e.to_string())?;

    tx.commit().map_err(|e| e.to_string())?;
    get_hymn_conn(conn, hymn_id)
}

pub fn delete_hymn_conn(conn: &mut Connection, id: i64) -> Result<(), String> {
    let is_custom: i64 = conn
        .query_row("SELECT is_custom FROM hymns WHERE id = ?1", params![id], |r| {
            r.get(0)
        })
        .map_err(|_| format!("Lagu dengan ID {id} tidak ditemukan."))?;

    if is_custom == 0 {
        return Err("Lagu bawaan tidak dapat dihapus (hanya dapat diedit).".into());
    }

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM hymns_fts WHERE hymn_id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM hymns WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn search_hymns(
    db: State<AppDb>,
    query: String,
    limit: Option<i64>,
) -> Result<Vec<HymnSummary>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    search_hymns_conn(&conn, &query, limit.unwrap_or(35))
}

#[tauri::command]
pub fn get_hymn(db: State<AppDb>, id: i64) -> Result<HymnDetail, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    get_hymn_conn(&conn, id)
}

#[tauri::command]
pub fn save_hymn(db: State<AppDb>, input: SaveHymnInput) -> Result<HymnDetail, String> {
    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    save_hymn_conn(&mut conn, input)
}

#[tauri::command]
pub fn delete_hymn(db: State<AppDb>, id: i64) -> Result<(), String> {
    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    delete_hymn_conn(&mut conn, id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::OpenFlags;
    use std::path::Path;

    #[test]
    fn search_seed_hymns_by_number_and_text() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../data/sermoncast.db");
        let conn = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .expect("open seed sermoncast.db read-only");

        let by_num = search_hymns_conn(&conn, "1", 10).unwrap();
        assert!(!by_num.is_empty());
        assert_eq!(by_num[0].number, 1);

        let by_text = search_hymns_conn(&conn, "Pujilah", 10).unwrap();
        assert!(by_text.iter().any(|h| h.number == 1));

        let by_punct = search_hymns_conn(&conn, "Allah-Yang (Esa)*", 10).unwrap();
        assert!(!by_punct.is_empty());

        let detail = get_hymn_conn(&conn, by_num[0].id).unwrap();
        assert_eq!(detail.number, 1);
        assert!(detail.sections.len() >= 3);
    }

    #[test]
    fn crud_custom_hymn_in_memory() {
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
                 section_type TEXT NOT NULL CHECK(section_type IN ('verse', 'chorus', 'bridge')),
                 label TEXT NOT NULL,
                 order_index INTEGER NOT NULL,
                 body TEXT NOT NULL
             );
             CREATE VIRTUAL TABLE hymns_fts USING fts5(hymn_id UNINDEXED, number, title, body);",
        )
        .unwrap();

        let created = save_hymn_conn(
            &mut conn,
            SaveHymnInput {
                id: None,
                book_code: "kr".into(),
                number: 462,
                lang: "id".into(),
                title: "Lagu Kustom".into(),
                sections: vec![SaveSectionInput {
                    section_type: "verse".into(),
                    label: "1".into(),
                    body: "Haleluya puji Tuhan".into(),
                }],
            },
        )
        .unwrap();
        assert!(created.is_custom);
        assert_eq!(created.book_code, "KR");

        let found = search_hymns_conn(&conn, "Haleluya", 10).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].id, created.id);

        let updated = save_hymn_conn(
            &mut conn,
            SaveHymnInput {
                id: Some(created.id),
                book_code: "KR".into(),
                number: 462,
                lang: "id".into(),
                title: "Lagu Revisi".into(),
                sections: vec![SaveSectionInput {
                    section_type: "chorus".into(),
                    label: "".into(),
                    body: "Syukur abadi selamanya".into(),
                }],
            },
        )
        .unwrap();
        assert_eq!(updated.title, "Lagu Revisi");
        assert_eq!(updated.sections[0].label, "Reff");
        assert!(search_hymns_conn(&conn, "Haleluya", 10).unwrap().is_empty());
        assert_eq!(search_hymns_conn(&conn, "Syukur", 10).unwrap().len(), 1);

        delete_hymn_conn(&mut conn, created.id).unwrap();
        assert!(search_hymns_conn(&conn, "Syukur", 10).unwrap().is_empty());

        conn.execute(
            "INSERT INTO hymns (book_code, number, lang, title, is_custom) VALUES ('KR', 1, 'id', 'Bawaan', 0)",
            [],
        )
        .unwrap();
        let bundled_id = conn.last_insert_rowid();
        assert!(delete_hymn_conn(&mut conn, bundled_id).is_err());
    }
}
