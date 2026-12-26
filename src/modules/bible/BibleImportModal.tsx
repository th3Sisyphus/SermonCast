import { useEffect, useState } from "react";
import { Trash2, Upload, X } from "lucide-react";
import { deleteBibleVersion, importBibleFile } from "../../lib/ipc";
import { useProjectionStore } from "../../stores/projectionStore";

interface Props {
  onClose: () => void;
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunk = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function inferFormat(filename: string): "xml" | "json" | "sqlite" | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".xml")) return "xml";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".db") || lower.endsWith(".sqlite") || lower.endsWith(".sqlite3")) {
    return "sqlite";
  }
  return null;
}

export function BibleImportModal({ onClose }: Props) {
  const { bibleVersions, loadBibleData, refreshDbStats } = useProjectionStore();

  const [file, setFile] = useState<File | null>(null);
  const [format, setFormat] = useState<"xml" | "json" | "sqlite">("xml");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [lang, setLang] = useState("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0] ?? null;
    setFile(picked);
    setError(null);
    setSuccess(null);
    if (!picked) return;

    const detected = inferFormat(picked.name);
    if (detected) setFormat(detected);
    const stem = picked.name.replace(/\.[^.]+$/, "");
    if (!name.trim()) setName(stem);
    if (!code.trim()) {
      const compact = stem
        .replace(/[^a-zA-Z0-9]/g, "")
        .slice(0, 6)
        .toUpperCase();
      setCode(compact);
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!file) {
      setError("Pilih file XML, JSON, atau SQLite terlebih dahulu.");
      return;
    }
    if (!code.trim() || !name.trim()) {
      setError("Kode dan nama terjemahan wajib diisi.");
      return;
    }

    setBusy(true);
    try {
      const res =
        format === "sqlite"
          ? await importBibleFile({
              format,
              code: code.trim().toUpperCase(),
              name: name.trim(),
              lang,
              bytesBase64: arrayBufferToBase64(await file.arrayBuffer()),
            })
          : await importBibleFile({
              format,
              code: code.trim().toUpperCase(),
              name: name.trim(),
              lang,
              textContent: await file.text(),
            });

      await Promise.all([loadBibleData(), refreshDbStats()]);
      setSuccess(
        `Berhasil import ${res.version.code}: ${res.booksImported} kitab, ${res.versesImported.toLocaleString("id-ID")} ayat.`,
      );
      setFile(null);
      setCode("");
      setName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteBibleVersion(id);
      setConfirmDeleteId(null);
      await Promise.all([loadBibleData(), refreshDbStats()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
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
        aria-label="Import dan Kelola Versi Alkitab"
        className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden"
      >
        <header className="shrink-0 px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <h2 className="font-bold text-sm">Import &amp; Kelola Versi Alkitab</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
          <form onSubmit={handleImport} className="space-y-3">
            {error && (
              <div className="px-3 py-2 rounded-md border border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300 text-xs">
                {error}
              </div>
            )}
            {success && (
              <div className="px-3 py-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs">
                {success}
              </div>
            )}

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-400">
                File Alkitab (.xml Beblia/Zefania, .json, .sqlite/.db)
              </span>
              <input
                type="file"
                accept=".xml,.json,.db,.sqlite,.sqlite3"
                onChange={handleFileChange}
                className="block w-full text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-sky-600 file:text-white file:font-semibold hover:file:bg-sky-700 cursor-pointer"
              />
            </label>

            <div className="grid grid-cols-[100px_90px_1fr] gap-2.5">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-400">Kode</span>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="KJV"
                  className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-sm uppercase dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-400">Bahasa</span>
                <select
                  value={lang}
                  onChange={(e) => setLang(e.target.value)}
                  className="w-full h-9 px-2 rounded-md border border-slate-300 bg-white text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="id">ID</option>
                  <option value="en">EN</option>
                  <option value="zh">ZH</option>
                </select>
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-400">Format</span>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as "xml" | "json" | "sqlite")}
                  className="w-full h-9 px-2 rounded-md border border-slate-300 bg-white text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="xml">XML (Beblia / Zefania)</option>
                  <option value="json">JSON</option>
                  <option value="sqlite">SQLite (.db / .sqlite)</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-400">
                Nama Terjemahan
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="mis. King James Version"
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>

            <button
              type="submit"
              disabled={busy || !file}
              className="w-full h-9 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {busy ? "Mengimport..." : "Import ke Database Offline"}
            </button>
          </form>

          <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-4">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Versi Terpasang ({bibleVersions.length})
            </h3>
            <div className="space-y-1.5">
              {bibleVersions.map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-bold mr-2">{v.code}</span>
                    <span className="text-slate-600 dark:text-slate-300 truncate">{v.name}</span>
                    <span className="ml-2 text-[10px] text-slate-400 uppercase">
                      {v.lang} · {v.verseCount.toLocaleString("id-ID")} ayat
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busy || bibleVersions.length <= 1}
                    onClick={() => void handleDelete(v.id)}
                    title={
                      bibleVersions.length <= 1
                        ? "Minimal satu versi Alkitab harus ada"
                        : "Hapus versi ini"
                    }
                    className={`h-7 px-2 rounded text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                      confirmDeleteId === v.id
                        ? "bg-red-600 text-white"
                        : "text-red-500 hover:bg-red-500/10"
                    }`}
                  >
                    <Trash2 className="w-3 h-3" />
                    {confirmDeleteId === v.id ? "Yakin?" : ""}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
