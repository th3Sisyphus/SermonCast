# AGENTS.md — SermonCast

SermonCast is a lightweight, offline-first desktop application for Christian worship presentation built with **Tauri v2 (Rust)** + **React 19 / TypeScript / Vite 6 / Tailwind CSS v4 / Zustand** + **bundled SQLite (FTS5)**. UI and default content are in Bahasa Indonesia with a bilingual-ready data schema.

- Repository: `https://github.com/th3Sisyphus/SermonCast`
- App identifier: `org.sermoncast.desktop`
- Deep dives: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/RELEASE_AND_DATA.md](docs/RELEASE_AND_DATA.md)

## Directory Map

```text
SermonCast/
├── AGENTS.md                        # Entry guide for AI agents (this file)
├── docs/
│   ├── ARCHITECTURE.md              # 3-window runtime, state flow, DB schema, Tauri commands
│   └── RELEASE_AND_DATA.md          # PPT/Bible data pipeline, content sync, signing & releases
├── hymn_id/                         # READ-ONLY source: 13 legacy .ppt files (KR 1–530)
├── scripts/
│   └── build_data.py                # Pure Python 3.13 stdlib .ppt + Bible XML -> JSON/SQLite
├── data/
│   ├── sermoncast.db                # Seeded offline SQLite DB (529 hymns, 66 books, 31,102 verses)
│   ├── hymns_kr_id.json             # Extracted KR hymn seed JSON (used by remote content sync)
│   └── content-manifest.json        # Remote content sync manifest uploaded with releases
├── src/                             # React + TypeScript frontend
│   ├── main.tsx                     # Routes ?window=operator|projector|stage
│   ├── index.css                    # Semantic design tokens (Dark/Light), focus & motion rules
│   ├── types.ts                     # Shared TypeScript interfaces mirroring Rust IPC structs
│   ├── lib/
│   │   ├── ipc.ts                   # Typed wrappers over Tauri invoke/listen
│   │   ├── bibleRef.ts              # Shared Indonesian/English Bible reference parser
│   │   └── markdownSlides.ts        # Slide splitter (#/##/---), inline ref detector, GSlides URL
│   ├── stores/
│   │   └── projectionStore.ts       # Central Zustand store + theme presets + lineup serialization
│   ├── components/
│   │   ├── BrandLogo.tsx            # Vector SC monogram + projector beam (uses useId())
│   │   └── ProjectionCanvas.tsx     # Shared 16:9 renderer (container queries, auto-fit, media)
│   ├── windows/
│   │   ├── OperatorApp.tsx          # 3-Zone Broadcast Worship Console
│   │   ├── ProjectorView.tsx        # Fullscreen congregation display (auto-hides cursor)
│   │   └── StageView.tsx            # Speaker display (clock, countdown, current & next slide)
│   └── modules/
│       ├── hymns/                   # HymnsPanel.tsx, HymnEditorModal.tsx
│       ├── bible/                   # BiblePanel.tsx, BibleImportModal.tsx
│       ├── outline/                 # OutlinePanel.tsx (Markdown + clickable Bible ref chips)
│       ├── slides/                  # SlidesPanel.tsx (4 defaults, Countdown, Image/PDF/GSlides)
│       ├── lineup/                  # LineupPanel.tsx (save/load/export/import .sermoncast.json)
│       ├── settings/                # SettingsDrawer.tsx (projector themes, wallpaper, standby)
│       └── sync/                    # UpdateSyncModal.tsx (manual app update + content sync)
├── src-tauri/
│   ├── tauri.conf.json              # Window, bundle resources, icons, updater pubkey/endpoint
│   ├── capabilities/default.json    # Permissions for operator, projector, stage windows
│   ├── icons/                       # Multi-size SC icons (32, 128, 128@2x, multi-frame .ico)
│   └── src/
│       ├── main.rs                  # Plugin setup, window lifecycle, invoke_handler
│       ├── db.rs                    # DB path resolution, PRAGMA user_version migrations, backups
│       ├── state.rs                 # SharedProjection mutex + ProjectionState & ProjectorTheme
│       ├── windows.rs               # Monitor listing, async open/close display windows
│       ├── hymns.rs                 # FTS5/number search & CRUD (sets user_edited=1 on edits)
│       ├── bible.rs                 # Chapters, bilingual join, FTS5 search, XML/JSON/SQLite import
│       ├── content.rs               # Outlines, custom slides + local media, service lineups CRUD
│       └── sync.rs                  # Remote content manifest fetch + non-destructive merge
└── .github/workflows/release.yml    # Builds signed NSIS/MSI + latest.json + content JSONs on v* tags
```

## Common Commands

- **Frontend typecheck + build**: `pnpm run build`
- **Rust unit tests (9 tests)**: `cargo test --manifest-path src-tauri/Cargo.toml -q`
- **Rebuild seed data**: `python scripts/build_data.py`
- **Verify seed data only**: `python scripts/build_data.py --verify-only`
- **Build portable `.exe`**: `pnpm tauri build --no-bundle` (emits `src-tauri/target/release/sermoncast.exe`)
- **Interactive dev (user terminal only)**: `pnpm tauri dev`

Environment notes (Windows):
- Do **not** start long-lived dev servers or watch-mode processes inside automated agent runs.
- Keep commands short and quiet (`-q`, `--silent`).
- `pnpm install` / `pnpm add` require running outside the sandbox on Windows; Rustup/Cargo (`D:\Rust\rustup`) lives outside the workspace and may also require running outside the sandbox.

## Hard Invariants & Known Pitfalls

1. **Windows WebView2 deadlock**: `open_display_window` and `close_display_window` in `src-tauri/src/windows.rs` **must remain `pub async fn`**. Synchronous Tauri commands calling `WebviewWindowBuilder::build()` deadlock WebView2 on Windows and leave white blank windows.
2. **Tauri v2 capabilities**: `src-tauri/capabilities/default.json` **must list all three window labels** (`["operator", "projector", "stage"]`) plus `"updater:default"` and `"process:default"`.
3. **Zero startup network calls**: Never trigger update checks or content sync on app launch. Both Tauri Updater and `sync_content_from_url` are strictly manual-only (inside `UpdateSyncModal.tsx`).
4. **Non-destructive data updates**:
   - Content sync must never delete or overwrite `is_custom = 1` or `user_edited = 1` hymns, nor touch Bibles, outlines, custom slides/`media/`, lineups, or `app_settings`.
   - Always call `backup_db_conn` (which checkpoints WAL and retains the newest 3 `.db.bak` files) before schema migrations or content sync.
   - Any schema change must increment `PRAGMA user_version` in `src-tauri/src/db.rs` and update `SCHEMA_SQL` in `scripts/build_data.py`.
5. **Read-only sources, safe tests, and secrets**:
   - Never modify files under `hymn_id/`.
   - Never mutate `data/sermoncast.db` in Rust unit tests: open seed DB with `OpenFlags::SQLITE_OPEN_READ_ONLY` and use `Connection::open_in_memory()` (or temp dirs cleaned up after) for write tests.
   - Never commit or print `.secrets/sermoncast.key` (gitignored).
6. **Offline PDF rendering**: Keep `pdfjs-dist/build/pdf.worker.min.mjs?url` bundled locally. Do not switch to a CDN worker URL.
7. **UI theme separation**: Use semantic CSS variables from `src/index.css` (`--bg-canvas`, `--bg-surface`, `--bg-elevated`, `--border-subtle`, `--text-primary`, `--text-secondary`) for Operator UI with WCAG AA contrast and `:focus-visible` outlines. Keep `ProjectionCanvas.tsx` driven exclusively by `ProjectionState.theme` so toggling Operator Dark/Light mode never alters the church projector screen.
