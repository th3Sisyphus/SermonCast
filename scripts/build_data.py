"""Build SermonCast offline seed data (KR hymns from .ppt + Indonesian TB Bible XML)."""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
import struct
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HYMN_DIR = ROOT / "hymn_id"
BIBLE_XML = ROOT / "data" / "sources" / "IndonesianBible.xml"
OUT_JSON = ROOT / "data" / "hymns_kr_id.json"
OUT_DB = ROOT / "data" / "sermoncast.db"

# Canonical 66 Protestant Indonesian LAI books: (book_num, name, abbr)
INDONESIAN_BOOKS: list[tuple[int, str, str]] = [
    (1, "Kejadian", "Kej"),
    (2, "Keluaran", "Kel"),
    (3, "Imamat", "Im"),
    (4, "Bilangan", "Bil"),
    (5, "Ulangan", "Ul"),
    (6, "Yosua", "Yos"),
    (7, "Hakim-hakim", "Hak"),
    (8, "Rut", "Rut"),
    (9, "1 Samuel", "1Sam"),
    (10, "2 Samuel", "2Sam"),
    (11, "1 Raja-raja", "1Raj"),
    (12, "2 Raja-raja", "2Raj"),
    (13, "1 Tawarikh", "1Taw"),
    (14, "2 Tawarikh", "2Taw"),
    (15, "Ezra", "Ezr"),
    (16, "Nehemia", "Neh"),
    (17, "Ester", "Est"),
    (18, "Ayub", "Ayb"),
    (19, "Mazmur", "Mzm"),
    (20, "Amsal", "Ams"),
    (21, "Pengkhotbah", "Pkh"),
    (22, "Kidung Agung", "Kid"),
    (23, "Yesaya", "Yes"),
    (24, "Yeremia", "Yer"),
    (25, "Ratapan", "Rat"),
    (26, "Yehezkiel", "Yeh"),
    (27, "Daniel", "Dan"),
    (28, "Hosea", "Hos"),
    (29, "Yoel", "Yl"),
    (30, "Amos", "Am"),
    (31, "Obaja", "Ob"),
    (32, "Yunus", "Yun"),
    (33, "Mikha", "Mi"),
    (34, "Nahum", "Nah"),
    (35, "Habakuk", "Hab"),
    (36, "Zefanya", "Zef"),
    (37, "Hagai", "Hag"),
    (38, "Zakharia", "Za"),
    (39, "Maleakhi", "Mal"),
    (40, "Matius", "Mat"),
    (41, "Markus", "Mrk"),
    (42, "Lukas", "Luk"),
    (43, "Yohanes", "Yoh"),
    (44, "Kisah Para Rasul", "Kis"),
    (45, "Roma", "Rm"),
    (46, "1 Korintus", "1Kor"),
    (47, "2 Korintus", "2Kor"),
    (48, "Galatia", "Gal"),
    (49, "Efesus", "Ef"),
    (50, "Filipi", "Flp"),
    (51, "Kolose", "Kol"),
    (52, "1 Tesalonika", "1Tes"),
    (53, "2 Tesalonika", "2Tes"),
    (54, "1 Timotius", "1Tim"),
    (55, "2 Timotius", "2Tim"),
    (56, "Titus", "Tit"),
    (57, "Filemon", "Flm"),
    (58, "Ibrani", "Ibr"),
    (59, "Yakobus", "Yak"),
    (60, "1 Petrus", "1Ptr"),
    (61, "2 Petrus", "2Ptr"),
    (62, "1 Yohanes", "1Yoh"),
    (63, "2 Yohanes", "2Yoh"),
    (64, "3 Yohanes", "3Yoh"),
    (65, "Yudas", "Yud"),
    (66, "Wahyu", "Why"),
]

SCHEMA_SQL = """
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
CREATE INDEX idx_hymn_sections_hymn ON hymn_sections(hymn_id, order_index);

CREATE VIRTUAL TABLE hymns_fts USING fts5(
    hymn_id UNINDEXED,
    number,
    title,
    body
);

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
CREATE INDEX idx_bible_verses_lookup ON bible_verses(version_id, book_num, chapter, verse);

CREATE VIRTUAL TABLE bible_verses_fts USING fts5(
    version_id UNINDEXED,
    book_num UNINDEXED,
    chapter UNINDEXED,
    verse UNINDEXED,
    text
);

CREATE TABLE sermon_outlines (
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
);

CREATE TABLE app_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL
);
"""


# ---------------------------------------------------------------------------
# Pure-Python OLE2 + PowerPoint 97-2003 (.ppt) reader
# ---------------------------------------------------------------------------


def _read_ole_stream(data: bytes, target_name: str) -> bytes | None:
    if data[:8] != b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
        raise ValueError("Not a valid OLE2 compound document")

    sec_size = 1 << struct.unpack_from("<H", data, 30)[0]
    mini_size = 1 << struct.unpack_from("<H", data, 32)[0]
    first_dir = struct.unpack_from("<I", data, 48)[0]
    mini_cutoff = struct.unpack_from("<I", data, 56)[0]
    first_minifat = struct.unpack_from("<I", data, 60)[0]
    first_difat = struct.unpack_from("<I", data, 68)[0]

    difat = list(struct.unpack_from("<109I", data, 76))
    nxt = first_difat
    while nxt < 0xFFFFFFFC:
        off = (nxt + 1) * sec_size
        vals = struct.unpack_from(f"<{sec_size // 4}I", data, off)
        difat.extend(vals[:-1])
        nxt = vals[-1]

    fat: list[int] = []
    for sec in difat:
        if sec >= 0xFFFFFFFC:
            break
        off = (sec + 1) * sec_size
        fat.extend(struct.unpack_from(f"<{sec_size // 4}I", data, off))

    def read_chain(start: int, size: int | None = None) -> bytes:
        out = bytearray()
        sec = start
        while sec < 0xFFFFFFFC:
            off = (sec + 1) * sec_size
            out.extend(data[off : off + sec_size])
            sec = fat[sec]
        return bytes(out[:size] if size is not None else out)

    dir_bytes = read_chain(first_dir)
    root_start, root_size = struct.unpack_from("<II", dir_bytes, 116)

    for i in range(0, len(dir_bytes), 128):
        entry = dir_bytes[i : i + 128]
        nlen = struct.unpack_from("<H", entry, 64)[0]
        if nlen < 2:
            continue
        name = entry[: nlen - 2].decode("utf-16le", "ignore")
        if name != target_name:
            continue
        start, size = struct.unpack_from("<II", entry, 116)
        if size < mini_cutoff and i > 0:
            mini_stream = read_chain(root_start, root_size)
            mf_bytes = read_chain(first_minifat)
            mini_fat = struct.unpack_from(f"<{len(mf_bytes) // 4}I", mf_bytes, 0)
            out = bytearray()
            sec = start
            while sec < 0xFFFFFFFC:
                out.extend(mini_stream[sec * mini_size : (sec + 1) * mini_size])
                sec = mini_fat[sec]
            return bytes(out[:size])
        return read_chain(start, size)
    return None


def _collect_text_atoms(buf: bytes, start: int, end: int) -> list[str]:
    texts: list[str] = []
    pos = start
    while pos + 8 <= end:
        vi, rt, rl = struct.unpack_from("<HHI", buf, pos)
        pos += 8
        if pos + rl > end:
            break
        if (vi & 0x0F) == 0x0F:
            texts.extend(_collect_text_atoms(buf, pos, pos + rl))
        elif rt == 0x0FA0:  # TextCharsAtom (UTF-16LE)
            texts.append(buf[pos : pos + rl].decode("utf-16le", "replace"))
        elif rt == 0x0FA8:  # TextBytesAtom (CP1252)
            texts.append(buf[pos : pos + rl].decode("cp1252", "replace"))
        pos += rl
    return texts


def parse_ppt_slides(ppt_path: Path) -> list[list[str]]:
    raw = ppt_path.read_bytes()
    cu = _read_ole_stream(raw, "Current User")
    doc = _read_ole_stream(raw, "PowerPoint Document")
    if cu is None or doc is None:
        raise ValueError(f"Missing required PPT streams in {ppt_path.name}")

    # Apply UserEditAtom chain oldest-to-newest so deleted/replaced slides are excluded.
    edit_off = struct.unpack_from("<I", cu, 16)[0]
    chain: list[int] = []
    doc_pid: int | None = None
    while edit_off and edit_off + 8 <= len(doc):
        _, rt, _ = struct.unpack_from("<HHI", doc, edit_off)
        if rt != 0x0FF5:
            raise ValueError(f"Expected UserEditAtom (0x0FF5) in {ppt_path.name}, got {hex(rt)}")
        last_edit, pdir_off, dpid = struct.unpack_from("<III", doc, edit_off + 16)
        if doc_pid is None:
            doc_pid = dpid
        chain.append(pdir_off)
        edit_off = last_edit

    persist: dict[int, int] = {}
    for pdir_off in reversed(chain):
        _, rt, rl = struct.unpack_from("<HHI", doc, pdir_off)
        if rt != 0x1772:
            raise ValueError(f"Expected PersistDirectoryAtom (0x1772), got {hex(rt)}")
        pos = pdir_off + 8
        end = pos + rl
        while pos + 4 <= end:
            info = struct.unpack_from("<I", doc, pos)[0]
            pos += 4
            pid = info & 0xFFFFF
            cnt = (info >> 20) & 0xFFF
            for k in range(cnt):
                persist[pid + k] = struct.unpack_from("<I", doc, pos)[0]
                pos += 4

    if doc_pid is None or doc_pid not in persist:
        raise ValueError(f"Missing document persist entry in {ppt_path.name}")

    doff = persist[doc_pid]
    _, _, rl = struct.unpack_from("<HHI", doc, doff)
    pos = doff + 8
    end = pos + rl
    slides: list[list[str]] = []

    while pos + 8 <= end:
        vi, rt, rlen = struct.unpack_from("<HHI", doc, pos)
        pos += 8
        if rt == 0x0FF0 and (vi >> 4) == 0:  # SlideListWithText (slides)
            sp = pos
            send = pos + rlen
            cur_pid: int | None = None
            cur_texts: list[str] = []

            def flush() -> None:
                if cur_pid is None:
                    return
                so = persist.get(cur_pid)
                stexts: list[str] = []
                if so is not None:
                    _, _, srl = struct.unpack_from("<HHI", doc, so)
                    stexts = _collect_text_atoms(doc, so + 8, so + 8 + srl)
                seen = set(cur_texts)
                slides.append(cur_texts + [t for t in stexts if t not in seen])

            while sp + 8 <= send:
                _, srt, srl = struct.unpack_from("<HHI", doc, sp)
                sp += 8
                if srt == 0x03F3:  # SlidePersistAtom
                    flush()
                    cur_pid = struct.unpack_from("<I", doc, sp)[0]
                    cur_texts = []
                elif srt == 0x0FA0:
                    cur_texts.append(doc[sp : sp + srl].decode("utf-16le", "replace"))
                elif srt == 0x0FA8:
                    cur_texts.append(doc[sp : sp + srl].decode("cp1252", "replace"))
                sp += srl
            flush()
        pos += rlen
    return slides


# ---------------------------------------------------------------------------
# Hymn grouping, normalization, and section splitting
# ---------------------------------------------------------------------------

PAREN_KR_RE = re.compile(r"\((?:[^()]*?\bKR\s*\.?\s*(\d{1,3})\s*|\s*(\d{1,3})\s*)\)", re.I)
TRAIL_KR_LINE_RE = re.compile(r"^\s*KR\s*\.?\s*(\d{1,3})\s*$", re.I)
INLINE_TITLE_KR_RE = re.compile(r"\s*\(\s*(?:KR\s*\.?\s*)*\d{1,3}\s*\)\s*", re.I)
PAREN_INNER_KR_RE = re.compile(r"\s*\bKR\s*\.?\s*\d{1,3}\s*", re.I)
CHORUS_START_RE = re.compile(r"^(?:reff|ref|koor)\s*[:.]\s*", re.I)
BACK_TO_REFF_RE = re.compile(r"^(?:back\s+to\s+reff?\.?|\(\s*reff?\.?\s*\))$", re.I)


def _norm_block(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\x0b", "\n")
    lines = [ln.rstrip() for ln in text.split("\n")]
    out = "\n".join(lines).strip()
    return re.sub(r"\n{3,}", "\n\n", out)


def _clean_title(header_text: str) -> str:
    lines = [ln.strip() for ln in header_text.splitlines() if ln.strip()]
    lines = [ln for ln in lines if not TRAIL_KR_LINE_RE.match(ln)]
    joined = " ".join(lines).strip()
    if joined.startswith("(") and joined.endswith(")") and PAREN_INNER_KR_RE.search(joined):
        joined = joined[1:-1].strip()
    joined = INLINE_TITLE_KR_RE.sub(" ", joined)
    joined = PAREN_INNER_KR_RE.sub(" ", joined)
    return re.sub(r"\s{2,}", " ", joined).strip(" -–—")


def _detect_kr_in_block(block: str) -> tuple[int, str, str] | None:
    """Return (kr_num, title, remaining_body) if a block contains a KR header, else None."""
    lines = block.splitlines()
    # Check first few non-empty lines to avoid matching "(KR ...)" buried in lyrics.
    non_empty = [(i, ln.strip()) for i, ln in enumerate(lines) if ln.strip()]
    if not non_empty:
        return None

    for idx, (line_i, line) in enumerate(non_empty[:3]):
        m_trail = TRAIL_KR_LINE_RE.match(line)
        if m_trail:
            num = int(m_trail.group(1))
            header_lines = [ln.strip() for ln in lines[: line_i + 1] if ln.strip()]
            rest = "\n".join(lines[line_i + 1 :]).strip()
            return num, _clean_title("\n".join(header_lines)), rest

        m_paren = PAREN_KR_RE.search(line)
        if m_paren and idx in (0, 1):
            # Only treat line 2 parenthesized tag as a header if it's a standalone "(KR N)" / "(N)" line.
            if idx == 1 and m_paren.group(0).strip() != line:
                continue
            num = int(m_paren.group(1) or m_paren.group(2))
            header_lines = [ln.strip() for ln in lines[: line_i + 1] if ln.strip()]
            rest = "\n".join(lines[line_i + 1 :]).strip()
            return num, _clean_title("\n".join(header_lines)), rest
    return None


def _split_sections(body: str) -> list[tuple[str, str]]:
    """Split a slide body into [(section_type, text), ...] separating Reff:/Koor: choruses."""
    chunks: list[tuple[str, str]] = []
    # Split on blank lines first; then detect chorus markers inside each chunk.
    stanzas = [s.strip() for s in re.split(r"\n\s*\n", body) if s.strip()]
    for stanza in stanzas:
        cur_type = "verse"
        cur_lines: list[str] = []
        for raw_ln in stanza.splitlines():
            ln = raw_ln.strip()
            if not ln:
                continue
            m_ch = CHORUS_START_RE.match(ln)
            if m_ch:
                if cur_lines:
                    chunks.append((cur_type, "\n".join(cur_lines)))
                    cur_lines = []
                cur_type = "chorus"
                after = ln[m_ch.end() :].strip()
                if after:
                    cur_lines.append(after)
                continue
            if cur_type == "chorus" and cur_lines and BACK_TO_REFF_RE.match(ln):
                chunks.append((cur_type, "\n".join(cur_lines)))
                cur_lines = []
                cur_type = "verse"
                continue
            cur_lines.append(ln)
        if cur_lines:
            chunks.append((cur_type, "\n".join(cur_lines)))
    return chunks


def _extract_slide_header(blocks: list[str]) -> tuple[int, str, list[str]] | None:
    """Scan all blocks on a slide for a KR header; return (num, title, lyric_blocks)."""
    for i, blk in enumerate(blocks):
        hit = _detect_kr_in_block(blk)
        if hit is not None:
            num, title, rem = hit
            lyrics = [b for j, b in enumerate(blocks) if j != i and b.strip()]
            if rem:
                lyrics.insert(0, rem)
            return num, title, lyrics
    return None


def extract_all_hymns(hymn_dir: Path) -> tuple[list[dict], list[str]]:
    by_num: dict[int, dict] = {}
    notes: list[str] = []

    for ppt_path in sorted(hymn_dir.glob("*.ppt")):
        raw_slides = parse_ppt_slides(ppt_path)
        norm_slides = [[_norm_block(t) for t in sl if _norm_block(t)] for sl in raw_slides]
        norm_slides = [sl for sl in norm_slides if sl]

        headers: list[tuple[int, str, list[str]] | None] = [
            _extract_slide_header(sl) for sl in norm_slides
        ]

        # Track last/next tagged numbers per slide to catch untagged single-line titles (e.g. KR 106).
        last_num: list[int | None] = [None] * len(norm_slides)
        cur = None
        for i, h in enumerate(headers):
            if h is not None:
                cur = h[0]
            last_num[i] = cur

        next_num: list[int | None] = [None] * len(norm_slides)
        nxt = None
        for i in range(len(norm_slides) - 1, -1, -1):
            if headers[i] is not None:
                nxt = headers[i][0]
            next_num[i] = nxt

        active_num: int | None = None
        for i, sl in enumerate(norm_slides):
            h = headers[i]
            if h is None:
                # Detect untagged title slide between prev and next tagged numbers (gap of 2).
                prev_n = last_num[i - 1] if i > 0 else None
                nxt_n = next_num[i + 1] if i + 1 < len(norm_slides) else None
                is_title_like = (
                    len(sl) >= 2
                    and "\n" not in sl[0]
                    and len(sl[0]) <= 60
                )
                if is_title_like and prev_n is not None and nxt_n is not None and abs(nxt_n - prev_n) == 2:
                    inferred = (prev_n + nxt_n) // 2
                    if inferred not in by_num:
                        h = (inferred, sl[0].strip(), sl[1:])
                        notes.append(
                            f"Inferred KR {inferred} ('{sl[0].strip()}') from {ppt_path.name} slide {i + 1}"
                        )

            if h is not None:
                num, title, lyric_blocks = h
                if num == active_num and num in by_num:
                    # Repeated header on slide 2+ of the same hymn (KR 317, 323, 331, 332).
                    notes.append(f"Merged repeated header KR {num} in {ppt_path.name} slide {i + 1}")
                    for blk in lyric_blocks:
                        by_num[num]["_raw_bodies"].append(blk)
                else:
                    if num in by_num:
                        raise ValueError(
                            f"Unexpected duplicate KR {num} in {ppt_path.name} slide {i + 1} "
                            f"(already from {by_num[num]['source_file']})"
                        )
                    by_num[num] = {
                        "book_code": "KR",
                        "number": num,
                        "lang": "id",
                        "title": title,
                        "source_file": ppt_path.name,
                        "_raw_bodies": list(lyric_blocks),
                    }
                    active_num = num
            else:
                if active_num is None:
                    notes.append(f"Skipped orphan leading slide in {ppt_path.name} slide {i + 1}")
                    continue
                for blk in sl:
                    by_num[active_num]["_raw_bodies"].append(blk)

    hymns: list[dict] = []
    for num in sorted(by_num):
        rec = by_num[num]
        raw_bodies = rec.pop("_raw_bodies")
        sections: list[dict] = []
        verse_no = 0
        chorus_no = 0
        order_idx = 0
        for body in raw_bodies:
            for stype, text in _split_sections(body):
                text = text.strip()
                if not text:
                    continue
                order_idx += 1
                if stype == "chorus":
                    chorus_no += 1
                    label = "Reff" if chorus_no == 1 else f"Reff {chorus_no}"
                else:
                    verse_no += 1
                    label = str(verse_no)
                sections.append(
                    {
                        "section_type": stype,
                        "label": label,
                        "order_index": order_idx,
                        "body": text,
                    }
                )
        rec["sections"] = sections
        hymns.append(rec)

    return hymns, notes


# ---------------------------------------------------------------------------
# Bible XML importer (reusable for future translations)
# ---------------------------------------------------------------------------


def import_bible_xml(
    conn: sqlite3.Connection,
    xml_path: Path,
    code: str = "TB",
    name: str = "Alkitab Terjemahan Baru",
    lang: str = "id",
    books_meta: list[tuple[int, str, str]] = INDONESIAN_BOOKS,
) -> tuple[int, int]:
    cur = conn.execute(
        "INSERT INTO bible_versions (code, name, lang) VALUES (?, ?, ?)",
        (code, name, lang),
    )
    version_id = cur.lastrowid
    meta_by_num = {b[0]: b for b in books_meta}

    root = ET.parse(xml_path).getroot()
    book_rows: list[tuple[int, int, str, str]] = []
    verse_rows: list[tuple[int, int, int, int, str]] = []
    fts_rows: list[tuple[int, int, int, int, str]] = []

    for book_el in root.findall(".//book"):
        bnum = int(book_el.attrib["number"])
        if bnum not in meta_by_num:
            raise ValueError(f"Unknown book number {bnum} in {xml_path.name}")
        _, bname, babbr = meta_by_num[bnum]
        book_rows.append((version_id, bnum, bname, babbr))
        for ch_el in book_el.findall("./chapter"):
            cnum = int(ch_el.attrib["number"])
            for v_el in ch_el.findall("./verse"):
                vnum = int(v_el.attrib["number"])
                vtext = (v_el.text or "").strip()
                if not vtext:
                    continue
                verse_rows.append((version_id, bnum, cnum, vnum, vtext))
                fts_rows.append((version_id, bnum, cnum, vnum, vtext))

    conn.executemany(
        "INSERT INTO bible_books (version_id, book_num, name, abbr) VALUES (?, ?, ?, ?)",
        book_rows,
    )
    conn.executemany(
        "INSERT INTO bible_verses (version_id, book_num, chapter, verse, text) VALUES (?, ?, ?, ?, ?)",
        verse_rows,
    )
    conn.executemany(
        "INSERT INTO bible_verses_fts (version_id, book_num, chapter, verse, text) VALUES (?, ?, ?, ?, ?)",
        fts_rows,
    )
    return len(book_rows), len(verse_rows)


# ---------------------------------------------------------------------------
# Build + Self-check
# ---------------------------------------------------------------------------


def build(hymn_dir: Path, bible_xml: Path, out_json: Path, out_db: Path) -> None:
    if not hymn_dir.is_dir():
        raise FileNotFoundError(f"Hymn directory not found: {hymn_dir}")
    if not bible_xml.is_file():
        raise FileNotFoundError(f"Bible XML not found: {bible_xml}")

    hymns, notes = extract_all_hymns(hymn_dir)
    for note in notes:
        print(f"[note] {note}")

    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(hymns, indent=2, ensure_ascii=False), encoding="utf-8")

    out_db.parent.mkdir(parents=True, exist_ok=True)
    if out_db.exists():
        out_db.unlink()

    conn = sqlite3.connect(out_db)
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.executescript(SCHEMA_SQL)
        with conn:
            for h in hymns:
                cur = conn.execute(
                    "INSERT INTO hymns (book_code, number, lang, title) VALUES (?, ?, ?, ?)",
                    (h["book_code"], h["number"], h["lang"], h["title"]),
                )
                hid = cur.lastrowid
                sec_rows = [
                    (hid, s["section_type"], s["label"], s["order_index"], s["body"])
                    for s in h["sections"]
                ]
                conn.executemany(
                    "INSERT INTO hymn_sections (hymn_id, section_type, label, order_index, body) "
                    "VALUES (?, ?, ?, ?, ?)",
                    sec_rows,
                )
                full_body = "\n".join(s["body"] for s in h["sections"])
                conn.execute(
                    "INSERT INTO hymns_fts (hymn_id, number, title, body) VALUES (?, ?, ?, ?)",
                    (hid, str(h["number"]), h["title"], full_body),
                )

            books_cnt, verses_cnt = import_bible_xml(conn, bible_xml)

        conn.execute("PRAGMA user_version = 1;")
        conn.execute("VACUUM;")
        conn.execute("ANALYZE;")
    finally:
        conn.close()

    size_mb = out_db.stat().st_size / (1024 * 1024)
    print(f"Built {out_json.relative_to(ROOT)} ({len(hymns)} hymns)")
    print(
        f"Built {out_db.relative_to(ROOT)} "
        f"({len(hymns)} hymns, {books_cnt} books, {verses_cnt} verses, {size_mb:.2f} MB)"
    )


def verify(db_path: Path, json_path: Path) -> None:
    hymns = json.loads(json_path.read_text(encoding="utf-8"))
    nums = [h["number"] for h in hymns]
    assert len(nums) == len(set(nums)), "Duplicate hymn numbers in JSON"
    missing = set(range(1, 531)) - set(nums)
    assert len(hymns) == 529, f"Expected 529 hymns, got {len(hymns)}"
    assert missing == {462}, f"Unexpected missing hymns: {sorted(missing)}"

    for h in hymns:
        assert h["title"].strip(), f"Empty title on KR {h['number']}"
        assert len(h["sections"]) >= 1, f"No sections on KR {h['number']}"
        assert "\r" not in h["title"] and "\x0b" not in h["title"], f"Control char in title KR {h['number']}"
        for s in h["sections"]:
            assert s["body"].strip(), f"Empty section on KR {h['number']}"
            assert "\r" not in s["body"] and "\x0b" not in s["body"], f"Control char in KR {h['number']}"

    conn = sqlite3.connect(db_path)
    try:
        def get_hymn(num: int) -> tuple[str, list[str]]:
            row = conn.execute("SELECT id, title FROM hymns WHERE number = ?", (num,)).fetchone()
            assert row is not None, f"KR {num} missing in DB"
            bodies = [
                r[0]
                for r in conn.execute(
                    "SELECT body FROM hymn_sections WHERE hymn_id = ? ORDER BY order_index",
                    (row[0],),
                ).fetchall()
            ]
            return row[1], bodies

        t1, b1 = get_hymn(1)
        assert t1 == "Pujilah Allah Yang Esa", f"KR 1 title mismatch: {t1!r}"
        assert len(b1) >= 3, f"KR 1 expected >=3 sections, got {len(b1)}"

        t106, _ = get_hymn(106)
        assert t106 == "Aku Murid Yesus", f"KR 106 title mismatch: {t106!r}"

        t121, _ = get_hymn(121)
        assert t121 == "Apa yang Kupersembahkan", f"KR 121 title mismatch: {t121!r}"

        _, b317 = get_hymn(317)
        joined317 = "\n".join(b317)
        assert "Tuhan telah datang" in joined317 and "Tuhan panggil kita" in joined317, (
            "KR 317 failed to merge slide 1 and slide 2"
        )

        t327, _ = get_hymn(327)
        assert t327 == "Lebih Mengenal Yesus", f"KR 327 title mismatch: {t327!r}"

        t530, _ = get_hymn(530)
        assert t530 == "Doa Bapa Kami", f"KR 530 title mismatch: {t530!r}"

        books_cnt = conn.execute("SELECT COUNT(*) FROM bible_books").fetchone()[0]
        assert books_cnt == 66, f"Expected 66 books, got {books_cnt}"

        verses_cnt = conn.execute("SELECT COUNT(*) FROM bible_verses").fetchone()[0]
        assert 31000 <= verses_cnt <= 31200, f"Unexpected verse count: {verses_cnt}"

        gen1 = conn.execute(
            "SELECT text FROM bible_verses WHERE book_num=1 AND chapter=1 AND verse=1"
        ).fetchone()[0]
        assert "Pada mulanya Allah menciptakan langit dan bumi" in gen1, f"Gen 1:1 mismatch: {gen1!r}"

        joh316 = conn.execute(
            "SELECT text FROM bible_verses WHERE book_num=43 AND chapter=3 AND verse=16"
        ).fetchone()[0]
        assert "Karena begitu besar kasih Allah" in joh316, f"Joh 3:16 mismatch: {joh316!r}"

        fts_hymn = conn.execute(
            "SELECT h.number FROM hymns_fts f JOIN hymns h ON h.id = f.hymn_id "
            "WHERE hymns_fts MATCH 'Pujilah Allah'"
        ).fetchall()
        assert any(r[0] == 1 for r in fts_hymn), f"hymns_fts did not return KR 1: {fts_hymn}"

        fts_verse = conn.execute(
            "SELECT book_num, chapter, verse FROM bible_verses_fts "
            "WHERE bible_verses_fts MATCH 'begitu besar kasih Allah'"
        ).fetchall()
        assert (43, 3, 16) in fts_verse, f"bible_verses_fts did not return (43,3,16): {fts_verse}"
    finally:
        conn.close()

    print("ALL CHECKS PASSED")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build SermonCast seed data.")
    parser.add_argument("--verify-only", action="store_true", help="Only verify existing outputs")
    args = parser.parse_args()
    if not args.verify_only:
        build(HYMN_DIR, BIBLE_XML, OUT_JSON, OUT_DB)
    verify(OUT_DB, OUT_JSON)


if __name__ == "__main__":
    main()
