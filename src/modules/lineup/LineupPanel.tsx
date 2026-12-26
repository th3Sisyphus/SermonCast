import { useEffect, useState } from "react";
import { Download, FolderOpen, Plus, Save, Trash2, Upload } from "lucide-react";
import { deleteLineup, listLineups, saveLineup } from "../../lib/ipc";
import { useProjectionStore } from "../../stores/projectionStore";
import type { LineupPayload, ServiceLineup } from "../../types";

function parsePayload(raw: string): LineupPayload | null {
  try {
    return JSON.parse(raw) as LineupPayload;
  } catch {
    return null;
  }
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "jadwal"
  );
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function LineupPanel() {
  const { buildCurrentLineupPayload, applyLineupPayload } = useProjectionStore();

  const [lineups, setLineups] = useState<ServiceLineup[]>([]);
  const [name, setName] = useState("");
  const [serviceDate, setServiceDate] = useState(todayIso);
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const reload = async () => {
    try {
      setLineups(await listLineups());
    } catch {
      setLineups([]);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  const handleSaveCurrent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setNotice("Nama jadwal wajib diisi.");
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const payload = buildCurrentLineupPayload();
      await saveLineup({
        id: null,
        name: name.trim(),
        serviceDate: serviceDate || null,
        payloadJson: JSON.stringify(payload),
      });
      await reload();
      setName("");
      setShowSaveForm(false);
      setNotice("Sesi saat ini tersimpan ke Jadwal Ibadah.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLoad = async (item: ServiceLineup) => {
    const payload = parsePayload(item.payloadJson);
    if (!payload) {
      setNotice("Isi jadwal tidak valid.");
      return;
    }
    setBusy(true);
    try {
      await applyLineupPayload(payload);
      setNotice(`Jadwal "${item.name}" dimuat ke sesi aktif.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleExport = (item: ServiceLineup) => {
    const payload = parsePayload(item.payloadJson);
    const wrapped = {
      name: item.name,
      serviceDate: item.serviceDate ?? null,
      payload,
    };
    const blob = new Blob([JSON.stringify(wrapped, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugify(item.name)}.sermoncast.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNotice(null);
    try {
      const raw = JSON.parse(await file.text()) as {
        name?: string;
        serviceDate?: string | null;
        payload?: LineupPayload;
      } & Partial<LineupPayload>;
      const payload = raw.payload ?? (raw.sermon ? (raw as LineupPayload) : null);
      if (!payload) throw new Error("Format file .json jadwal tidak dikenali.");
      const importName = raw.name?.trim() || file.name.replace(/\.sermoncast\.json$|\.json$/i, "");
      await saveLineup({
        id: null,
        name: importName,
        serviceDate: raw.serviceDate ?? null,
        payloadJson: JSON.stringify(payload),
      });
      await reload();
      setNotice(`Berhasil import "${importName}".`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDelete = async (id: number) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setBusy(true);
    try {
      await deleteLineup(id);
      setConfirmDeleteId(null);
      await reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col p-3 gap-3 overflow-hidden">
      <div className="shrink-0 flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => setShowSaveForm((v) => !v)}
          className="h-9 px-3 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Simpan Sesi Ini
        </button>

        <label className="h-9 px-3 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          Import .json
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportJson(e)}
            className="hidden"
          />
        </label>

        {notice && (
          <span className="text-xs text-sky-600 dark:text-sky-400 truncate">{notice}</span>
        )}
      </div>

      {showSaveForm && (
        <form
          onSubmit={handleSaveCurrent}
          className="shrink-0 rounded-lg border border-sky-500/40 bg-sky-500/5 p-3 flex flex-wrap items-end gap-2"
        >
          <label className="flex-1 min-w-[160px] space-y-1 text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">Nama Jadwal</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="mis. Kebaktian Sabat Pagi"
              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
          <label className="w-36 space-y-1 text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">Tanggal</span>
            <input
              type="date"
              value={serviceDate}
              onChange={(e) => setServiceDate(e.target.value)}
              className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="h-8 px-3 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Simpan
          </button>
        </form>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5">
        {lineups.length === 0 ? (
          <div className="h-full min-h-[160px] flex items-center justify-center text-center px-6">
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-sm">
              Belum ada jadwal tersimpan. Siapkan pujian, judul khotbah, ayat, dan poin khotbah,
              lalu klik <strong>Simpan Sesi Ini</strong> atau <strong>Import .json</strong>.
            </p>
          </div>
        ) : (
          lineups.map((item) => {
            const p = parsePayload(item.payloadJson);
            return (
              <div
                key={item.id}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{item.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.serviceDate || "Tanpa tanggal"}
                      {p?.sermon?.title ? ` · "${p.sermon.title}"` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleLoad(item)}
                      className="h-7 px-2.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3 h-3" /> Muat
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport(item)}
                      title="Export sebagai file .json"
                      className="h-7 px-2 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete(item.id)}
                      className={`h-7 px-2 rounded text-[11px] font-semibold cursor-pointer ${
                        confirmDeleteId === item.id
                          ? "bg-red-600 text-white"
                          : "text-red-500 hover:bg-red-500/10"
                      }`}
                    >
                      {confirmDeleteId === item.id ? "Ya?" : <Trash2 className="w-3 h-3" />}
                    </button>
                  </div>
                </div>
                {p && (
                  <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                    <span className="px-2 py-0.5 rounded bg-[var(--bg-hover)] text-[var(--text-primary)]">
                      {p.worshipHymns?.length ?? 0} Pujian Ibadah
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[var(--bg-hover)] text-[var(--text-primary)]">
                      {p.sermonHymns?.length ?? 0} Pujian Khotbah
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[var(--bg-hover)] text-[var(--text-primary)]">
                      {p.bibleRefs?.length ?? 0} Ayat
                    </span>
                    {p.outline?.markdown?.trim() && (
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-hover)] text-[var(--text-primary)]">
                        Outline: {p.outline.title || "Ada"}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
