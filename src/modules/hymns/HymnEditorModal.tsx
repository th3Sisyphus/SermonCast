import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { deleteHymn, saveHymn } from "../../lib/ipc";
import type { HymnDetail, HymnSectionType, SaveSectionInput } from "../../types";

interface Props {
  hymn: HymnDetail | null;
  onClose: () => void;
  onSaved: (hymn: HymnDetail) => void;
  onDeleted: (id: number) => void;
}

function makeInitialSections(hymn: HymnDetail | null): SaveSectionInput[] {
  if (!hymn || hymn.sections.length === 0) {
    return [{ sectionType: "verse", label: "1", body: "" }];
  }
  return hymn.sections.map((s) => ({
    sectionType: s.sectionType,
    label: s.label,
    body: s.body,
  }));
}

export function HymnEditorModal({ hymn, onClose, onSaved, onDeleted }: Props) {
  const [bookCode, setBookCode] = useState(hymn?.bookCode ?? "KR");
  const [number, setNumber] = useState(hymn ? String(hymn.number) : "");
  const [lang, setLang] = useState(hymn?.lang ?? "id");
  const [title, setTitle] = useState(hymn?.title ?? "");
  const [sections, setSections] = useState<SaveSectionInput[]>(() => makeInitialSections(hymn));
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saving, onClose]);

  const updateSection = (idx: number, patch: Partial<SaveSectionInput>) => {
    setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const addSection = (sectionType: HymnSectionType) => {
    setSections((prev) => {
      const sameCount = prev.filter((s) => s.sectionType === sectionType).length;
      const label =
        sectionType === "chorus"
          ? sameCount === 0
            ? "Reff"
            : `Reff ${sameCount + 1}`
          : sectionType === "bridge"
            ? sameCount === 0
              ? "Bridge"
              : `Bridge ${sameCount + 1}`
            : String(sameCount + 1);
      return [...prev, { sectionType, label, body: "" }];
    });
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    setSections((prev) => {
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const tmp = copy[idx];
      copy[idx] = copy[nextIdx];
      copy[nextIdx] = tmp;
      return copy;
    });
  };

  const removeSection = (idx: number) => {
    setSections((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const numVal = Number(number);
    if (!Number.isInteger(numVal) || numVal <= 0) {
      setError("Nomor lagu harus berupa angka lebih dari 0.");
      return;
    }
    if (!title.trim()) {
      setError("Judul lagu wajib diisi.");
      return;
    }
    const nonEmpty = sections.filter((s) => s.body.trim().length > 0);
    if (nonEmpty.length === 0) {
      setError("Minimal satu bait atau reff berisi lirik wajib diisi.");
      return;
    }

    setSaving(true);
    try {
      const saved = await saveHymn({
        id: hymn?.id ?? null,
        bookCode: bookCode.trim().toUpperCase(),
        number: numVal,
        lang,
        title: title.trim(),
        sections: nonEmpty,
      });
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!hymn?.isCustom) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await deleteHymn(hymn.id);
      onDeleted(hymn.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setConfirmDelete(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={hymn ? "Edit Lagu" : "Tambah Lagu Baru"}
        onSubmit={handleSave}
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden"
      >
        <header className="shrink-0 px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div>
            <h2 className="font-bold text-sm">
              {hymn ? `Edit Lagu (${hymn.bookCode} ${hymn.number})` : "Tambah Lagu Baru"}
            </h2>
            {hymn && !hymn.isCustom && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Lagu bawaan — perubahan disimpan langsung ke database lokal.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="px-3 py-2 rounded-md border border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300 text-xs">
              {error}
            </div>
          )}

          <div className="grid grid-cols-[90px_100px_100px_1fr] gap-2.5">
            <label className="space-y-1 text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-400">Kode</span>
              <input
                type="text"
                value={bookCode}
                onChange={(e) => setBookCode(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-sm uppercase dark:border-slate-700 dark:bg-slate-950"
                placeholder="KR"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-400">Nomor</span>
              <input
                type="number"
                min={1}
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-sm dark:border-slate-700 dark:bg-slate-950"
                placeholder="462"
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
              <span className="font-medium text-slate-600 dark:text-slate-400">Judul</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-sm dark:border-slate-700 dark:bg-slate-950"
                placeholder="Judul pujian..."
              />
            </label>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Bait &amp; Reff ({sections.length})
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => addSection("verse")}
                  className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-semibold flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Bait
                </button>
                <button
                  type="button"
                  onClick={() => addSection("chorus")}
                  className="h-7 px-2.5 rounded-md border border-amber-500/50 text-amber-700 dark:text-amber-300 text-[11px] font-semibold flex items-center gap-1 hover:bg-amber-500/10 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Reff
                </button>
              </div>
            </div>

            {sections.map((sec, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <select
                    value={sec.sectionType}
                    onChange={(e) =>
                      updateSection(idx, { sectionType: e.target.value as HymnSectionType })
                    }
                    className="h-7 px-2 rounded border border-slate-300 bg-white text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="verse">Bait</option>
                    <option value="chorus">Reff</option>
                    <option value="bridge">Bridge</option>
                  </select>
                  <input
                    type="text"
                    value={sec.label}
                    onChange={(e) => updateSection(idx, { label: e.target.value })}
                    placeholder="Label"
                    className="w-24 h-7 px-2 rounded border border-slate-300 bg-white text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <div className="flex-1" />
                  <button
                    type="button"
                    onClick={() => moveSection(idx, -1)}
                    disabled={idx === 0}
                    title="Pindah ke atas"
                    className="h-7 w-7 rounded border border-slate-300 dark:border-slate-700 flex items-center justify-center disabled:opacity-30 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSection(idx, 1)}
                    disabled={idx === sections.length - 1}
                    title="Pindah ke bawah"
                    className="h-7 w-7 rounded border border-slate-300 dark:border-slate-700 flex items-center justify-center disabled:opacity-30 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSection(idx)}
                    disabled={sections.length <= 1}
                    title="Hapus bagian"
                    className="h-7 w-7 rounded border border-slate-300 dark:border-slate-700 flex items-center justify-center text-red-500 disabled:opacity-30 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={sec.body}
                  onChange={(e) => updateSection(idx, { body: e.target.value })}
                  placeholder="Tulis lirik bagian ini..."
                  className="w-full px-2.5 py-2 rounded border border-slate-300 bg-white text-xs leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            ))}
          </div>
        </div>

        <footer className="shrink-0 px-5 py-3 border-t border-[var(--border-subtle)] flex items-center gap-2">
          {hymn?.isCustom && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={saving}
              className={`h-8 px-3 rounded-md text-xs font-semibold cursor-pointer ${
                confirmDelete
                  ? "bg-red-600 text-white hover:bg-red-700"
                  : "border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10"
              }`}
            >
              {confirmDelete ? "Yakin hapus?" : "Hapus Lagu"}
            </button>
          )}
          <div className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="h-8 px-3 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-8 px-4 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            {saving ? "Menyimpan..." : "Simpan"}
          </button>
        </footer>
      </form>
    </div>
  );
}
