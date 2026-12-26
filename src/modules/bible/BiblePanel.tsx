import { type RefObject, useEffect, useRef, useState } from "react";
import { ChevronDown, History, Search, Upload, X } from "lucide-react";
import { parseBibleRef } from "../../lib/bibleRef";
import { searchBibleText } from "../../lib/ipc";
import { useProjectionStore } from "../../stores/projectionStore";
import type { BibleSearchHit } from "../../types";
import { BibleImportModal } from "./BibleImportModal";

interface Props {
  searchInputRef: RefObject<HTMLInputElement | null>;
}

export function BiblePanel({ searchInputRef }: Props) {
  const {
    projection,
    bilingual,
    bibleVersions,
    primaryBibleId,
    secondaryBibleId,
    bibleBooks,
    bibleChapterVerses,
    bibleBookNum,
    bibleChapter,
    bibleRangeStart,
    bibleRangeEnd,
    versesPerSlide,
    activeBibleChunkStart,
    bibleHistory,
    setPrimaryBible,
    setSecondaryBible,
    selectBibleChapter,
    setBibleRange,
    setVersesPerSlide,
    projectBibleFromVerse,
  } = useProjectionStore();

  const [pickerOpen, setPickerOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchHits, setSearchHits] = useState<BibleSearchHit[]>([]);
  const [searching, setSearching] = useState(false);

  const pickerRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  const currentBook = bibleBooks.find((b) => b.bookNum === bibleBookNum) ?? null;
  const maxVerse =
    bibleChapterVerses.length > 0
      ? bibleChapterVerses[bibleChapterVerses.length - 1].verse
      : 1;
  const effEnd = bibleRangeEnd > 0 ? Math.min(bibleRangeEnd, maxVerse) : maxVerse;
  const isBibleLive = projection.activeView === "bible" && projection.screenMode === "live";

  const activeEnd =
    activeBibleChunkStart !== null
      ? Math.min(activeBibleChunkStart + versesPerSlide - 1, Math.max(effEnd, activeBibleChunkStart))
      : null;

  const parsedRef = parseBibleRef(query, bibleBooks);
  const otBooks = bibleBooks.filter((b) => b.bookNum <= 39);
  const ntBooks = bibleBooks.filter((b) => b.bookNum >= 40);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (pickerRef.current && !pickerRef.current.contains(target)) setPickerOpen(false);
      if (historyRef.current && !historyRef.current.contains(target)) setHistoryOpen(false);
      if (searchRef.current && !searchRef.current.contains(target)) setSearchOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || primaryBibleId === null || parseBibleRef(trimmed, bibleBooks)) {
      setSearchHits([]);
      setSearching(false);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void searchBibleText(primaryBibleId, trimmed, 25)
        .then((rows) => {
          if (active) setSearchHits(rows);
        })
        .catch(() => {
          if (active) setSearchHits([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, primaryBibleId, bibleBooks]);

  const jumpToRef = async (
    bookNum: number,
    chapter: number,
    startVerse?: number,
    endVerse?: number,
    project = true,
  ) => {
    const verses = await selectBibleChapter(bookNum, chapter, startVerse, endVerse);
    if (project && verses.length > 0) {
      await projectBibleFromVerse(startVerse ?? verses[0].verse);
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setSearchOpen(false);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (parsedRef) {
        void jumpToRef(
          parsedRef.bookNum,
          parsedRef.chapter,
          parsedRef.startVerse,
          parsedRef.endVerse,
          true,
        );
        setQuery("");
        setSearchOpen(false);
      } else if (searchHits[0]) {
        const h = searchHits[0];
        void jumpToRef(h.bookNum, h.chapter, h.verse, undefined, true);
        setQuery("");
        setSearchOpen(false);
      }
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col p-3 gap-2.5 overflow-hidden">
      {/* Top Bar: 3-Column Picker, Quick Jump, History, Import */}
      <div className="shrink-0 flex items-center gap-2 flex-wrap sm:flex-nowrap">
        <div ref={pickerRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setPickerOpen((o) => !o)}
            className="h-9 px-3 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <span>
              {currentBook ? `${currentBook.name} ${bibleChapter}` : "Pilih Kitab"}
            </span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {pickerOpen && (
            <div className="absolute left-0 top-10 z-40 w-[min(600px,92vw)] h-[360px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl grid grid-cols-[1.6fr_0.9fr_0.9fr] overflow-hidden">
              {/* Col 1: Books */}
              <div className="overflow-y-auto border-r border-slate-200 dark:border-slate-800 p-2 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  Perjanjian Lama
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {otBooks.map((b) => (
                    <button
                      key={b.bookNum}
                      type="button"
                      title={b.name}
                      onClick={() => void selectBibleChapter(b.bookNum, 1)}
                      className={`h-7 px-1.5 rounded text-[11px] font-semibold truncate cursor-pointer ${
                        b.bookNum === bibleBookNum
                          ? "bg-sky-600 text-white"
                          : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                      }`}
                    >
                      {b.abbr}
                    </button>
                  ))}
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 pt-1">
                  Perjanjian Baru
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {ntBooks.map((b) => (
                    <button
                      key={b.bookNum}
                      type="button"
                      title={b.name}
                      onClick={() => void selectBibleChapter(b.bookNum, 1)}
                      className={`h-7 px-1.5 rounded text-[11px] font-semibold truncate cursor-pointer ${
                        b.bookNum === bibleBookNum
                          ? "bg-sky-600 text-white"
                          : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                      }`}
                    >
                      {b.abbr}
                    </button>
                  ))}
                </div>
              </div>

              {/* Col 2: Chapters */}
              <div className="overflow-y-auto border-r border-slate-200 dark:border-slate-800 p-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 mb-1.5">
                  Pasal
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {Array.from({ length: currentBook?.chapterCount ?? 0 }, (_, i) => i + 1).map(
                    (ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => void selectBibleChapter(bibleBookNum, ch)}
                        className={`h-7 rounded text-[11px] font-semibold cursor-pointer ${
                          ch === bibleChapter
                            ? "bg-sky-600 text-white"
                            : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        {ch}
                      </button>
                    ),
                  )}
                </div>
              </div>

              {/* Col 3: Verses */}
              <div className="overflow-y-auto p-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 mb-1.5">
                  Ayat
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {bibleChapterVerses.map((v) => (
                    <button
                      key={v.verse}
                      type="button"
                      onClick={() => {
                        void projectBibleFromVerse(v.verse);
                        setPickerOpen(false);
                      }}
                      className={`h-7 rounded text-[11px] font-semibold cursor-pointer ${
                        isBibleLive && activeBibleChunkStart === v.verse
                          ? "bg-sky-600 text-white"
                          : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                      }`}
                    >
                      {v.verse}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Quick Reference / Keyword Search */}
        <div ref={searchRef} className="relative flex-1 min-w-[160px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setSearchOpen(true);
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder="Referensi (Yoh 3:16) atau kata... [Ctrl+/]"
            className="sc-input w-full h-9 pl-8 pr-7 text-[13px]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {searchOpen && query.trim().length > 0 && (
            <div className="absolute left-0 right-0 top-10 z-30 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
              {parsedRef ? (
                <button
                  type="button"
                  onClick={() => {
                    void jumpToRef(
                      parsedRef.bookNum,
                      parsedRef.chapter,
                      parsedRef.startVerse,
                      parsedRef.endVerse,
                      true,
                    );
                    setQuery("");
                    setSearchOpen(false);
                  }}
                  className="w-full px-3 py-2.5 text-left text-xs hover:bg-sky-500/15 flex items-center justify-between cursor-pointer"
                >
                  <span className="font-semibold text-sky-600 dark:text-sky-400">
                    Lompat ke{" "}
                    {bibleBooks.find((b) => b.bookNum === parsedRef.bookNum)?.name}{" "}
                    {parsedRef.chapter}
                    {parsedRef.startVerse
                      ? `:${parsedRef.startVerse}${
                          parsedRef.endVerse && parsedRef.endVerse > parsedRef.startVerse
                            ? `-${parsedRef.endVerse}`
                            : ""
                        }`
                      : ""}
                  </span>
                  <span className="text-[10px] text-slate-400">Enter ↵</span>
                </button>
              ) : searching ? (
                <div className="px-3 py-3 text-xs text-slate-500">Mencari ayat...</div>
              ) : searchHits.length === 0 ? (
                <div className="px-3 py-3 text-xs text-slate-500">
                  Tidak ada ayat yang cocok.
                </div>
              ) : (
                searchHits.map((h, i) => (
                  <button
                    key={`${h.bookNum}-${h.chapter}-${h.verse}-${i}`}
                    type="button"
                    onClick={() => {
                      void jumpToRef(h.bookNum, h.chapter, h.verse, undefined, true);
                      setQuery("");
                      setSearchOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left text-xs hover:bg-sky-500/10 border-b last:border-b-0 border-slate-100 dark:border-slate-800 cursor-pointer"
                  >
                    <div className="font-semibold text-sky-600 dark:text-sky-400">
                      {h.bookName} {h.chapter}:{h.verse}
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 line-clamp-2 leading-snug">
                      {h.text}
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* History */}
        <div ref={historyRef} className="relative shrink-0">
          <button
            type="button"
            disabled={bibleHistory.length === 0}
            onClick={() => setHistoryOpen((o) => !o)}
            title="Riwayat ayat"
            className="h-9 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            {bibleHistory.length > 0 && (
              <span className="text-[10px] font-bold">{bibleHistory.length}</span>
            )}
          </button>

          {historyOpen && (
            <div className="absolute right-0 top-10 z-30 w-56 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900 p-1">
              {bibleHistory.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    const startV = Number(item.label.split(":")[1]?.split("-")[0] ?? 1);
                    void jumpToRef(item.bookNum, item.chapter, startV, item.endVerse, true);
                    setHistoryOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Import / Manage Versions */}
        <button
          type="button"
          onClick={() => setImportOpen(true)}
          title="Import / kelola versi Alkitab"
          className="h-9 px-2.5 shrink-0 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Import</span>
        </button>
      </div>

      {/* Controls Strip: Version, Verses per slide, Range */}
      <div className="shrink-0 flex items-center gap-2 flex-wrap text-xs">
        <select
          value={primaryBibleId ?? ""}
          onChange={(e) => void setPrimaryBible(Number(e.target.value))}
          aria-label="Versi Alkitab utama"
          className="h-8 px-2 rounded-md border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950"
        >
          {bibleVersions.map((v) => (
            <option key={v.id} value={v.id}>
              {v.code}
            </option>
          ))}
        </select>

        {bilingual && bibleVersions.length > 1 && (
          <select
            value={secondaryBibleId ?? ""}
            onChange={(e) =>
              void setSecondaryBible(e.target.value ? Number(e.target.value) : null)
            }
            aria-label="Versi Alkitab kedua"
            className="h-8 px-2 rounded-md border border-sky-500/50 bg-sky-500/5 dark:bg-slate-950"
          >
            <option value="">Kedua: Nonaktif</option>
            {bibleVersions
              .filter((v) => v.id !== primaryBibleId)
              .map((v) => (
                <option key={v.id} value={v.id}>
                  + {v.code}
                </option>
              ))}
          </select>
        )}

        <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
          Tampil:
          <select
            value={versesPerSlide}
            onChange={(e) => void setVersesPerSlide(Number(e.target.value))}
            className="h-8 px-2 rounded-md border border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} ayat
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
          <span>Ayat</span>
          <select
            value={bibleRangeStart}
            onChange={(e) => void setBibleRange(Number(e.target.value), effEnd)}
            aria-label="Ayat mulai"
            className="h-8 px-1.5 rounded-md border border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {bibleChapterVerses.map((v) => (
              <option key={v.verse} value={v.verse}>
                {v.verse}
              </option>
            ))}
          </select>
          <span>–</span>
          <select
            value={effEnd}
            onChange={(e) => void setBibleRange(bibleRangeStart, Number(e.target.value))}
            aria-label="Ayat akhir"
            className="h-8 px-1.5 rounded-md border border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {bibleChapterVerses
              .filter((v) => v.verse >= bibleRangeStart)
              .map((v) => (
                <option key={v.verse} value={v.verse}>
                  {v.verse}
                </option>
              ))}
          </select>
          {(bibleRangeStart > 1 || effEnd < maxVerse) && (
            <button
              type="button"
              onClick={() => void setBibleRange(1, maxVerse)}
              className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline ml-1 cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Compact Verse Number Strip */}
      <div className="shrink-0 flex flex-wrap gap-1 max-h-[76px] overflow-y-auto py-0.5">
        {bibleChapterVerses.map((v) => {
          const inProjected =
            isBibleLive &&
            activeBibleChunkStart !== null &&
            activeEnd !== null &&
            v.verse >= activeBibleChunkStart &&
            v.verse <= activeEnd;
          const inRange = v.verse >= bibleRangeStart && v.verse <= effEnd;
          return (
            <button
              key={v.verse}
              type="button"
              onClick={() => void projectBibleFromVerse(v.verse)}
              className={`h-6 min-w-7 px-1.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                inProjected
                  ? "bg-sky-600 text-white"
                  : inRange
                    ? "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    : "bg-slate-100/40 text-slate-400 dark:bg-slate-900 dark:text-slate-600"
              }`}
            >
              {v.verse}
            </button>
          );
        })}
      </div>

      {/* Scrollable Verse Reader */}
      <div className="flex-1 min-h-0 overflow-y-auto rounded-lg border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
        {bibleChapterVerses.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Data ayat tidak tersedia.
          </div>
        ) : (
          bibleChapterVerses.map((v) => {
            const inProjected =
              isBibleLive &&
              activeBibleChunkStart !== null &&
              activeEnd !== null &&
              v.verse >= activeBibleChunkStart &&
              v.verse <= activeEnd;
            return (
              <button
                key={v.verse}
                type="button"
                onClick={() => void projectBibleFromVerse(v.verse)}
                className={`w-full text-left px-3 py-2.5 flex gap-2.5 transition cursor-pointer ${
                  inProjected
                    ? "bg-sky-500/15"
                    : "hover:bg-slate-50 dark:hover:bg-slate-800/60"
                }`}
              >
                <span
                  className={`shrink-0 w-6 text-right text-xs font-bold pt-0.5 tabular-nums ${
                    inProjected ? "text-sky-600 dark:text-sky-400" : "text-slate-400"
                  }`}
                >
                  {v.verse}
                </span>
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="text-[13px] leading-relaxed text-[var(--text-primary)]">
                    {v.text}
                  </p>
                  {bilingual && v.secondaryText && (
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {v.secondaryText}
                    </p>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>

      {importOpen && <BibleImportModal onClose={() => setImportOpen(false)} />}
    </div>
  );
}
