import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BookOpen, Plus, Save, Trash2 } from "lucide-react";
import { deleteOutline, listOutlines, saveOutline } from "../../lib/ipc";
import { type DetectedBibleRef, splitMarkdownSlides } from "../../lib/markdownSlides";
import { STARTER_OUTLINE_MARKDOWN, useProjectionStore } from "../../stores/projectionStore";
import type { SermonOutline, SlideContent } from "../../types";

export function OutlinePanel() {
  const {
    projection,
    bibleBooks,
    outlineDraft,
    setOutlineDraft,
    selectBibleChapter,
    projectBibleFromVerse,
    projectSlide,
    setSequenceNav,
  } = useProjectionStore();

  const [outlines, setOutlines] = useState<SermonOutline[]>([]);
  const { id: selectedId, title, markdown } = outlineDraft;
  const [activeSlideIdx, setActiveSlideIdx] = useState<number | null>(null);
  const [jumpedFromIdx, setJumpedFromIdx] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const slides = useMemo(() => splitMarkdownSlides(markdown, bibleBooks), [markdown, bibleBooks]);

  useEffect(() => {
    void listOutlines()
      .then((rows) => {
        setOutlines(rows);
        if (selectedId === null && markdown === STARTER_OUTLINE_MARKDOWN && rows[0]) {
          setOutlineDraft({
            id: rows[0].id,
            title: rows[0].title,
            markdown: rows[0].markdownContent,
          });
        }
      })
      .catch(() => {});
  }, []);

  const toSlideContent = (idx: number): SlideContent | null => {
    const s = slides[idx];
    if (!s) return null;
    return {
      badge: `${title.trim() || "OUTLINE"} · ${idx + 1}/${slides.length}`,
      title: s.title,
      body: s.body || null,
      footer: title.trim() || null,
      align: s.body ? "left" : "center",
    };
  };

  const projectOutlineIndex = async (idx: number) => {
    const cur = toSlideContent(idx);
    if (!cur) return;
    const next = toSlideContent(idx + 1);
    setActiveSlideIdx(idx);
    setJumpedFromIdx(null);
    setSequenceNav("outline", {
      currentIndex: idx,
      total: slides.length,
      onStep: (n) => void projectOutlineIndex(n),
    });
    await projectSlide("outline", cur, next);
  };

  const handleSelectOutline = (val: string) => {
    setNotice(null);
    setConfirmDelete(false);
    if (val === "new") {
      setOutlineDraft({ id: null, title: "Poin Khotbah Baru", markdown: STARTER_OUTLINE_MARKDOWN });
      setActiveSlideIdx(null);
      return;
    }
    const found = outlines.find((o) => String(o.id) === val);
    if (!found) return;
    setOutlineDraft({ id: found.id, title: found.title, markdown: found.markdownContent });
    setActiveSlideIdx(null);
  };

  const handleSave = async () => {
    if (!title.trim()) {
      setNotice("Judul poin khotbah wajib diisi.");
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const saved = await saveOutline({
        id: selectedId,
        title: title.trim(),
        markdownContent: markdown,
      });
      const updated = await listOutlines();
      setOutlines(updated);
      setOutlineDraft({ id: saved.id });
      setNotice("Tersimpan.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (selectedId === null) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    try {
      await deleteOutline(selectedId);
      const updated = await listOutlines();
      setOutlines(updated);
      setConfirmDelete(false);
      if (updated[0]) {
        setOutlineDraft({
          id: updated[0].id,
          title: updated[0].title,
          markdown: updated[0].markdownContent,
        });
      } else {
        setOutlineDraft({
          id: null,
          title: "Poin Khotbah Baru",
          markdown: STARTER_OUTLINE_MARKDOWN,
        });
      }
      setActiveSlideIdx(null);
      setSequenceNav("outline", null);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleJumpBibleRef = async (slideIdx: number, detected: DetectedBibleRef) => {
    setJumpedFromIdx(slideIdx);
    const { bookNum, chapter, startVerse, endVerse } = detected.ref;
    const verses = await selectBibleChapter(bookNum, chapter, startVerse, endVerse);
    if (verses.length > 0) {
      await projectBibleFromVerse(startVerse ?? verses[0].verse);
    }
  };

  const showReturnBanner =
    jumpedFromIdx !== null &&
    projection.activeView === "bible" &&
    projection.screenMode === "live";

  return (
    <div className="flex-1 min-h-0 flex flex-col p-3 gap-2.5 overflow-hidden">
      {/* Top Toolbar */}
      <div className="shrink-0 flex items-center gap-2 flex-wrap sm:flex-nowrap">
        <select
          value={selectedId === null ? "new" : String(selectedId)}
          onChange={(e) => handleSelectOutline(e.target.value)}
          aria-label="Pilih poin khotbah tersimpan"
          className="h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs min-w-[160px] max-w-[230px] dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="new">(Draf Baru)</option>
          {outlines.map((o) => (
            <option key={o.id} value={String(o.id)}>
              {o.title}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => handleSelectOutline("new")}
          title="Buat poin khotbah baru"
          className="h-9 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Baru
        </button>

        <div className="flex-1" />

        {notice && (
          <span className="text-[11px] text-sky-600 dark:text-sky-400 truncate max-w-[160px]">
            {notice}
          </span>
        )}

        {selectedId !== null && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleDelete()}
            className={`h-9 px-2.5 rounded-md text-xs font-semibold flex items-center gap-1 cursor-pointer ${
              confirmDelete
                ? "bg-red-600 text-white hover:bg-red-700"
                : "border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10"
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {confirmDelete ? "Yakin?" : ""}
          </button>
        )}

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="h-9 px-3 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          Simpan
        </button>
      </div>

      {showReturnBanner && (
        <button
          type="button"
          onClick={() => void projectOutlineIndex(jumpedFromIdx)}
          className="shrink-0 h-8 px-3 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-300 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-amber-500/25 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Kembali ke Outline (Slide {jumpedFromIdx + 1})
        </button>
      )}

      {/* Split Editor & Slide Cards */}
      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-2 gap-3 overflow-hidden">
        {/* Markdown Editor */}
        <div className="min-h-0 flex flex-col gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setOutlineDraft({ title: e.target.value })}
            placeholder="Judul khotbah / outline..."
            className="sc-input shrink-0 h-9 px-3 text-[13px] font-semibold"
          />
          <textarea
            value={markdown}
            onChange={(e) => setOutlineDraft({ markdown: e.target.value })}
            placeholder="Pisahkan slide dengan # Heading atau --- ..."
            className="sc-input flex-1 min-h-[140px] p-3 text-xs font-mono leading-relaxed resize-none"
          />
          <p className="shrink-0 text-[10px] text-slate-500 dark:text-slate-400">
            Gunakan <code># Judul</code>, <code>- poin</code>, atau <code>---</code> untuk pecah
            slide. Referensi ayat (mis. <code>Yoh 3:16</code>) terdeteksi otomatis.
          </p>
        </div>

        {/* Parsed Slide Cards */}
        <div className="min-h-0 overflow-y-auto space-y-2 pr-0.5">
          {slides.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
              Tulis poin khotbah di editor untuk menghasilkan slide.
            </div>
          ) : (
            slides.map((slide) => {
              const isLive =
                projection.activeView === "outline" &&
                projection.screenMode === "live" &&
                activeSlideIdx === slide.index;
              return (
                <div
                  key={slide.index}
                  className={`rounded-lg border p-3.5 space-y-2 transition ${
                    isLive
                      ? "border-sky-500 bg-sky-500/10"
                      : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void projectOutlineIndex(slide.index)}
                    className="w-full text-left space-y-1 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                        Slide {slide.index + 1}
                      </span>
                      {isLive && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-600 text-white">
                          Tayang
                        </span>
                      )}
                    </div>
                    {slide.title && (
                      <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                        {slide.title}
                      </div>
                    )}
                    {slide.body && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                        {slide.body}
                      </p>
                    )}
                  </button>

                  {slide.refs.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                      {slide.refs.map((r) => (
                        <button
                          key={r.label}
                          type="button"
                          onClick={() => void handleJumpBibleRef(slide.index, r)}
                          className="h-6 px-2 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold flex items-center gap-1 hover:bg-emerald-500/25 cursor-pointer"
                        >
                          <BookOpen className="w-3 h-3" />
                          {r.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
