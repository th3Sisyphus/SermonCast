import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { searchHymns } from "../../lib/ipc";
import { useProjectionStore } from "../../stores/projectionStore";
import type { HymnDetail, HymnListKey, HymnSummary } from "../../types";
import { HymnEditorModal } from "./HymnEditorModal";

interface Props {
  listKey: HymnListKey;
}

export function HymnsPanel({ listKey }: Props) {
  const {
    projection,
    hymnLists,
    activeHymnCursor,
    addHymnToList,
    removeHymnFromList,
    clearHymnList,
    syncUpdatedHymn,
    removeDeletedHymn,
    projectHymnSlide,
    refreshDbStats,
  } = useProjectionStore();

  const hymns = hymnLists[listKey];

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<HymnSummary[]>([]);
  const [openDrop, setOpenDrop] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [editorTarget, setEditorTarget] = useState<{ open: boolean; hymn: HymnDetail | null }>({
    open: false,
    hymn: null,
  });

  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpenDrop(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      void searchHymns(query, 30)
        .then((rows) => {
          if (!active) return;
          setResults(rows);
          setHighlightIdx(0);
        })
        .catch(() => {
          if (active) setResults([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 100);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  const handleSelect = async (summary: HymnSummary) => {
    await addHymnToList(listKey, summary.id);
    setQuery("");
    setOpenDrop(false);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!openDrop && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpenDrop(true);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIdx((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && results[highlightIdx]) {
      e.preventDefault();
      void handleSelect(results[highlightIdx]);
    } else if (e.key === "Escape") {
      setOpenDrop(false);
    }
  };

  const handleSaved = (saved: HymnDetail) => {
    const isEdit = editorTarget.hymn !== null;
    setEditorTarget({ open: false, hymn: null });
    void refreshDbStats();
    if (isEdit) {
      void syncUpdatedHymn(saved);
    } else {
      void addHymnToList(listKey, saved.id);
    }
  };

  const handleDeleted = (id: number) => {
    setEditorTarget({ open: false, hymn: null });
    removeDeletedHymn(id);
    void refreshDbStats();
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col p-3 gap-3 overflow-hidden">
      {/* Top Search & Action Row */}
      <div className="shrink-0 flex items-center gap-2">
        <div ref={wrapperRef} className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onFocus={() => setOpenDrop(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpenDrop(true);
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder="Cari nomor, judul, atau lirik (mis. 1, Pujilah)..."
            className="sc-input w-full h-9 pl-8 pr-8 text-[13px]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {openDrop && (
            <div className="absolute left-0 right-0 top-10 z-30 max-h-72 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl">
              {loading && results.length === 0 ? (
                <div className="px-3 py-3 text-xs text-slate-500">Mencari...</div>
              ) : results.length === 0 ? (
                <div className="px-3 py-3 text-xs text-slate-500">
                  Tidak ada lagu yang cocok.
                </div>
              ) : (
                results.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onClick={() => void handleSelect(item)}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs cursor-pointer ${
                      idx === highlightIdx
                        ? "bg-sky-500/15 text-sky-700 dark:text-sky-200"
                        : "hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300 font-semibold text-[10px]">
                        {item.bookCode} {item.number}
                      </span>
                      <span className="truncate font-medium">{item.title}</span>
                      {item.isCustom && (
                        <span className="shrink-0 text-[10px] text-amber-600 dark:text-amber-400">
                          Kustom
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 text-[10px] text-slate-400">
                      {item.sectionCount} bag.
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setEditorTarget({ open: true, hymn: null })}
          className="h-9 px-3 shrink-0 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Lagu Baru
        </button>

        <button
          type="button"
          onClick={() => clearHymnList(listKey)}
          disabled={hymns.length === 0}
          title="Bersihkan daftar kartu"
          className="h-9 px-2.5 shrink-0 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Bersihkan</span>
        </button>
      </div>

      {/* Active Hymn Cards */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-0.5">
        {hymns.length === 0 ? (
          <div className="h-full min-h-[160px] flex items-center justify-center text-center px-6">
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-sm">
              Cari nomor atau judul lagu di atas untuk menambahkan ke daftar pujian.
              Klik tombol <strong>Judul</strong> atau nomor bait untuk menayangkan.
            </p>
          </div>
        ) : (
          hymns.map((hymn) => {
            const isActiveHymn =
              projection.activeView === "hymns" &&
              projection.screenMode === "live" &&
              activeHymnCursor?.listKey === listKey &&
              activeHymnCursor.hymnId === hymn.id;
            const activeSlideIdx = isActiveHymn ? activeHymnCursor.slideIndex : -1;
            const activeSection =
              activeSlideIdx >= 1 ? hymn.sections[activeSlideIdx - 1] : undefined;

            return (
              <div
                key={hymn.id}
                className={`rounded-lg border p-3.5 space-y-2.5 transition ${
                  isActiveHymn
                    ? "border-sky-500/70 bg-sky-500/8"
                    : "border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => void projectHymnSlide(listKey, hymn, 0)}
                      className="shrink-0 px-2 py-0.5 rounded bg-[#0F4C81] text-white text-[11px] font-bold hover:bg-[#0d3f6b] cursor-pointer"
                    >
                      {hymn.bookCode} {hymn.number}
                    </button>
                    <button
                      type="button"
                      onClick={() => void projectHymnSlide(listKey, hymn, 0)}
                      className="truncate font-semibold text-sm text-left hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer"
                    >
                      {hymn.title}
                    </button>
                    {hymn.isCustom && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold">
                        Kustom
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditorTarget({ open: true, hymn })}
                      title="Edit lagu"
                      className="h-7 w-7 rounded hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeHymnFromList(listKey, hymn.id)}
                      title="Hapus dari daftar"
                      className="h-7 w-7 rounded hover:bg-red-500/15 hover:text-red-500 flex items-center justify-center text-slate-500 dark:text-slate-400 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Section Buttons */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => void projectHymnSlide(listKey, hymn, 0)}
                    className={`h-8 px-3 rounded-md text-xs font-semibold transition cursor-pointer ${
                      activeSlideIdx === 0
                        ? "bg-sky-600 text-white"
                        : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    }`}
                  >
                    Judul
                  </button>
                  {hymn.sections.map((sec, idx) => {
                    const slideIdx = idx + 1;
                    const isActive = activeSlideIdx === slideIdx;
                    const isChorus = sec.sectionType === "chorus";
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => void projectHymnSlide(listKey, hymn, slideIdx)}
                        className={`h-8 min-w-9 px-2.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                          isActive
                            ? "bg-sky-600 text-white"
                            : isChorus
                              ? "bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-500/25"
                              : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        }`}
                      >
                        {sec.label}
                      </button>
                    );
                  })}
                </div>

                {isActiveHymn && activeSection && (
                  <div className="rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-[13px] text-[var(--text-primary)] whitespace-pre-line leading-relaxed">
                    {activeSection.body}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {editorTarget.open && (
        <HymnEditorModal
          hymn={editorTarget.hymn}
          onClose={() => setEditorTarget({ open: false, hymn: null })}
          onSaved={handleSaved}
          onDeleted={handleDeleted}
        />
      )}
    </div>
  );
}
