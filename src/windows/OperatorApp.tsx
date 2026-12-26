import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CloudDownload,
  Eye,
  EyeOff,
  FileText,
  Layers,
  Mic2,
  Monitor,
  MonitorOff,
  Moon,
  Music,
  Radio,
  RefreshCw,
  Send,
  Settings,
  Sun,
  Trash2,
  Tv,
  X,
} from "lucide-react";
import { BrandLogo } from "../components/BrandLogo";
import { ProjectionCanvas } from "../components/ProjectionCanvas";
import { BiblePanel } from "../modules/bible/BiblePanel";
import { HymnsPanel } from "../modules/hymns/HymnsPanel";
import { LineupPanel } from "../modules/lineup/LineupPanel";
import { OutlinePanel } from "../modules/outline/OutlinePanel";
import { SettingsDrawer } from "../modules/settings/SettingsDrawer";
import { SlidesPanel } from "../modules/slides/SlidesPanel";
import { UpdateSyncModal } from "../modules/sync/UpdateSyncModal";
import { useProjectionStore } from "../stores/projectionStore";
import type { OperatorTab, ViewKind } from "../types";

const NAV_ITEMS: Array<{
  id: OperatorTab;
  shortLabel: string;
  fullTitle: string;
  icon: typeof Music;
}> = [
  { id: "worship_hymns", shortLabel: "Pujian", fullTitle: "Pujian Ibadah", icon: Music },
  { id: "sermon_hymns", shortLabel: "Khotbah", fullTitle: "Pujian Khotbah", icon: Mic2 },
  { id: "bible", shortLabel: "Alkitab", fullTitle: "Alkitab", icon: BookOpen },
  { id: "outline", shortLabel: "Outline", fullTitle: "Poin Khotbah", icon: FileText },
  { id: "slides", shortLabel: "Slide", fullTitle: "Slide & Media", icon: Layers },
  { id: "lineup", shortLabel: "Jadwal", fullTitle: "Jadwal Ibadah", icon: CalendarDays },
];

const VIEW_BUTTONS: Array<{ id: ViewKind; label: string }> = [
  { id: "hymns", label: "Pujian" },
  { id: "sermon", label: "Khotbah" },
  { id: "bible", label: "Alkitab" },
  { id: "outline", label: "Outline" },
  { id: "slides", label: "Slide" },
];

export function OperatorApp() {
  const {
    projection,
    displayStatus,
    monitors,
    dbStats,
    theme,
    bilingual,
    viewSnapshots,
    hymnLists,
    activeHymnCursor,
    bibleChapterVerses,
    bibleRangeStart,
    bibleRangeEnd,
    versesPerSlide,
    activeBibleChunkStart,
    sequenceNav,
    sermonForm,
    setSermonForm,
    clearSermonForm,
    error,
    hydrate,
    refreshMonitors,
    projectSlide,
    setScreenMode,
    setActiveView,
    openDisplayWindow,
    closeDisplayWindow,
    toggleTheme,
    toggleBilingual,
    stepActiveSlide,
    clearError,
  } = useProjectionStore();

  const [activeTab, setActiveTab] = useState<OperatorTab>("worship_hymns");
  const [selectedMonitor, setSelectedMonitor] = useState<string>("auto");
  const [showPreview, setShowPreview] = useState(true);
  const [previewHeight, setPreviewHeight] = useState(216);
  const [sermonCardOpen, setSermonCardOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);

  const {
    title: sermonTitle,
    titleTrans: sermonTitleTrans,
    showSubtitle,
    subtitle: sermonSubtitle,
    subtitleTrans: sermonSubtitleTrans,
    showFooter,
    footer: sermonFooter,
  } = sermonForm;

  const dragStartRef = useRef<{ y: number; h: number } | null>(null);
  const bibleSearchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void hydrate().then((fn) => {
      cleanup = fn;
    });
    return () => cleanup?.();
  }, [hydrate]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "/") {
        e.preventDefault();
        setActiveTab("bible");
        window.requestAnimationFrame(() => bibleSearchRef.current?.focus());
        return;
      }
      const tag = (document.activeElement?.tagName ?? "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        void stepActiveSlide(-1);
      } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        void stepActiveSlide(1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [stepActiveSlide]);

  const parsedMonitorIdx = selectedMonitor === "auto" ? null : Number(selectedMonitor);

  const activeHymn =
    projection.activeView === "hymns" && activeHymnCursor
      ? hymnLists[activeHymnCursor.listKey].find((h) => h.id === activeHymnCursor.hymnId) ?? null
      : null;
  const bibleMaxV =
    bibleChapterVerses.length > 0
      ? bibleChapterVerses[bibleChapterVerses.length - 1].verse
      : 0;
  const bibleEffEnd = bibleRangeEnd > 0 ? Math.min(bibleRangeEnd, bibleMaxV) : bibleMaxV;
  const isBibleActive = projection.activeView === "bible" && activeBibleChunkStart !== null;
  const activeSeq =
    projection.activeView === "outline" || projection.activeView === "slides"
      ? sequenceNav[projection.activeView] ?? null
      : null;
  const canPrev =
    (activeHymn !== null && (activeHymnCursor?.slideIndex ?? 0) > 0) ||
    (isBibleActive && activeBibleChunkStart > bibleRangeStart) ||
    (activeSeq !== null && activeSeq.currentIndex > 0);
  const canNext =
    (activeHymn !== null && (activeHymnCursor?.slideIndex ?? 0) < activeHymn.sections.length) ||
    (isBibleActive && activeBibleChunkStart + versesPerSlide <= bibleEffEnd) ||
    (activeSeq !== null && activeSeq.currentIndex < activeSeq.total - 1);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    dragStartRef.current = { y: e.clientY, h: previewHeight };
    const onMove = (ev: MouseEvent) => {
      if (!dragStartRef.current) return;
      const next = Math.max(
        130,
        Math.min(460, dragStartRef.current.h + (ev.clientY - dragStartRef.current.y)),
      );
      setPreviewHeight(next);
    };
    const onUp = () => {
      dragStartRef.current = null;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleProjectSermonTitle = () => {
    const title = sermonTitle.trim();
    if (!title) return;
    const secondaryParts: string[] = [];
    if (bilingual && sermonTitleTrans.trim()) secondaryParts.push(sermonTitleTrans.trim());
    if (bilingual && showSubtitle && sermonSubtitleTrans.trim()) {
      secondaryParts.push(sermonSubtitleTrans.trim());
    }
    void projectSlide(
      "sermon",
      {
        badge: "JUDUL KHOTBAH",
        title,
        subtitle: showSubtitle && sermonSubtitle.trim() ? sermonSubtitle.trim() : null,
        secondaryBody: secondaryParts.length > 0 ? secondaryParts.join("\n") : null,
        footer: showFooter && sermonFooter.trim() ? sermonFooter.trim() : null,
      },
      null,
    );
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab)!;

  const statusPill =
    projection.screenMode === "blank"
      ? {
          label: "LAYAR HITAM",
          cls: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/35",
          dot: "bg-red-500",
          pulse: false,
        }
      : projection.screenMode === "standby"
        ? {
            label: "STANDBY",
            cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35",
            dot: "bg-amber-500",
            pulse: false,
          }
        : displayStatus.projectorOpen
          ? {
              label: "ON AIR",
              cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40",
              dot: "bg-emerald-500",
              pulse: true,
            }
          : {
              label: "PREVIEW",
              cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35",
              dot: "bg-sky-500",
              pulse: false,
            };

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Zone 1: Left Icon Rail */}
      <aside
        aria-label="Navigasi Utama"
        className="w-[74px] shrink-0 flex flex-col items-center border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] py-3 gap-3 select-none"
      >
        <div className="pb-2 border-b border-[var(--border-subtle)] w-full flex justify-center">
          <BrandLogo size={38} />
        </div>

        <nav
          aria-label="Modul Presentasi"
          className="flex-1 w-full flex flex-col items-center gap-1 px-1.5 overflow-y-auto"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const badgeCount =
              item.id === "worship_hymns"
                ? hymnLists.worship.length
                : item.id === "sermon_hymns"
                  ? hymnLists.sermon.length
                  : 0;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => setActiveTab(item.id)}
                className={`relative w-full py-2 rounded-lg flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                  isActive
                    ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-sky-500"
                  />
                )}
                <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                <span className="text-[10px] font-semibold leading-none">{item.shortLabel}</span>
                {badgeCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-amber-500 text-zinc-950 text-[9px] font-bold flex items-center justify-center tabular-nums">
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="w-full pt-2 border-t border-[var(--border-subtle)] flex flex-col items-center gap-1 px-1.5">
          <button
            type="button"
            onClick={() => setUpdateOpen(true)}
            aria-label="Update dan sinkronisasi"
            className="w-full py-2 rounded-lg flex flex-col items-center gap-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <CloudDownload className="w-[18px] h-[18px]" aria-hidden="true" />
            <span className="text-[10px] font-semibold leading-none">Update</span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Pengaturan & tema proyektor"
            className="w-full py-2 rounded-lg flex flex-col items-center gap-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <Settings className="w-[18px] h-[18px]" aria-hidden="true" />
            <span className="text-[10px] font-semibold leading-none">Atur</span>
          </button>
          <button
            type="button"
            onClick={() => void toggleTheme()}
            aria-label={theme === "dark" ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
            className="w-full py-2 rounded-lg flex flex-col items-center gap-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            {theme === "dark" ? (
              <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
            ) : (
              <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
            )}
            <span className="text-[10px] font-semibold leading-none">
              {theme === "dark" ? "Terang" : "Gelap"}
            </span>
          </button>
        </div>
      </aside>

      {/* Zone 2 + Zone 3 Container */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Top Broadcast Utility Bar */}
        <header className="shrink-0 h-14 px-4 flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="min-w-0 leading-tight">
            <h1 className="font-bold text-[15px] tracking-tight truncate">{activeNav.fullTitle}</h1>
            <p className="text-[11px] text-[var(--text-secondary)] truncate tabular-nums">
              {dbStats
                ? `SermonCast · ${dbStats.hymnsCount} Pujian · ${dbStats.versesCount.toLocaleString("id-ID")} Ayat`
                : "SermonCast · Mode Pratinjau UI"}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-1.5">
              <select
                value={selectedMonitor}
                onChange={(e) => setSelectedMonitor(e.target.value)}
                aria-label="Pilih monitor target"
                className="sc-input h-9 px-2.5 text-xs"
              >
                <option value="auto">Monitor: Otomatis</option>
                {monitors.map((m) => (
                  <option key={m.index} value={String(m.index)}>
                    {m.name} ({m.width}×{m.height}){m.isPrimary ? " ★" : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void refreshMonitors()}
                aria-label="Muat ulang daftar monitor"
                className="sc-btn-secondary h-9 w-9 flex items-center justify-center cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              aria-pressed={displayStatus.projectorOpen}
              onClick={() =>
                displayStatus.projectorOpen
                  ? void closeDisplayWindow("projector")
                  : void openDisplayWindow("projector", parsedMonitorIdx)
              }
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                displayStatus.projectorOpen
                  ? "bg-emerald-600 text-white hover:bg-emerald-700"
                  : "bg-sky-600 text-white hover:bg-sky-700"
              }`}
            >
              {displayStatus.projectorOpen ? (
                <MonitorOff className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{displayStatus.projectorOpen ? "Tutup Proyektor" : "Proyektor"}</span>
            </button>

            <button
              type="button"
              aria-pressed={displayStatus.stageOpen}
              onClick={() =>
                displayStatus.stageOpen
                  ? void closeDisplayWindow("stage")
                  : void openDisplayWindow("stage", null)
              }
              className={`h-9 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition cursor-pointer ${
                displayStatus.stageOpen
                  ? "border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                  : "sc-btn-secondary"
              }`}
            >
              <Tv className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{displayStatus.stageOpen ? "Tutup Stage" : "Stage"}</span>
            </button>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="shrink-0 px-4 py-2 bg-red-500/15 border-b border-red-500/35 text-red-700 dark:text-red-300 text-xs flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {error}
            </span>
            <button
              type="button"
              onClick={clearError}
              aria-label="Tutup pesan error"
              className="p-0.5 rounded hover:bg-red-500/20 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Workspace Split: Zone 2 Center + Zone 3 Right Live Output Dock */}
        <div className="flex-1 min-h-0 p-3 flex flex-col lg:flex-row gap-3 overflow-hidden">
          {/* Zone 2: Center Module Workspace */}
          <main className="flex-1 min-w-0 min-h-0 sc-card flex flex-col overflow-hidden">
            {activeTab === "worship_hymns" ? (
              <HymnsPanel listKey="worship" />
            ) : activeTab === "sermon_hymns" ? (
              <HymnsPanel listKey="sermon" />
            ) : activeTab === "bible" ? (
              <BiblePanel searchInputRef={bibleSearchRef} />
            ) : activeTab === "outline" ? (
              <OutlinePanel />
            ) : activeTab === "slides" ? (
              <SlidesPanel />
            ) : (
              <LineupPanel />
            )}
          </main>

          {/* Zone 3: Right Live Output Dock */}
          <aside
            aria-label="Output Langsung"
            className="w-full lg:w-[360px] xl:w-[410px] shrink-0 min-h-0 flex flex-col gap-3 overflow-y-auto"
          >
            {/* ON AIR Preview Card */}
            <section className="shrink-0 sc-card overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider border ${statusPill.cls}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full ${statusPill.dot} ${
                        statusPill.pulse ? "animate-pulse live-pulse" : ""
                      }`}
                    />
                    {statusPill.label}
                  </span>
                  {!displayStatus.projectorOpen && (
                    <span className="text-[11px] text-[var(--text-secondary)] truncate flex items-center gap-1">
                      <Radio className="w-3 h-3" aria-hidden="true" />
                      Proyektor mati
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  aria-expanded={showPreview}
                  onClick={() => setShowPreview((v) => !v)}
                  className="text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {showPreview ? (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{showPreview ? "Sembunyi" : "Tampil"}</span>
                </button>
              </div>

              {showPreview && (
                <>
                  <div
                    className="bg-black flex items-center justify-center p-2 overflow-hidden"
                    style={{ height: previewHeight }}
                  >
                    <div className="h-full max-w-full aspect-video rounded overflow-hidden ring-1 ring-white/15">
                      <ProjectionCanvas state={projection} />
                    </div>
                  </div>
                  <div
                    onMouseDown={startResize}
                    title="Tarik untuk mengubah tinggi preview"
                    className="h-2 bg-[var(--bg-elevated)] border-y border-[var(--border-subtle)] hover:bg-sky-500/25 cursor-row-resize flex items-center justify-center"
                  >
                    <span className="w-9 h-0.5 rounded-full bg-[var(--border-strong)]" />
                  </div>
                </>
              )}

              <div className="p-3 space-y-2.5">
                {/* View Switcher */}
                <div className="grid grid-cols-5 gap-1">
                  {VIEW_BUTTONS.map((btn) => {
                    const hasSnapshot = Boolean(viewSnapshots[btn.id]);
                    const active =
                      projection.activeView === btn.id && projection.screenMode === "live";
                    return (
                      <button
                        key={btn.id}
                        type="button"
                        disabled={!hasSnapshot}
                        aria-pressed={active}
                        onClick={() => void setActiveView(btn.id)}
                        className={`h-8 rounded-md text-[11px] font-semibold transition ${
                          active
                            ? "bg-sky-600 text-white cursor-pointer"
                            : hasSnapshot
                              ? "bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                              : "bg-[var(--bg-elevated)]/50 text-[var(--text-muted)] cursor-not-allowed opacity-60"
                        }`}
                      >
                        {btn.label}
                      </button>
                    );
                  })}
                </div>

                {/* Transport & Screen Power */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!canPrev}
                    onClick={() => void stepActiveSlide(-1)}
                    className="sc-btn-secondary h-9 px-2.5 text-xs font-semibold flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={!canNext}
                    onClick={() => void stepActiveSlide(1)}
                    className="sc-btn-secondary h-9 px-2.5 text-xs font-semibold flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <div className="flex-1" />
                  <button
                    type="button"
                    aria-pressed={projection.screenMode === "blank"}
                    onClick={() => void setScreenMode("blank")}
                    className={`h-9 px-2.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                      projection.screenMode === "blank"
                        ? "bg-red-600 border-red-600 text-white"
                        : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-red-500/15 hover:border-red-500/40"
                    }`}
                  >
                    Hitam
                  </button>
                  <button
                    type="button"
                    aria-pressed={projection.screenMode === "standby"}
                    onClick={() => void setScreenMode("standby")}
                    className={`h-9 px-2.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                      projection.screenMode === "standby"
                        ? "bg-amber-500 border-amber-500 text-zinc-950"
                        : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-amber-500/15 hover:border-amber-500/40"
                    }`}
                  >
                    Standby
                  </button>
                </div>
              </div>
            </section>

            {/* Collapsible Persistent Sermon Title Card */}
            <section className="shrink-0 sc-card overflow-hidden">
              <button
                type="button"
                aria-expanded={sermonCardOpen}
                onClick={() => setSermonCardOpen((o) => !o)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-elevated)] transition cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-[13px]">Judul Khotbah</span>
                  {!sermonCardOpen && sermonTitle.trim() && (
                    <span className="truncate text-[11px] text-[var(--text-secondary)]">
                      — {sermonTitle.trim()}
                    </span>
                  )}
                </div>
                {sermonCardOpen ? (
                  <ChevronUp className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
                )}
              </button>

              {sermonCardOpen && (
                <div className="px-3.5 pb-3.5 pt-2 border-t border-[var(--border-subtle)] space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                    <div className="flex items-center gap-3 flex-wrap">
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={bilingual}
                          onChange={() => void toggleBilingual()}
                        />
                        Bilingual
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={showSubtitle}
                          onChange={(e) => setSermonForm({ showSubtitle: e.target.checked })}
                        />
                        Subjudul
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={showFooter}
                          onChange={(e) => setSermonForm({ showFooter: e.target.checked })}
                        />
                        Footer
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={clearSermonForm}
                      aria-label="Bersihkan form judul khotbah"
                      className="p-1 rounded hover:bg-red-500/15 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="space-y-2">
                    <input
                      type="text"
                      value={sermonTitle}
                      onChange={(e) => setSermonForm({ title: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleProjectSermonTitle();
                      }}
                      aria-label="Judul khotbah"
                      placeholder="Judul khotbah..."
                      className="sc-input w-full h-9 px-3 text-[13px]"
                    />
                    {bilingual && (
                      <input
                        type="text"
                        value={sermonTitleTrans}
                        onChange={(e) => setSermonForm({ titleTrans: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleProjectSermonTitle();
                        }}
                        aria-label="Terjemahan judul khotbah"
                        placeholder="Terjemahan judul..."
                        className="sc-input w-full h-9 px-3 text-[13px]"
                      />
                    )}
                    {showSubtitle && (
                      <>
                        <input
                          type="text"
                          value={sermonSubtitle}
                          onChange={(e) => setSermonForm({ subtitle: e.target.value })}
                          aria-label="Subjudul atau ayat tema"
                          placeholder="Subjudul / ayat tema..."
                          className="sc-input w-full h-9 px-3 text-[13px]"
                        />
                        {bilingual && (
                          <input
                            type="text"
                            value={sermonSubtitleTrans}
                            onChange={(e) => setSermonForm({ subtitleTrans: e.target.value })}
                            aria-label="Terjemahan subjudul"
                            placeholder="Terjemahan subjudul..."
                            className="sc-input w-full h-9 px-3 text-[13px]"
                          />
                        )}
                      </>
                    )}
                    {showFooter && (
                      <input
                        type="text"
                        value={sermonFooter}
                        onChange={(e) => setSermonForm({ footer: e.target.value })}
                        aria-label="Footer slide"
                        placeholder="Footer (mis. Kebaktian Sabat)..."
                        className="sc-input w-full h-9 px-3 text-[13px]"
                      />
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleProjectSermonTitle}
                    disabled={!sermonTitle.trim()}
                    className="w-full h-9 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    Tayangkan Judul
                  </button>
                </div>
              )}
            </section>
          </aside>
        </div>
      </div>

      {settingsOpen && <SettingsDrawer onClose={() => setSettingsOpen(false)} />}
      {updateOpen && <UpdateSyncModal onClose={() => setUpdateOpen(false)} />}
    </div>
  );
}
