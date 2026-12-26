import { useEffect, useState } from "react";
import { Download, RotateCcw, Upload, X } from "lucide-react";
import { THEME_PRESETS, useProjectionStore } from "../../stores/projectionStore";
import type { ProjectorTheme } from "../../types";

interface Props {
  onClose: () => void;
}

function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("File bukan gambar yang valid."));
      img.onload = () => {
        const maxW = 1600;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Gagal membuat canvas wallpaper."));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function SettingsDrawer({ onClose }: Props) {
  const {
    projection,
    projectorTheme,
    bilingual,
    setProjectorTheme,
    resetProjectorTheme,
    setStandbyText,
    toggleBilingual,
  } = useProjectionStore();

  const [standbyTitle, setStandbyTitle] = useState(projection.standbyTitle);
  const [standbySubtitle, setStandbySubtitle] = useState(projection.standbySubtitle);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleWallpaperUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNotice(null);
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      await setProjectorTheme({ bgKind: "image", bgValue: dataUrl });
      setNotice("Wallpaper diterapkan.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportSettings = () => {
    downloadJson("sermoncast-settings.json", {
      projectorTheme,
      bilingual,
      standbyTitle,
      standbySubtitle,
    });
    setNotice("Pengaturan diekspor.");
  };

  const handleImportSettings = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as {
        projectorTheme?: Partial<ProjectorTheme>;
        standbyTitle?: string;
        standbySubtitle?: string;
      };
      if (parsed.projectorTheme) {
        await setProjectorTheme(parsed.projectorTheme);
      }
      if (parsed.standbyTitle !== undefined || parsed.standbySubtitle !== undefined) {
        const t = parsed.standbyTitle ?? standbyTitle;
        const s = parsed.standbySubtitle ?? standbySubtitle;
        setStandbyTitle(t);
        setStandbySubtitle(s);
        await setStandbyText(t, s);
      }
      setNotice("Pengaturan diimpor.");
    } catch {
      setNotice("File JSON pengaturan tidak valid.");
    }
  };

  const solidFallback = projectorTheme.bgValue.startsWith("#")
    ? projectorTheme.bgValue
    : "#0b192c";

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex justify-end"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Pengaturan dan Tema Proyektor"
        className="w-full max-w-sm h-full bg-[var(--bg-surface)] text-[var(--text-primary)] border-l border-[var(--border-subtle)] shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="shrink-0 px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <h2 className="font-bold text-sm">Pengaturan &amp; Tema Proyektor</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5 text-xs">
          {notice && (
            <div className="px-3 py-2 rounded-md border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300">
              {notice}
            </div>
          )}

          {/* Presets */}
          <section className="space-y-2">
            <h3 className="font-semibold text-slate-500 uppercase tracking-wider text-[10px]">
              Preset Warna Proyektor
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {THEME_PRESETS.map((preset) => {
                const isCurrent =
                  projectorTheme.bgKind === preset.theme.bgKind &&
                  projectorTheme.bgValue === preset.theme.bgValue;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => void setProjectorTheme(preset.theme)}
                    className={`rounded-lg border p-2 text-left transition cursor-pointer ${
                      isCurrent
                        ? "border-sky-500 ring-1 ring-sky-500"
                        : "border-slate-200 dark:border-slate-800 hover:border-slate-400"
                    }`}
                  >
                    <div
                      className="h-9 rounded-md mb-1.5 flex items-center justify-center font-bold text-[10px] border border-black/10"
                      style={{
                        background:
                          preset.theme.bgKind === "solid"
                            ? preset.theme.bgValue
                            : preset.theme.bgValue,
                        color: preset.theme.textColor,
                      }}
                    >
                      Aa
                    </div>
                    <div className="font-semibold truncate">{preset.name}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Custom Colors & Wallpaper */}
          <section className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <h3 className="font-semibold text-slate-500 uppercase tracking-wider text-[10px]">
              Background &amp; Warna
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-500">Bg Solid</span>
                <input
                  type="color"
                  value={solidFallback}
                  onChange={(e) =>
                    void setProjectorTheme({ bgKind: "solid", bgValue: e.target.value })
                  }
                  className="w-full h-8 rounded cursor-pointer border border-slate-300 dark:border-slate-700"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-500">Teks</span>
                <input
                  type="color"
                  value={projectorTheme.textColor}
                  onChange={(e) => void setProjectorTheme({ textColor: e.target.value })}
                  className="w-full h-8 rounded cursor-pointer border border-slate-300 dark:border-slate-700"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-500">Aksen</span>
                <input
                  type="color"
                  value={projectorTheme.accentColor}
                  onChange={(e) => void setProjectorTheme({ accentColor: e.target.value })}
                  className="w-full h-8 rounded cursor-pointer border border-slate-300 dark:border-slate-700"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] text-slate-500 block">
                Wallpaper Gambar (diperkecil otomatis)
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleWallpaperUpload(e)}
                  className="block flex-1 text-[11px] file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:bg-sky-600 file:text-white file:font-semibold cursor-pointer"
                />
                {projectorTheme.bgKind === "image" && (
                  <button
                    type="button"
                    onClick={() =>
                      void setProjectorTheme({
                        bgKind: "gradient",
                        bgValue: THEME_PRESETS[0].theme.bgValue,
                      })
                    }
                    className="h-7 px-2 rounded border border-red-500/40 text-red-500 text-[10px] font-semibold cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Typography & Effects */}
          <section className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <h3 className="font-semibold text-slate-500 uppercase tracking-wider text-[10px]">
              Tipografi &amp; Transisi
            </h3>
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-500">Jenis Font</span>
              <select
                value={projectorTheme.fontFamily}
                onChange={(e) =>
                  void setProjectorTheme({
                    fontFamily: e.target.value as ProjectorTheme["fontFamily"],
                  })
                }
                className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="sans">Sans-serif (Bersih)</option>
                <option value="serif">Serif (Klasik)</option>
                <option value="mono">Monospace</option>
              </select>
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>Skala Font</span>
                <span className="font-semibold tabular-nums">
                  {projectorTheme.fontScale.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.4}
                step={0.05}
                value={projectorTheme.fontScale}
                onChange={(e) =>
                  void setProjectorTheme({ fontScale: Number(e.target.value) })
                }
                className="w-full accent-sky-600"
              />
            </label>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={projectorTheme.autoFit}
                  onChange={(e) => void setProjectorTheme({ autoFit: e.target.checked })}
                  className="accent-sky-600"
                />
                Auto-fit ukuran teks otomatis
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={projectorTheme.fadeTransition}
                  onChange={(e) =>
                    void setProjectorTheme({ fadeTransition: e.target.checked })
                  }
                  className="accent-sky-600"
                />
                Transisi fade halus antar slide
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bilingual}
                  onChange={() => void toggleBilingual()}
                  className="accent-sky-600"
                />
                Mode bilingual (bahasa kedua)
              </label>
            </div>
          </section>

          {/* Standby Text */}
          <section className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-4">
            <h3 className="font-semibold text-slate-500 uppercase tracking-wider text-[10px]">
              Layar Standby
            </h3>
            <input
              type="text"
              value={standbyTitle}
              onChange={(e) => setStandbyTitle(e.target.value)}
              placeholder="Judul standby..."
              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={standbySubtitle}
              onChange={(e) => setStandbySubtitle(e.target.value)}
              placeholder="Subjudul standby..."
              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={() => {
                void setStandbyText(standbyTitle.trim() || "SermonCast", standbySubtitle.trim());
                setNotice("Teks standby diperbarui.");
              }}
              className="h-7 px-3 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Terapkan Teks Standby
            </button>
          </section>
        </div>

        <footer className="shrink-0 p-4 border-t border-[var(--border-subtle)] flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportSettings}
            className="h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3 h-3" /> Export
          </button>
          <label className="h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <Upload className="w-3 h-3" /> Import
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleImportSettings(e)}
              className="hidden"
            />
          </label>
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => {
              void resetProjectorTheme();
              setStandbyTitle("SermonCast");
              setStandbySubtitle("Selamat Beribadah");
              setNotice("Pengaturan direset.");
            }}
            className="h-8 px-2.5 rounded border border-amber-500/40 text-amber-700 dark:text-amber-300 text-[11px] font-semibold flex items-center gap-1 hover:bg-amber-500/10 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
        </footer>
      </aside>
    </div>
  );
}
