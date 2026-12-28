# SermonCast

Aplikasi desktop ringan dan **offline-first** untuk presentasi ibadah Kristen. Dibangun dengan **Tauri v2 (Rust)**, **React 19**, **TypeScript**, **Vite 6**, **Tailwind CSS v4**, **Zustand**, dan **SQLite (FTS5)**.

## Fitur Utama

- **Pujian Ibadah & Pujian Khotbah** — Pencarian instan Kidung Rohani (KR 1–530, 529 lagu bawaan) berdasarkan nomor, judul, atau lirik (FTS5), daftar kartu terpisah per sesi, serta editor untuk menambah lagu kustom atau memperbaiki lirik.
- **Alkitab Offline** — Dataset Alkitab Terjemahan Baru (TB: 66 kitab, 31.102 ayat), picker 3 kolom (`Kitab | Pasal | Ayat`), pencarian kata kunci/referensi cepat (`Ctrl+/`), rentang ayat, 1–5 ayat per slide, riwayat ayat, dukungan bilingual, dan importer versi tambahan (`.xml`, `.json`, `.sqlite`/`.db`).
- **Poin Khotbah (Sermon Outline)** — Editor Markdown ringan (pisahkan slide dengan `#`/`##` atau `---`) dengan deteksi otomatis referensi ayat (klik chip ayat untuk langsung menayangkan, lalu 1 klik kembali ke slide outline).
- **Slide & Media** — 4 slide bawaan (*Matikan HP*, *Cara Berdoa*, *Doa Bapa Kami*, *Countdown Ibadah*), serta slide kustom berupa Markdown, gambar lokal, **PDF lokal offline** (`pdfjs-dist` terbundel), dan opsional embed URL Google Slides (online).
- **Jadwal Ibadah (Service Lineup)** — Simpan/muat sesi ibadah lengkap (judul khotbah, pujian, ayat, outline) serta export/import file `.sermoncast.json` untuk pindah dari laptop ke PC gereja.
- **Multi-Layar 3 Jendela** — Konsol Operator 3-zone (Dark/Light mode), jendela **Proyektor** otomatis fullscreen di layar ke-2 (auto-hide kursor), dan **Stage Display** untuk pembicara (jam real-time, countdown, slide aktif, preview berikutnya).
- **Tema Proyektor** — 6 preset warna (terang & gelap), color picker, wallpaper gambar lokal, pilihan font (`sans`/`serif`/`mono`), skala ukuran, auto-fit teks, dan transisi fade halus. Tema operator terpisah penuh dari layar proyektor.
- **Update & Sinkronisasi Aman** — 100% hening saat startup (manual-only di tombol **Update**). Mendukung auto-update aplikasi lewat GitHub Releases (`tauri-plugin-updater`) dan sinkron data pujian KR tanpa menimpa lagu kustom, lagu bawaan yang pernah diedit lokal, Alkitab tambahan, outline, slide kustom, maupun jadwal ibadah. Database selalu di-backup otomatis (maks. 3 salinan terbaru).

## Shortcut Keyboard

| Shortcut | Fungsi |
|---|---|
| `Ctrl + /` (`Cmd + /`) | Buka tab **Alkitab** dan fokus ke kolom referensi/pencarian |
| `←` / `↑` | Slide / bait / ayat sebelumnya *(saat fokus tidak di input)* |
| `→` / `↓` | Slide / bait / ayat berikutnya *(saat fokus tidak di input)* |
| `Esc` | Tutup modal / drawer aktif |

## Cara Penggunaan di PC Gereja

- **Installer Windows (Direkomendasikan)** — Unduh installer NSIS (`*-setup.exe`) dari [GitHub Releases](https://github.com/th3Sisyphus/SermonCast/releases/latest). Mendukung auto-update aplikasi langsung dari dalam menu **Update**. Data pengguna tersimpan aman di `%APPDATA%\org.sermoncast.desktop\`.
- **Mode Portable** — Letakkan `sermoncast.exe` dan folder `data/sermoncast.db` dalam satu direktori yang sama. Aplikasi otomatis membaca database di samping executable tersebut.

## Pengembangan Lokal

Prasyarat: **Node.js 22+**, **pnpm**, **Rust (`x86_64-pc-windows-msvc`)**, dan **Python 3.13+** (opsional untuk rebuild seed data).

```powershell
# Install dependency frontend
pnpm install

# Jalankan mode pengembangan (desktop + hot reload)
pnpm tauri dev

# Typecheck & build frontend
pnpm run build

# Jalankan unit test Rust (9 test)
cargo test --manifest-path src-tauri/Cargo.toml -q

# Rebuild seed database dari hymn_id/*.ppt + XML Alkitab
python scripts/build_data.py

# Build binary portable release (.exe)
pnpm tauri build --no-bundle
```

## Dokumentasi Teknis

- [AGENTS.md](AGENTS.md) — Panduan cepat, peta direktori, dan aturan/invariant penting untuk kontributor & AI agent.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Arsitektur 3 jendela, alur state/event, skema SQLite, dan daftar command Tauri.
- [docs/RELEASE_AND_DATA.md](docs/RELEASE_AND_DATA.md) — Pipeline ekstraksi `.ppt`, importer Alkitab, sinkron konten, signing key, dan alur rilis GitHub Actions.

## Catatan Data & Lisensi

- Teks Alkitab **Terjemahan Baru (TB)** pada seed database merupakan hak cipta **Lembaga Alkitab Indonesia (LAI, 1974/2018)**. Pastikan kepatuhan lisensi sebelum mendistribusikan ulang build publik yang menyertakan teks TB.
- `KR 462` tidak tersedia pada file `.ppt` sumber di `hymn_id/` (total 529/530 lagu) dan dapat ditambahkan secara manual lewat editor lagu atau sinkron konten.
