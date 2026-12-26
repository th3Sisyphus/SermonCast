import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import {
  AlertTriangle,
  CheckCircle2,
  CloudDownload,
  Database,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { BrandLogo } from "../../components/BrandLogo";
import {
  fetchSetting,
  isTauri,
  listDbBackups,
  saveSetting,
  syncContentFromUrl,
} from "../../lib/ipc";
import { useProjectionStore } from "../../stores/projectionStore";
import type { BackupInfo, ContentSyncReport } from "../../types";

const DEFAULT_MANIFEST_URL =
  "https://github.com/th3Sisyphus/SermonCast/releases/latest/download/content-manifest.json";

interface Props {
  onClose: () => void;
}

function formatEpoch(raw: string | null): string {
  if (!raw) return "Belum pernah";
  const sec = Number(raw);
  if (!Number.isFinite(sec) || sec <= 0) return "Belum pernah";
  return new Date(sec * 1000).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function UpdateSyncModal({ onClose }: Props) {
  const { displayStatus, refreshDbStats } = useProjectionStore();

  const [appVersion, setAppVersion] = useState("0.1.0");
  const [checkingApp, setCheckingApp] = useState(false);
  const [installingApp, setInstallingApp] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<Update | null>(null);
  const [downloadPct, setDownloadPct] = useState<number | null>(null);
  const [appMsg, setAppMsg] = useState<string | null>(null);
  const [appErr, setAppErr] = useState<string | null>(null);

  const [manifestUrl, setManifestUrl] = useState(DEFAULT_MANIFEST_URL);
  const [lastContentVer, setLastContentVer] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string>("Belum pernah");
  const [syncingData, setSyncingData] = useState(false);
  const [syncReport, setSyncReport] = useState<ContentSyncReport | null>(null);
  const [syncErr, setSyncErr] = useState<string | null>(null);

  const [backups, setBackups] = useState<BackupInfo[]>([]);

  const busy = checkingApp || installingApp || syncingData;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  useEffect(() => {
    if (isTauri()) {
      void getVersion()
        .then(setAppVersion)
        .catch(() => {});
    }
    void Promise.all([
      fetchSetting("sync.manifestUrl"),
      fetchSetting("sync.lastContentVersion"),
      fetchSetting("sync.lastSyncEpoch"),
      listDbBackups(),
    ]).then(([savedUrl, savedVer, savedEpoch, baks]) => {
      if (savedUrl) {
        try {
          const parsed = JSON.parse(savedUrl);
          if (typeof parsed === "string" && parsed.trim()) setManifestUrl(parsed);
        } catch {
          // Keep default URL
        }
      }
      if (savedVer) {
        try {
          setLastContentVer(JSON.parse(savedVer) as string);
        } catch {
          setLastContentVer(savedVer);
        }
      }
      setLastSyncAt(formatEpoch(savedEpoch));
      setBackups(baks);
    });
  }, []);

  const handleCheckAppUpdate = async () => {
    setCheckingApp(true);
    setAppErr(null);
    setAppMsg(null);
    setAvailableUpdate(null);
    try {
      if (!isTauri()) {
        setAppMsg("Pemeriksaan update hanya aktif di aplikasi desktop SermonCast.");
        return;
      }
      const update = await check();
      if (update) {
        setAvailableUpdate(update);
      } else {
        setAppMsg("Aplikasi sudah versi terbaru.");
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      setAppErr(`Tidak dapat memeriksa update aplikasi (${raw}). Pastikan koneksi internet aktif dan rilis sudah tersedia.`);
    } finally {
      setCheckingApp(false);
    }
  };

  const handleInstallAppUpdate = async () => {
    if (!availableUpdate) return;
    setInstallingApp(true);
    setAppErr(null);
    setDownloadPct(0);
    let total = 0;
    let downloaded = 0;
    try {
      await availableUpdate.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
          downloaded = 0;
          setDownloadPct(0);
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          if (total > 0) {
            setDownloadPct(Math.min(100, Math.round((downloaded / total) * 100)));
          }
        } else if (event.event === "Finished") {
          setDownloadPct(100);
        }
      });
      await relaunch();
    } catch (err) {
      setAppErr(err instanceof Error ? err.message : String(err));
      setInstallingApp(false);
      setDownloadPct(null);
    }
  };

  const handleSyncData = async () => {
    setSyncingData(true);
    setSyncErr(null);
    setSyncReport(null);
    try {
      const url = manifestUrl.trim() || DEFAULT_MANIFEST_URL;
      await saveSetting("sync.manifestUrl", JSON.stringify(url));
      const rep = await syncContentFromUrl(url);
      setSyncReport(rep);
      setLastContentVer(rep.contentVersion);
      setLastSyncAt(formatEpoch(String(Math.floor(Date.now() / 1000))));
      await refreshDbStats();
      setBackups(await listDbBackups());
    } catch (err) {
      setSyncErr(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncingData(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Update dan Sinkronisasi"
        className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden"
      >
        <header className="shrink-0 px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogo size={30} />
            <div>
              <h2 className="font-bold text-sm">Update &amp; Sinkronisasi</h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Mode manual — nol koneksi internet saat startup
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Tutup panel update"
            className="p-1.5 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Safety Guarantee */}
          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 flex gap-2.5 text-emerald-800 dark:text-emerald-200">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong>Data gereja aman:</strong> lagu kustom, lagu bawaan yang pernah diedit lokal,
              Alkitab tambahan, Outline, Slide Kustom, dan Jadwal Ibadah tidak pernah ditimpa.
              Database selalu di-backup otomatis sebelum migrasi atau sinkronisasi.
            </p>
          </div>

          {/* Section 1: App Auto-Update */}
          <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CloudDownload className="w-4 h-4 text-sky-500" aria-hidden="true" />
                <div>
                  <h3 className="font-semibold text-[13px]">Update Aplikasi</h3>
                  <p className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                    Versi terpasang: <strong>v{appVersion}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCheckAppUpdate()}
                className="sc-btn-secondary h-8 px-3 font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingApp ? "animate-spin" : ""}`} />
                {checkingApp ? "Memeriksa..." : "Cek Update"}
              </button>
            </div>

            {appErr && (
              <div className="px-3 py-2 rounded-md border border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300">
                {appErr}
              </div>
            )}
            {appMsg && (
              <div className="px-3 py-2 rounded-md border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                {appMsg}
              </div>
            )}

            {availableUpdate && (
              <div className="rounded-md border border-sky-500/40 bg-sky-500/10 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sky-700 dark:text-sky-300">
                    Versi baru tersedia: v{availableUpdate.version}
                  </span>
                </div>
                {availableUpdate.body && (
                  <p className="text-[11px] text-[var(--text-secondary)] whitespace-pre-line">
                    {availableUpdate.body}
                  </p>
                )}
                {displayStatus.projectorOpen && (
                  <div className="px-2.5 py-2 rounded bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Proyektor sedang aktif — pastikan ibadah selesai sebelum restart.
                  </div>
                )}
                {downloadPct !== null && (
                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-black/20 overflow-hidden">
                      <div
                        className="h-full bg-sky-500 transition-all"
                        style={{ width: `${downloadPct}%` }}
                      />
                    </div>
                    <div className="text-[10px] text-[var(--text-secondary)] tabular-nums">
                      Mengunduh... {downloadPct}%
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  disabled={installingApp}
                  onClick={() => void handleInstallAppUpdate()}
                  className="h-8 px-3.5 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold cursor-pointer"
                >
                  {installingApp ? "Memasang..." : "Download & Pasang"}
                </button>
              </div>
            )}
          </section>

          {/* Section 2: Content Data Sync */}
          <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-amber-500" aria-hidden="true" />
                <div>
                  <h3 className="font-semibold text-[13px]">Sinkron Data Pujian (KR)</h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Terakhir: {lastSyncAt}
                    {lastContentVer ? ` · Versi ${lastContentVer}` : ""}
                  </p>
                </div>
              </div>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-[var(--text-secondary)]">URL Manifest Konten</span>
              <input
                type="url"
                value={manifestUrl}
                onChange={(e) => setManifestUrl(e.target.value)}
                className="sc-input w-full h-9 px-3 text-[11px] font-mono"
              />
            </label>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSyncData()}
              className="h-9 px-4 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-zinc-950 font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingData ? "animate-spin" : ""}`} />
              {syncingData ? "Menyinkronkan..." : "Sinkron Data Sekarang"}
            </button>

            {syncErr && (
              <div className="px-3 py-2 rounded-md border border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300">
                {syncErr}
              </div>
            )}

            {syncReport && (
              <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-1.5 text-emerald-800 dark:text-emerald-200">
                <div className="font-bold">
                  Sinkron selesai (Versi {syncReport.contentVersion})
                </div>
                <div className="grid grid-cols-2 gap-1 text-[11px] tabular-nums">
                  <span>+{syncReport.added} lagu baru</span>
                  <span>{syncReport.updated} lagu diperbarui</span>
                  <span>{syncReport.skippedLocalEdit} dilewati (edit lokal)</span>
                  <span>{syncReport.skippedCustom} dilewati (lagu kustom)</span>
                </div>
                {syncReport.backupFile && (
                  <div className="text-[10px] opacity-80">
                    Backup dibuat: {syncReport.backupFile}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Section 3: Backups List */}
          <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-2">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
              <h3 className="font-semibold text-[13px]">Auto-Backup Database (Maks. 3)</h3>
            </div>
            {backups.length === 0 ? (
              <p className="text-[11px] text-[var(--text-secondary)]">
                Belum ada file backup. Backup dibuat otomatis saat migrasi atau sinkronisasi.
              </p>
            ) : (
              <div className="space-y-1">
                {backups.map((b) => (
                  <div
                    key={b.filename}
                    className="flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
                  >
                    <span className="font-mono truncate mr-2">{b.filename}</span>
                    <span className="text-[var(--text-secondary)] shrink-0 tabular-nums">
                      {(b.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
