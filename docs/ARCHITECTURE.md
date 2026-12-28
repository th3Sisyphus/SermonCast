# Architecture Reference — SermonCast

## 1. Multi-Window Runtime

A single Vite bundle serves all three Tauri windows via the `?window=` query parameter in `src/main.tsx`:

| Window Label | URL | Component | Behavior |
|---|---|---|---|
| `operator` | `index.html` | `OperatorApp` | 3-Zone Broadcast Worship Console (minimum `960×600`). Closing it closes `projector` and `stage`. |
| `projector` | `index.html?window=projector` | `ProjectorView` | Auto-placed borderless fullscreen on the first non-primary monitor (falls back to a `960×540` window on single-screen setups). Auto-hides cursor after 2s idle. |
| `stage` | `index.html?window=stage` | `StageView` | Auto-placed on second non-primary monitor if present. High-contrast dark layout showing active slide, next slide preview, real-time clock, and countdown timer. |

### Monitor Positioning
`src-tauri/src/windows.rs` positions secondary windows using `PhysicalPosition` and `PhysicalSize` before calling `set_fullscreen(true)` so Windows mixed-DPI scaling does not misplace fullscreen windows.

### Shared Renderer (`ProjectionCanvas.tsx`)
Both `ProjectorView` and the Operator `ON AIR` miniature preview render `<ProjectionCanvas />`:
- Uses CSS container queries (`.proj-container { container-type: size; }`, `cqw`/`cqh`) so line breaks and proportions match identically between the preview box and the full projector screen.
- Supports `screenMode`: `"live"`, `"blank"` (solid `#000000`), and `"standby"` (brand logo + standby title/subtitle).
- Supports `mediaKind`: `"image"` (full-bleed `object-contain`), `"iframe"` (Google Slides embed), and `"countdown"` (live `HH:MM:SS`/`MM:SS` ticking against `ProjectionState.countdownTarget`).
- Supports `ProjectorTheme`: solid, gradient, or resized wallpaper image (`bgKind`), `textColor`, `accentColor` (safe for light presets), `fontFamily` (`sans`/`serif`/`mono`), `fontScale` (`0.75–1.40`), `autoFit`, and `fadeTransition` (respects `prefers-reduced-motion`).

## 2. State Synchronization

- **Backend source of truth**: `SharedProjection(Mutex<ProjectionState>)` in `src-tauri/src/state.rs`.
- **Update flow**: Operator calls `set_projection_state` → backend updates mutex and emits `"projection:update"` to all windows. Window open/close emits `"display:status"`.
- **Hydration**: On mount, `ProjectorView` and `StageView` fetch `get_projection_state` and subscribe to `"projection:update"`.
- **Operator store**: `src/stores/projectionStore.ts` (Zustand) owns:
  - `hymnLists.worship` & `hymnLists.sermon` (separate persistent card lists)
  - `activeHymnCursor`, `activeBibleChunkStart`, and `sequenceNav` (`outline` / `slides` step callbacks)
  - `viewSnapshots` (last projected `{ current, next }` per view for 1-click view switching)
  - `sermonForm`, `outlineDraft` (preserved across tab switches and lineup save/load)
  - `projectorTheme`, `bilingual`, `theme` (`dark`/`light` Operator UI)
  - All Tauri calls go through `src/lib/ipc.ts`, which safely detects `isTauri()` so browser-only Vite checks never crash.

## 3. Keyboard Shortcuts

Handled in `OperatorApp.tsx` (navigation keys ignored while focus is inside `INPUT`, `TEXTAREA`, or `SELECT`):
- `Ctrl + /` (or `Cmd + /`): switch to **Alkitab** tab and focus the reference/search input.
- `ArrowLeft` / `ArrowUp`: previous slide/verse (`stepActiveSlide(-1)`).
- `ArrowRight` / `ArrowDown`: next slide/verse (`stepActiveSlide(1)`).
- `Escape`: close active modal or drawer (`HymnEditorModal`, `BibleImportModal`, `SettingsDrawer`, `UpdateSyncModal`, Add Custom Slide modal).

## 4. Operator Console Layout (3-Zone)

1. **Left Icon Rail (`74px`)**: `BrandLogo`, 6 vertical module nav buttons (`Pujian`, `Khotbah`, `Alkitab`, `Outline`, `Slide`, `Jadwal`) with numeric hymn-count badges, bottom utilities (`Update`, `Atur`, `Terang`/`Gelap`).
2. **Center Workspace**: top utility bar (active module title, DB stats, monitor selector, refresh, **Proyektor**, **Stage**), `role="alert"` error banner, and flexible `<main>` module panel.
3. **Right Live Output Dock (`360–410px`)**: `ON AIR` preview card (status pill with dot + text, resizable 16:9 canvas, 5-button view switcher, `Prev`/`Next`/`Hitam`/`Standby`) and collapsible **Judul Khotbah** card.

## 5. SQLite Database & Migrations

### Path Resolution (`src-tauri/src/db.rs`)
1. Debug builds (`cfg!(debug_assertions)`): `<manifest_dir>/../data/sermoncast.db`
2. Release portable mode: `<exe_dir>/data/sermoncast.db` (if present)
3. Release installed mode: `<app_data_dir>/sermoncast.db` (copies bundled resource `data/sermoncast.db` on first launch)

Local custom slide media (`image`/`pdf`) follows the same split: `data/media/` in debug, `<app_data_dir>/media/` in release.

### Schema (`PRAGMA user_version = 1`)
- `hymns (id, book_code, number, lang, title, is_custom, user_edited, updated_at)` — `UNIQUE(book_code, number, lang)`
- `hymn_sections (id, hymn_id, section_type, label, order_index, body)` — `ON DELETE CASCADE`
- `hymns_fts` — FTS5 virtual table `(hymn_id UNINDEXED, number, title, body)`
- `bible_versions (id, code, name, lang)`
- `bible_books (id, version_id, book_num, name, abbr)`
- `bible_verses (id, version_id, book_num, chapter, verse, text)`
- `bible_verses_fts` — FTS5 virtual table `(version_id, book_num, chapter, verse, text)`
- `sermon_outlines (id, title, markdown_content, updated_at)`
- `custom_slides (id, name, slide_type, content_or_path, updated_at)` — `markdown | image | pdf | google_slides`
- `service_lineups (id, name, service_date, payload_json, updated_at)`
- `app_settings (key, value_json)` — keys include `ui.theme`, `app.bilingual`, `projector.theme`, `projector.standby`, `bible.primaryVersionId`, `bible.secondaryVersionId`, `sync.manifestUrl`, `sync.lastContentVersion`, `sync.lastSyncEpoch`.

`run_migrations()` checks `PRAGMA user_version`. Upgrading from `v0` triggers `backup_db_conn` (`migrate_v1`), adds `hymns.user_edited`, and sets `user_version = 1`. `backup_db_conn` runs `PRAGMA wal_checkpoint(TRUNCATE);`, copies the DB into `<db_dir>/backups/sermoncast_<reason>_<epoch>_<ms>.db.bak`, and prunes older backups beyond the newest 3.

## 6. Tauri Command Inventory

| Module | Commands |
|---|---|
| `db.rs` | `db_stats`, `get_setting`, `set_setting`, `list_db_backups` |
| `hymns.rs` | `search_hymns` (weighted BM25 + safe prefix tokenization), `get_hymn`, `save_hymn` (marks `user_edited=1` on updates), `delete_hymn` (custom only) |
| `bible.rs` | `list_bible_versions`, `list_bible_books`, `get_bible_chapter` (optional bilingual join), `search_bible_text`, `import_bible_file` (XML/JSON/SQLite), `delete_bible_version` (keeps ≥1) |
| `content.rs` | `list_outlines`, `save_outline`, `delete_outline`, `list_custom_slides`, `save_custom_slide`, `read_slide_media` (path-traversal validated), `delete_custom_slide`, `list_lineups`, `save_lineup`, `delete_lineup` |
| `sync.rs` | `sync_content_from_url` (async, HTTPS/localhost only, 10s timeout, auto-backup, atomic merge) |
| `state.rs` | `get_projection_state`, `set_projection_state` |
| `windows.rs` | `list_monitors`, `get_display_status`, `open_display_window` (`async`), `close_display_window` (`async`) |

## 7. Test Suite

`cargo test --manifest-path src-tauri/Cargo.toml -q` runs 9 unit tests:
- `db::tests::seed_db_counts_and_fts5`
- `state::tests::projection_state_camelcase_roundtrip`
- `hymns::tests::search_seed_hymns_by_number_and_text`
- `hymns::tests::crud_custom_hymn_in_memory`
- `bible::tests::seed_bible_read_and_search`
- `bible::tests::import_bible_formats_and_bilingual_in_memory`
- `content::tests::outlines_and_custom_slides_crud_in_memory` (also covers lineups CRUD + filename traversal checks)
- `sync::tests::sync_merge_preserves_custom_and_user_edited_hymns`
- `sync::tests::migration_v0_to_v1_and_backup_pruning`
