# Data Pipeline, Sync & Release Guide — SermonCast

## 1. Hymn Seed Pipeline (`hymn_id/` → `data/`)

`scripts/build_data.py` uses **only Python 3.13 standard library** (`struct`, `sqlite3`, `json`, `re`, `xml.etree.ElementTree`, `pathlib`) to parse the 13 legacy OLE2 PowerPoint (`.ppt`) files in `hymn_id/` without requiring PowerPoint or LibreOffice:

- Reads `Current User` → `offsetToCurrentEdit` → walks `UserEditAtom` (`0x0FF5`) and `PersistDirectoryAtom` (`0x1772`) oldest-to-newest so deleted/stale incremental-save slides are ignored.
- Extracts text from `SlideListWithText` (`0x0FF0`, instance `0`) and referenced `Slide` containers (`0x0FA0` UTF-16LE, `0x0FA8` CP1252).
- Handles all known source quirks across the 13 `.ppt` files:
  - **KR 1–30**: separate title slides (`Title\nKR N`), `\x0b` vertical tab separators.
  - **KR 106**: missing `KR` tag on slide 23 of `KR No 91-120.ppt` (inferred between KR 105 and KR 107).
  - **KR 121**: title text appears in the second text block, after the lyrics block.
  - **KR 317, 323, 331, 332**: repeated headers across multi-slide hymns merged into one hymn record.
  - **KR 47, 343, 361, 409**: unusual tags `(KR KR 47)`, spaces inside parentheses, and `(KR 361)` on line 2.
  - **KR 462**: genuinely absent from the source `.ppt` files (yields **529/530** hymns; can be added manually in-app or via remote content sync).
  - **KR 470–530**: stored in reverse order in source `.ppt` files; sorted ascending in output.
  - **Choruses**: `Reff:` / `Ref:` / `Koor:` markers split into `section_type = "chorus"`.

Outputs:
- `data/hymns_kr_id.json` (seed JSON, also published for remote content sync)
- `data/sermoncast.db` (rebuilt fresh with `PRAGMA user_version = 1`, FTS5 indexes, `VACUUM`, `ANALYZE`, and assert self-checks)

## 2. Offline Bible Dataset & Importer

- Bundled seed source (gitignored): `data/sources/IndonesianBible.xml` (Beblia XML format, **Indonesian Terjemahan Baru / TB**, 66 books, 31,102 verses).
  - **Copyright note**: TB text is copyrighted by Lembaga Alkitab Indonesia (LAI, 1974/2018). Verify licensing before redistributing public builds containing TB text.
- Runtime importer (`src-tauri/src/bible.rs` + `BibleImportModal.tsx`) accepts:
  - **XML**: Beblia (`<book number>`, `<chapter number>`, `<verse number>`) and Zefania (`<BIBLEBOOK>`, `<CHAPTER>`, `<VERS>`), stripping UTF-8 BOM and unescaping entities.
  - **JSON**: `{ "verses": [...] }`, flat array of verse objects, or `thiagobodruk/bible` nested chapter arrays.
  - **SQLite**: `.db`/`.sqlite`/`.sqlite3` (base64 → temp file → read-only inspect → auto-detect table & columns → delete temp file immediately).
- Shared reference parser (`src/lib/bibleRef.ts`) supports Indonesian/English book names, abbreviations, numbered books (`1 Kor`, `2 Tim`), and verse ranges (`Mat 5:3-10`). Reused by `src/lib/markdownSlides.ts` for clickable Bible chips inside Sermon Outlines.

## 3. Remote Content Sync

Configured via `data/content-manifest.json` (default URL points to GitHub Releases `latest/download/content-manifest.json`; editable inside `UpdateSyncModal.tsx` for self-hosting or local testing):

```json
{
  "contentVersion": "2026.12.26",
  "hymnsUrl": "https://github.com/th3Sisyphus/SermonCast/releases/latest/download/hymns_kr_id.json",
  "notes": "Kidung Rohani 1-530 (529 pujian bawaan)"
}
```

Sync behavior (`src-tauri/src/sync.rs`):
- Manual trigger only; rejects non-HTTPS URLs except `http://localhost` / `http://127.0.0.1`.
- Accepts both camelCase and snake_case (`hymns_kr_id.json`) via `#[serde(alias = ...)]`.
- Creates a `.db.bak` backup first (`sync`), then runs one atomic SQLite transaction:
  - Missing `(book_code, number, lang)` → **added** (`is_custom = 0, user_edited = 0`).
  - Existing `is_custom = 1` → **skipped_custom**.
  - Existing `user_edited = 1` → **skipped_local_edit**.
  - Existing untouched bundled hymn with changed title/sections → **updated** and `hymns_fts` rebuilt.

## 4. App Signing, Auto-Update & GitHub Releases

- **Updater config**: `src-tauri/tauri.conf.json` → `plugins.updater.endpoints` targets `https://github.com/th3Sisyphus/SermonCast/releases/latest/download/latest.json` with `bundle.createUpdaterArtifacts: true` and `installMode: "passive"`.
- **Signing keys**:
  - Public key is embedded in `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`).
  - Private key lives locally at `.secrets/sermoncast.key` (**gitignored — keep a safe offline backup**). Losing it breaks signature verification for future updates on church PCs.
- **GitHub repository setup** (`th3Sisyphus/SermonCast`):
  1. Keep repo **Public** (or configure auth) so church PCs can fetch releases without tokens.
  2. Add repository secret `TAURI_SIGNING_PRIVATE_KEY` with the full contents of `.secrets/sermoncast.key`.
  3. Set **Settings → Actions → General → Workflow permissions** to **Read and write permissions**.
- **Releasing a new version**:
  1. Bump version consistently in `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.
  2. If bundled hymns changed, regenerate with `python scripts/build_data.py` and bump `contentVersion` in `data/content-manifest.json`.
  3. Commit, push, and push tag `vX.Y.Z`:
     ```powershell
     git push
     git tag v0.2.0
     git push origin v0.2.0
     ```
  4. `.github/workflows/release.yml` builds signed NSIS/MSI installers, publishes `latest.json` + `.sig`, and uploads `data/content-manifest.json` and `data/hymns_kr_id.json` to the release.
- **Church PC deployment**: Install via the NSIS `*-setup.exe` installer from GitHub Releases so `tauri-plugin-updater` can replace binaries cleanly without touching user data in `%APPDATA%\org.sermoncast.desktop\`. (Portable mode — `sermoncast.exe` beside `data/sermoncast.db` — works offline, but requires manual binary replacement.)
