use crate::db::AppDb;
use rusqlite::{params, Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeSet, HashMap};
use std::fs;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

// Canonical 66 Protestant books: (book_num, id_name, id_abbr, en_name, en_abbr)
const CANONICAL_BOOKS: &[(i64, &str, &str, &str, &str)] = &[
    (1, "Kejadian", "Kej", "Genesis", "Gen"),
    (2, "Keluaran", "Kel", "Exodus", "Exo"),
    (3, "Imamat", "Im", "Leviticus", "Lev"),
    (4, "Bilangan", "Bil", "Numbers", "Num"),
    (5, "Ulangan", "Ul", "Deuteronomy", "Deu"),
    (6, "Yosua", "Yos", "Joshua", "Jos"),
    (7, "Hakim-hakim", "Hak", "Judges", "Jdg"),
    (8, "Rut", "Rut", "Ruth", "Rut"),
    (9, "1 Samuel", "1Sam", "1 Samuel", "1Sa"),
    (10, "2 Samuel", "2Sam", "2 Samuel", "2Sa"),
    (11, "1 Raja-raja", "1Raj", "1 Kings", "1Ki"),
    (12, "2 Raja-raja", "2Raj", "2 Kings", "2Ki"),
    (13, "1 Tawarikh", "1Taw", "1 Chronicles", "1Ch"),
    (14, "2 Tawarikh", "2Taw", "2 Chronicles", "2Ch"),
    (15, "Ezra", "Ezr", "Ezra", "Ezr"),
    (16, "Nehemia", "Neh", "Nehemiah", "Neh"),
    (17, "Ester", "Est", "Esther", "Est"),
    (18, "Ayub", "Ayb", "Job", "Job"),
    (19, "Mazmur", "Mzm", "Psalms", "Psa"),
    (20, "Amsal", "Ams", "Proverbs", "Pro"),
    (21, "Pengkhotbah", "Pkh", "Ecclesiastes", "Ecc"),
    (22, "Kidung Agung", "Kid", "Song of Solomon", "Sng"),
    (23, "Yesaya", "Yes", "Isaiah", "Isa"),
    (24, "Yeremia", "Yer", "Jeremiah", "Jer"),
    (25, "Ratapan", "Rat", "Lamentations", "Lam"),
    (26, "Yehezkiel", "Yeh", "Ezekiel", "Ezk"),
    (27, "Daniel", "Dan", "Daniel", "Dan"),
    (28, "Hosea", "Hos", "Hosea", "Hos"),
    (29, "Yoel", "Yl", "Joel", "Jol"),
    (30, "Amos", "Am", "Amos", "Amo"),
    (31, "Obaja", "Ob", "Obadiah", "Oba"),
    (32, "Yunus", "Yun", "Jonah", "Jon"),
    (33, "Mikha", "Mi", "Micah", "Mic"),
    (34, "Nahum", "Nah", "Nahum", "Nam"),
    (35, "Habakuk", "Hab", "Habakkuk", "Hab"),
    (36, "Zefanya", "Zef", "Zephaniah", "Zep"),
    (37, "Hagai", "Hag", "Haggai", "Hag"),
    (38, "Zakharia", "Za", "Zechariah", "Zec"),
    (39, "Maleakhi", "Mal", "Malachi", "Mal"),
    (40, "Matius", "Mat", "Matthew", "Mat"),
    (41, "Markus", "Mrk", "Mark", "Mrk"),
    (42, "Lukas", "Luk", "Luke", "Luk"),
    (43, "Yohanes", "Yoh", "John", "Joh"),
    (44, "Kisah Para Rasul", "Kis", "Acts", "Act"),
    (45, "Roma", "Rm", "Romans", "Rom"),
    (46, "1 Korintus", "1Kor", "1 Corinthians", "1Co"),
    (47, "2 Korintus", "2Kor", "2 Corinthians", "2Co"),
    (48, "Galatia", "Gal", "Galatians", "Gal"),
    (49, "Efesus", "Ef", "Ephesians", "Eph"),
    (50, "Filipi", "Flp", "Philippians", "Php"),
    (51, "Kolose", "Kol", "Colossians", "Col"),
    (52, "1 Tesalonika", "1Tes", "1 Thessalonians", "1Th"),
    (53, "2 Tesalonika", "2Tes", "2 Thessalonians", "2Th"),
    (54, "1 Timotius", "1Tim", "1 Timothy", "1Ti"),
    (55, "2 Timotius", "2Tim", "2 Timothy", "2Ti"),
    (56, "Titus", "Tit", "Titus", "Tit"),
    (57, "Filemon", "Flm", "Philemon", "Phm"),
    (58, "Ibrani", "Ibr", "Hebrews", "Heb"),
    (59, "Yakobus", "Yak", "James", "Jas"),
    (60, "1 Petrus", "1Ptr", "1 Peter", "1Pe"),
    (61, "2 Petrus", "2Ptr", "2 Peter", "2Pe"),
    (62, "1 Yohanes", "1Yoh", "1 John", "1Jn"),
    (63, "2 Yohanes", "2Yoh", "2 John", "2Jn"),
    (64, "3 Yohanes", "3Yoh", "3 John", "3Jn"),
    (65, "Yudas", "Yud", "Jude", "Jud"),
    (66, "Wahyu", "Why", "Revelation", "Rev"),
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BibleVersion {
    pub id: i64,
    pub code: String,
    pub name: String,
    pub lang: String,
    pub verse_count: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BibleBook {
    pub book_num: i64,
    pub name: String,
    pub abbr: String,
    pub chapter_count: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BibleVerse {
    pub book_num: i64,
    pub chapter: i64,
    pub verse: i64,
    pub text: String,
    pub secondary_text: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BibleSearchHit {
    pub book_num: i64,
    pub book_name: String,
    pub book_abbr: String,
    pub chapter: i64,
    pub verse: i64,
    pub text: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportBibleInput {
    pub format: String, // "xml" | "json" | "sqlite"
    pub code: String,
    pub name: String,
    pub lang: String,
    pub text_content: Option<String>,
    pub bytes_base64: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportBibleResult {
    pub version: BibleVersion,
    pub books_imported: i64,
    pub verses_imported: i64,
}

fn default_book_meta(book_num: i64, lang: &str) -> (String, String) {
    if let Some((_, id_name, id_abbr, en_name, en_abbr)) =
        CANONICAL_BOOKS.iter().find(|b| b.0 == book_num)
    {
        if lang == "id" {
            return ((*id_name).to_string(), (*id_abbr).to_string());
        }
        return ((*en_name).to_string(), (*en_abbr).to_string());
    }
    (format!("Kitab {book_num}"), format!("K{book_num}"))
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

pub fn list_bible_versions_conn(conn: &Connection) -> Result<Vec<BibleVersion>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT v.id, v.code, v.name, v.lang,
                    (SELECT COUNT(*) FROM bible_verses bv WHERE bv.version_id = v.id)
             FROM bible_versions v
             ORDER BY v.id ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(BibleVersion {
                id: r.get(0)?,
                code: r.get(1)?,
                name: r.get(2)?,
                lang: r.get(3)?,
                verse_count: r.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string());
    rows
}

pub fn list_bible_books_conn(conn: &Connection, version_id: i64) -> Result<Vec<BibleBook>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT b.book_num, b.name, b.abbr,
                    COALESCE((SELECT MAX(v.chapter) FROM bible_verses v
                              WHERE v.version_id = b.version_id AND v.book_num = b.book_num), 0)
             FROM bible_books b
             WHERE b.version_id = ?1
             ORDER BY b.book_num ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![version_id], |r| {
            Ok(BibleBook {
                book_num: r.get(0)?,
                name: r.get(1)?,
                abbr: r.get(2)?,
                chapter_count: r.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string());
    rows
}

pub fn get_bible_chapter_conn(
    conn: &Connection,
    version_id: i64,
    book_num: i64,
    chapter: i64,
    secondary_version_id: Option<i64>,
) -> Result<Vec<BibleVerse>, String> {
    if let Some(sec_id) = secondary_version_id.filter(|id| *id != version_id) {
        let mut stmt = conn
            .prepare(
                "SELECT v.book_num, v.chapter, v.verse, v.text, sv.text
                 FROM bible_verses v
                 LEFT JOIN bible_verses sv
                   ON sv.version_id = ?4
                  AND sv.book_num = v.book_num
                  AND sv.chapter = v.chapter
                  AND sv.verse = v.verse
                 WHERE v.version_id = ?1 AND v.book_num = ?2 AND v.chapter = ?3
                 ORDER BY v.verse ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![version_id, book_num, chapter, sec_id], |r| {
                Ok(BibleVerse {
                    book_num: r.get(0)?,
                    chapter: r.get(1)?,
                    verse: r.get(2)?,
                    text: r.get(3)?,
                    secondary_text: r.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string());
        rows
    } else {
        let mut stmt = conn
            .prepare(
                "SELECT v.book_num, v.chapter, v.verse, v.text, NULL
                 FROM bible_verses v
                 WHERE v.version_id = ?1 AND v.book_num = ?2 AND v.chapter = ?3
                 ORDER BY v.verse ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![version_id, book_num, chapter], |r| {
                Ok(BibleVerse {
                    book_num: r.get(0)?,
                    chapter: r.get(1)?,
                    verse: r.get(2)?,
                    text: r.get(3)?,
                    secondary_text: r.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string());
        rows
    }
}

pub fn search_bible_text_conn(
    conn: &Connection,
    version_id: i64,
    query: &str,
    limit: i64,
) -> Result<Vec<BibleSearchHit>, String> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let lim = limit.clamp(1, 100);

    let map_row = |r: &rusqlite::Row<'_>| -> rusqlite::Result<BibleSearchHit> {
        Ok(BibleSearchHit {
            book_num: r.get(0)?,
            book_name: r.get(1)?,
            book_abbr: r.get(2)?,
            chapter: r.get(3)?,
            verse: r.get(4)?,
            text: r.get(5)?,
        })
    };

    if let Some(fts_q) = build_fts_query(q) {
        let mut stmt = conn
            .prepare(
                "SELECT f.book_num, b.name, b.abbr, f.chapter, f.verse, f.text
                 FROM bible_verses_fts f
                 JOIN bible_books b ON b.version_id = f.version_id AND b.book_num = f.book_num
                 WHERE f.version_id = ?1 AND bible_verses_fts MATCH ?2
                 ORDER BY bm25(bible_verses_fts), f.book_num ASC, f.chapter ASC, f.verse ASC
                 LIMIT ?3",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![version_id, fts_q, lim], map_row)
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        if !rows.is_empty() {
            return Ok(rows);
        }
    }

    let mut stmt = conn
        .prepare(
            "SELECT v.book_num, b.name, b.abbr, v.chapter, v.verse, v.text
             FROM bible_verses v
             JOIN bible_books b ON b.version_id = v.version_id AND b.book_num = v.book_num
             WHERE v.version_id = ?1 AND v.text LIKE ('%' || ?2 || '%')
             ORDER BY v.book_num ASC, v.chapter ASC, v.verse ASC
             LIMIT ?3",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![version_id, q, lim], map_row)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string());
    rows
}

// ---------------------------------------------------------------------------
// Importers: XML (Beblia & Zefania), JSON, SQLite (base64 bytes)
// ---------------------------------------------------------------------------

fn unescape_xml(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut rest = raw;
    while let Some(amp) = rest.find('&') {
        out.push_str(&rest[..amp]);
        let after = &rest[amp + 1..];
        if let Some(semi) = after.find(';') {
            let ent = &after[..semi];
            let replaced = match ent {
                "amp" => Some('&'),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                _ if ent.starts_with("#x") || ent.starts_with("#X") => {
                    u32::from_str_radix(&ent[2..], 16).ok().and_then(char::from_u32)
                }
                _ if ent.starts_with('#') => ent[1..].parse::<u32>().ok().and_then(char::from_u32),
                _ => None,
            };
            if let Some(ch) = replaced {
                out.push(ch);
                rest = &after[semi + 1..];
                continue;
            }
        }
        out.push('&');
        rest = after;
    }
    out.push_str(rest);
    out
}

fn extract_attr(attrs: &str, name: &str) -> Option<String> {
    let lower = attrs.to_ascii_lowercase();
    let needle = name.to_ascii_lowercase();
    let mut pos = 0;
    while let Some(rel) = lower[pos..].find(&needle) {
        let idx = pos + rel;
        let prev_ok = idx == 0 || lower.as_bytes()[idx - 1].is_ascii_whitespace();
        let after_idx = idx + needle.len();
        if prev_ok && after_idx < lower.len() {
            let tail = attrs[after_idx..].trim_start();
            if let Some(val_part) = tail.strip_prefix('=') {
                let val_part = val_part.trim_start();
                let mut chars = val_part.chars();
                if let Some(quote @ ('"' | '\'')) = chars.next() {
                    let inner = chars.as_str();
                    if let Some(end) = inner.find(quote) {
                        return Some(unescape_xml(&inner[..end]));
                    }
                }
            }
        }
        pos = after_idx;
    }
    None
}

type ParsedBibleData = (Vec<(i64, i64, i64, String)>, HashMap<i64, (String, String)>);

fn parse_bible_xml(xml: &str) -> Result<ParsedBibleData, String> {
    let src = xml.strip_prefix('\u{feff}').unwrap_or(xml);
    let mut verses = Vec::new();
    let mut books: HashMap<i64, (String, String)> = HashMap::new();

    let mut cur_book: Option<i64> = None;
    let mut cur_ch: Option<i64> = None;
    let mut cur_v: Option<i64> = None;
    let mut cur_text = String::new();
    let mut pos = 0;

    while let Some(lt_rel) = src[pos..].find('<') {
        let lt = pos + lt_rel;
        if cur_v.is_some() {
            cur_text.push_str(&src[pos..lt]);
        }
        let gt_rel = src[lt..].find('>').ok_or("XML tidak lengkap (tag tidak tertutup).")?;
        let gt = lt + gt_rel;
        let tag_raw = src[lt + 1..gt].trim();
        pos = gt + 1;

        if tag_raw.is_empty() || tag_raw.starts_with('?') || tag_raw.starts_with('!') {
            continue;
        }
        let is_close = tag_raw.starts_with('/');
        let inner = tag_raw.strip_prefix('/').unwrap_or(tag_raw);
        let inner = inner.strip_suffix('/').unwrap_or(inner).trim();
        let (tag_name, attrs) = match inner.find(|c: char| c.is_ascii_whitespace()) {
            Some(sp) => (&inner[..sp], &inner[sp..]),
            None => (inner, ""),
        };
        let lower = tag_name.to_ascii_lowercase();

        if is_close {
            match lower.as_str() {
                "verse" | "vers" => {
                    if let (Some(b), Some(c), Some(v)) = (cur_book, cur_ch, cur_v.take()) {
                        let cleaned = unescape_xml(cur_text.trim());
                        if !cleaned.is_empty() {
                            verses.push((b, c, v, cleaned));
                        }
                    }
                    cur_text.clear();
                }
                "chapter" => cur_ch = None,
                "book" | "biblebook" => cur_book = None,
                _ => {}
            }
            continue;
        }

        match lower.as_str() {
            "book" | "biblebook" => {
                if let Some(num) = extract_attr(attrs, "number")
                    .or_else(|| extract_attr(attrs, "bnumber"))
                    .and_then(|s| s.parse::<i64>().ok())
                {
                    cur_book = Some(num);
                    if let Some(name) = extract_attr(attrs, "bname").or_else(|| extract_attr(attrs, "name")) {
                        let abbr = extract_attr(attrs, "bsname")
                            .or_else(|| extract_attr(attrs, "abbr"))
                            .unwrap_or_else(|| name.chars().take(4).collect());
                        books.entry(num).or_insert((name, abbr));
                    }
                }
            }
            "chapter" => {
                if let Some(num) = extract_attr(attrs, "number")
                    .or_else(|| extract_attr(attrs, "cnumber"))
                    .and_then(|s| s.parse::<i64>().ok())
                {
                    cur_ch = Some(num);
                }
            }
            "verse" | "vers" => {
                if let Some(num) = extract_attr(attrs, "number")
                    .or_else(|| extract_attr(attrs, "vnumber"))
                    .and_then(|s| s.parse::<i64>().ok())
                {
                    cur_v = Some(num);
                    cur_text.clear();
                }
            }
            _ => {}
        }
    }

    Ok((verses, books))
}

fn value_i64(obj: &serde_json::Map<String, Value>, keys: &[&str]) -> Option<i64> {
    for k in keys {
        if let Some(v) = obj.get(*k) {
            if let Some(n) = v.as_i64() {
                return Some(n);
            }
            if let Some(s) = v.as_str() {
                if let Ok(n) = s.trim().parse::<i64>() {
                    return Some(n);
                }
            }
        }
    }
    None
}

fn parse_bible_json(raw: &str) -> Result<ParsedBibleData, String> {
    let cleaned = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    let val: Value = serde_json::from_str(cleaned).map_err(|e| format!("JSON tidak valid: {e}"))?;
    let mut verses = Vec::new();
    let mut books: HashMap<i64, (String, String)> = HashMap::new();

    // Format 1: thiagobodruk/bible array of books with nested chapters -> verses.
    if let Some(arr) = val.as_array() {
        if arr.first().and_then(|el| el.get("chapters")).is_some() {
            for (bi, book_el) in arr.iter().enumerate() {
                let bnum = (bi + 1) as i64;
                if let Some(name) = book_el.get("name").and_then(Value::as_str) {
                    let abbr = book_el
                        .get("abbrev")
                        .and_then(Value::as_str)
                        .unwrap_or_else(|| &name[..name.len().min(3)]);
                    books.insert(bnum, (name.to_string(), abbr.to_string()));
                }
                if let Some(chapters) = book_el.get("chapters").and_then(Value::as_array) {
                    for (ci, ch_el) in chapters.iter().enumerate() {
                        let cnum = (ci + 1) as i64;
                        if let Some(vs) = ch_el.as_array() {
                            for (vi, v_el) in vs.iter().enumerate() {
                                if let Some(txt) = v_el.as_str() {
                                    let t = txt.trim();
                                    if !t.is_empty() {
                                        verses.push((bnum, cnum, (vi + 1) as i64, t.to_string()));
                                    }
                                }
                            }
                        }
                    }
                }
            }
            return Ok((verses, books));
        }
    }

    // Format 2: { "verses": [...] } or top-level array of verse objects.
    let verse_arr = val
        .get("verses")
        .and_then(Value::as_array)
        .or_else(|| val.as_array())
        .ok_or("Format JSON Alkitab tidak dikenali.")?;

    for item in verse_arr {
        let Some(obj) = item.as_object() else { continue };
        let Some(bnum) = value_i64(obj, &["bookNum", "book_num", "book_number", "book"]) else {
            continue;
        };
        let Some(cnum) = value_i64(obj, &["chapter", "chapterNum", "chapter_num"]) else {
            continue;
        };
        let Some(vnum) = value_i64(obj, &["verse", "verseNum", "verse_num"]) else {
            continue;
        };
        let text = obj
            .get("text")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        if !text.is_empty() {
            verses.push((bnum, cnum, vnum, text));
        }
    }

    Ok((verses, books))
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

fn parse_bible_sqlite_bytes(bytes: &[u8]) -> Result<ParsedBibleData, String> {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp_path = std::env::temp_dir().join(format!(
        "sermoncast_import_{}_{}.sqlite",
        std::process::id(),
        stamp
    ));
    fs::write(&tmp_path, bytes).map_err(|e| format!("Gagal menulis file sementara: {e}"))?;

    let result = (|| -> Result<ParsedBibleData, String> {
        let src = Connection::open_with_flags(&tmp_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(|e| format!("File bukan database SQLite yang valid: {e}"))?;

        let mut tbl_stmt = src
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
            .map_err(|e| e.to_string())?;
        let tables: Vec<String> = tbl_stmt
            .query_map([], |r| r.get(0))
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        drop(tbl_stmt);

        let verse_table = ["bible_verses", "verses", "t_kjv", "verse"]
            .into_iter()
            .find(|cand| tables.iter().any(|t| t.eq_ignore_ascii_case(cand)))
            .ok_or("Tabel ayat (bible_verses/verses/t_kjv/verse) tidak ditemukan di SQLite.")?;

        let mut col_stmt = src
            .prepare(&format!("PRAGMA table_info(\"{verse_table}\")"))
            .map_err(|e| e.to_string())?;
        let cols: Vec<String> = col_stmt
            .query_map([], |r| r.get::<_, String>(1))
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        drop(col_stmt);

        let pick_col = |cands: &[&str]| -> Option<String> {
            cands
                .iter()
                .find_map(|c| cols.iter().find(|actual| actual.eq_ignore_ascii_case(c)).cloned())
        };
        let b_col = pick_col(&["book_num", "book_number", "book", "b"])
            .ok_or("Kolom nomor kitab tidak ditemukan.")?;
        let c_col = pick_col(&["chapter", "c"]).ok_or("Kolom pasal tidak ditemukan.")?;
        let v_col = pick_col(&["verse", "v"]).ok_or("Kolom ayat tidak ditemukan.")?;
        let t_col = pick_col(&["text", "t"]).ok_or("Kolom teks ayat tidak ditemukan.")?;

        let mut stmt = src
            .prepare(&format!(
                "SELECT \"{b_col}\", \"{c_col}\", \"{v_col}\", \"{t_col}\" FROM \"{verse_table}\""
            ))
            .map_err(|e| e.to_string())?;
        let verses = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, i64>(2)?,
                    r.get::<_, String>(3)?,
                ))
            })
            .map_err(|e| e.to_string())?
            .filter_map(|res| res.ok())
            .filter(|(_, _, _, t)| !t.trim().is_empty())
            .map(|(b, c, v, t)| (b, c, v, t.trim().to_string()))
            .collect::<Vec<_>>();
        drop(stmt);

        let mut books = HashMap::new();
        if let Some(btbl) = ["bible_books", "books", "key_english"]
            .into_iter()
            .find(|cand| tables.iter().any(|t| t.eq_ignore_ascii_case(cand)))
        {
            if let Ok(mut bcol_stmt) = src.prepare(&format!("PRAGMA table_info(\"{btbl}\")")) {
                let bcols: Vec<String> = bcol_stmt
                    .query_map([], |r| r.get::<_, String>(1))
                    .ok()
                    .map(|it| it.filter_map(Result::ok).collect())
                    .unwrap_or_default();
                let bn = ["book_num", "book_number", "b", "id"]
                    .iter()
                    .find_map(|c| bcols.iter().find(|a| a.eq_ignore_ascii_case(c)).cloned());
                let name = ["name", "n"]
                    .iter()
                    .find_map(|c| bcols.iter().find(|a| a.eq_ignore_ascii_case(c)).cloned());
                let abbr = ["abbr", "abbreviation"]
                    .iter()
                    .find_map(|c| bcols.iter().find(|a| a.eq_ignore_ascii_case(c)).cloned());
                if let (Some(bn), Some(name)) = (bn, name) {
                    let sql = if let Some(ab) = abbr {
                        format!("SELECT \"{bn}\", \"{name}\", \"{ab}\" FROM \"{btbl}\"")
                    } else {
                        format!("SELECT \"{bn}\", \"{name}\", '' FROM \"{btbl}\"")
                    };
                    if let Ok(mut bs) = src.prepare(&sql) {
                        if let Ok(it) = bs.query_map([], |r| {
                            Ok((
                                r.get::<_, i64>(0)?,
                                r.get::<_, String>(1)?,
                                r.get::<_, String>(2)?,
                            ))
                        }) {
                            for (num, n, a) in it.filter_map(Result::ok) {
                                let ab = if a.trim().is_empty() {
                                    n.chars().take(4).collect()
                                } else {
                                    a
                                };
                                books.insert(num, (n, ab));
                            }
                        }
                    }
                }
            }
        }
        Ok((verses, books))
    })();

    let _ = fs::remove_file(&tmp_path);
    result
}

pub fn import_bible_conn(
    conn: &mut Connection,
    input: ImportBibleInput,
) -> Result<ImportBibleResult, String> {
    let code = input.code.trim().to_uppercase();
    let name = input.name.trim().to_string();
    let lang = input.lang.trim().to_lowercase();

    if code.is_empty() {
        return Err("Kode versi Alkitab wajib diisi.".into());
    }
    if name.is_empty() {
        return Err("Nama terjemahan wajib diisi.".into());
    }
    if lang.is_empty() {
        return Err("Bahasa terjemahan wajib diisi.".into());
    }

    let (verses, book_meta) = match input.format.to_ascii_lowercase().as_str() {
        "xml" => {
            let text = input
                .text_content
                .ok_or("Konten XML tidak ditemukan.")?;
            parse_bible_xml(&text)?
        }
        "json" => {
            let text = input
                .text_content
                .ok_or("Konten JSON tidak ditemukan.")?;
            parse_bible_json(&text)?
        }
        "sqlite" => {
            let b64 = input
                .bytes_base64
                .ok_or("Data file SQLite tidak ditemukan.")?;
            let bytes = decode_base64(&b64)?;
            parse_bible_sqlite_bytes(&bytes)?
        }
        other => return Err(format!("Format import tidak didukung: {other}")),
    };

    if verses.is_empty() {
        return Err("Tidak ada ayat valid yang ditemukan di dalam file.".into());
    }

    let book_nums: BTreeSet<i64> = verses.iter().map(|v| v.0).collect();

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute(
        "INSERT INTO bible_versions (code, name, lang) VALUES (?1, ?2, ?3)",
        params![code, name, lang],
    )
    .map_err(|e| {
        if e.to_string().contains("UNIQUE") {
            "Kode versi Alkitab tersebut sudah ada.".to_string()
        } else {
            e.to_string()
        }
    })?;
    let version_id = tx.last_insert_rowid();

    for bnum in &book_nums {
        let (bname, babbr) = book_meta
            .get(bnum)
            .cloned()
            .unwrap_or_else(|| default_book_meta(*bnum, &lang));
        tx.execute(
            "INSERT INTO bible_books (version_id, book_num, name, abbr) VALUES (?1, ?2, ?3, ?4)",
            params![version_id, bnum, bname, babbr],
        )
        .map_err(|e| e.to_string())?;
    }

    let mut verses_inserted: i64 = 0;
    {
        let mut v_stmt = tx
            .prepare(
                "INSERT OR REPLACE INTO bible_verses (version_id, book_num, chapter, verse, text)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
            )
            .map_err(|e| e.to_string())?;
        let mut fts_stmt = tx
            .prepare(
                "INSERT INTO bible_verses_fts (version_id, book_num, chapter, verse, text)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
            )
            .map_err(|e| e.to_string())?;
        for (bnum, cnum, vnum, text) in &verses {
            v_stmt
                .execute(params![version_id, bnum, cnum, vnum, text])
                .map_err(|e| e.to_string())?;
            fts_stmt
                .execute(params![version_id, bnum, cnum, vnum, text])
                .map_err(|e| e.to_string())?;
            verses_inserted += 1;
        }
    }

    tx.commit().map_err(|e| e.to_string())?;

    Ok(ImportBibleResult {
        version: BibleVersion {
            id: version_id,
            code,
            name,
            lang,
            verse_count: verses_inserted,
        },
        books_imported: book_nums.len() as i64,
        verses_imported: verses_inserted,
    })
}

pub fn delete_bible_version_conn(conn: &mut Connection, version_id: i64) -> Result<(), String> {
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM bible_versions", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if count <= 1 {
        return Err("Minimal satu versi Alkitab harus tetap ada.".into());
    }

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute(
        "DELETE FROM bible_verses_fts WHERE version_id = ?1",
        params![version_id],
    )
    .map_err(|e| e.to_string())?;
    let changed = tx
        .execute("DELETE FROM bible_versions WHERE id = ?1", params![version_id])
        .map_err(|e| e.to_string())?;
    if changed == 0 {
        return Err("Versi Alkitab tidak ditemukan.".into());
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Tauri Commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn list_bible_versions(db: State<AppDb>) -> Result<Vec<BibleVersion>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    list_bible_versions_conn(&conn)
}

#[tauri::command]
pub fn list_bible_books(db: State<AppDb>, version_id: i64) -> Result<Vec<BibleBook>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    list_bible_books_conn(&conn, version_id)
}

#[tauri::command]
pub fn get_bible_chapter(
    db: State<AppDb>,
    version_id: i64,
    book_num: i64,
    chapter: i64,
    secondary_version_id: Option<i64>,
) -> Result<Vec<BibleVerse>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    get_bible_chapter_conn(&conn, version_id, book_num, chapter, secondary_version_id)
}

#[tauri::command]
pub fn search_bible_text(
    db: State<AppDb>,
    version_id: i64,
    query: String,
    limit: Option<i64>,
) -> Result<Vec<BibleSearchHit>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    search_bible_text_conn(&conn, version_id, &query, limit.unwrap_or(30))
}

#[tauri::command]
pub fn import_bible_file(
    db: State<AppDb>,
    input: ImportBibleInput,
) -> Result<ImportBibleResult, String> {
    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    import_bible_conn(&mut conn, input)
}

#[tauri::command]
pub fn delete_bible_version(db: State<AppDb>, version_id: i64) -> Result<(), String> {
    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    delete_bible_version_conn(&mut conn, version_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    fn encode_base64(bytes: &[u8]) -> String {
        const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let mut out = String::new();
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

    #[test]
    fn seed_bible_read_and_search() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../data/sermoncast.db");
        let conn = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .expect("open seed sermoncast.db read-only");

        let versions = list_bible_versions_conn(&conn).unwrap();
        assert!(!versions.is_empty());
        let tb = &versions[0];
        assert_eq!(tb.code, "TB");
        assert_eq!(tb.verse_count, 31102);

        let books = list_bible_books_conn(&conn, tb.id).unwrap();
        assert_eq!(books.len(), 66);
        assert_eq!(books[0].name, "Kejadian");
        assert_eq!(books[0].chapter_count, 50);
        assert_eq!(books[18].chapter_count, 150);
        assert_eq!(books[65].chapter_count, 22);

        let gen1 = get_bible_chapter_conn(&conn, tb.id, 1, 1, None).unwrap();
        assert_eq!(gen1.len(), 31);

        let joh3 = get_bible_chapter_conn(&conn, tb.id, 43, 3, None).unwrap();
        let v16 = joh3.iter().find(|v| v.verse == 16).unwrap();
        assert!(v16.text.contains("Karena begitu besar kasih Allah"));

        let hits = search_bible_text_conn(&conn, tb.id, "begitu besar kasih", 10).unwrap();
        assert!(hits
            .iter()
            .any(|h| h.book_num == 43 && h.chapter == 3 && h.verse == 16));
    }

    #[test]
    fn import_bible_formats_and_bilingual_in_memory() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             CREATE TABLE bible_versions (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 code TEXT NOT NULL UNIQUE,
                 name TEXT NOT NULL,
                 lang TEXT NOT NULL
             );
             CREATE TABLE bible_books (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 version_id INTEGER NOT NULL REFERENCES bible_versions(id) ON DELETE CASCADE,
                 book_num INTEGER NOT NULL,
                 name TEXT NOT NULL,
                 abbr TEXT NOT NULL,
                 UNIQUE(version_id, book_num)
             );
             CREATE TABLE bible_verses (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 version_id INTEGER NOT NULL REFERENCES bible_versions(id) ON DELETE CASCADE,
                 book_num INTEGER NOT NULL,
                 chapter INTEGER NOT NULL,
                 verse INTEGER NOT NULL,
                 text TEXT NOT NULL,
                 UNIQUE(version_id, book_num, chapter, verse)
             );
             CREATE VIRTUAL TABLE bible_verses_fts USING fts5(
                 version_id UNINDEXED,
                 book_num UNINDEXED,
                 chapter UNINDEXED,
                 verse UNINDEXED,
                 text
             );",
        )
        .unwrap();

        let xml_res = import_bible_conn(
            &mut conn,
            ImportBibleInput {
                format: "xml".into(),
                code: "TEST_XML".into(),
                name: "Test XML".into(),
                lang: "id".into(),
                text_content: Some(
                    "\u{feff}<bible><testament name=\"New\"><book number=\"43\"><chapter number=\"3\"><verse number=\"16\">Kasih Allah &amp; hidup kekal.</verse></chapter></book></testament></bible>".into(),
                ),
                bytes_base64: None,
            },
        )
        .unwrap();
        assert_eq!(xml_res.verses_imported, 1);

        let json_res = import_bible_conn(
            &mut conn,
            ImportBibleInput {
                format: "json".into(),
                code: "TEST_JSON".into(),
                name: "Test JSON".into(),
                lang: "en".into(),
                text_content: Some(
                    r#"{"verses":[{"book":43,"chapter":3,"verse":16,"text":"For God so loved the world."}]}"#.into(),
                ),
                bytes_base64: None,
            },
        )
        .unwrap();
        assert_eq!(json_res.verses_imported, 1);

        // Create a tiny temp SQLite file for SQLite import test.
        let tmp_src = std::env::temp_dir().join(format!("sermoncast_test_src_{}.sqlite", std::process::id()));
        {
            let sc = Connection::open(&tmp_src).unwrap();
            sc.execute_batch(
                "CREATE TABLE verses (book INTEGER, chapter INTEGER, verse INTEGER, text TEXT);
                 INSERT INTO verses VALUES (1, 1, 1, 'In the beginning.');",
            )
            .unwrap();
        }
        let sql_bytes = fs::read(&tmp_src).unwrap();
        let _ = fs::remove_file(&tmp_src);

        let sql_res = import_bible_conn(
            &mut conn,
            ImportBibleInput {
                format: "sqlite".into(),
                code: "TEST_SQL".into(),
                name: "Test SQL".into(),
                lang: "en".into(),
                text_content: None,
                bytes_base64: Some(encode_base64(&sql_bytes)),
            },
        )
        .unwrap();
        assert_eq!(sql_res.verses_imported, 1);

        // Verify bilingual secondary_text join.
        let ch = get_bible_chapter_conn(&conn, xml_res.version.id, 43, 3, Some(json_res.version.id))
            .unwrap();
        assert_eq!(ch[0].text, "Kasih Allah & hidup kekal.");
        assert_eq!(
            ch[0].secondary_text.as_deref(),
            Some("For God so loved the world.")
        );

        // Verify FTS search works on imported version.
        let hits = search_bible_text_conn(&conn, json_res.version.id, "loved", 5).unwrap();
        assert_eq!(hits.len(), 1);

        // Delete two versions ok, refuse deleting last one.
        delete_bible_version_conn(&mut conn, json_res.version.id).unwrap();
        delete_bible_version_conn(&mut conn, sql_res.version.id).unwrap();
        assert!(delete_bible_version_conn(&mut conn, xml_res.version.id).is_err());
    }
}
