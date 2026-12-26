import { create } from "zustand";
import { parseBibleRef } from "../lib/bibleRef";
import {
  DEFAULT_PROJECTION,
  closeDisplay,
  fetchDbStats,
  fetchDisplayStatus,
  fetchMonitors,
  fetchProjectionState,
  fetchSetting,
  getBibleChapter,
  getHymn,
  listBibleBooks,
  listBibleVersions,
  onDisplayStatus,
  onProjectionUpdate,
  openDisplay,
  pushProjectionState,
  saveSetting,
  searchHymns,
} from "../lib/ipc";
import type {
  ActiveHymnCursor,
  BibleBook,
  BibleHistoryItem,
  BibleVerse,
  BibleVersion,
  DbStats,
  DisplayKind,
  DisplayStatus,
  HymnDetail,
  HymnListKey,
  LineupPayload,
  MonitorInfo,
  OutlineDraftState,
  ProjectionState,
  ProjectorTheme,
  ScreenMode,
  SermonFormState,
  SlideContent,
  ThemeMode,
  ViewKind,
} from "../types";

export interface ThemePreset {
  id: string;
  name: string;
  theme: ProjectorTheme;
}

export const DEFAULT_PROJECTOR_THEME: ProjectorTheme = {
  bgKind: "gradient",
  bgValue: "linear-gradient(145deg, #0b192c 0%, #102a43 55%, #0f172a 100%)",
  textColor: "#f8fafc",
  accentColor: "#7dd3fc",
  fontFamily: "sans",
  fontScale: 1.0,
  autoFit: true,
  fadeTransition: true,
};

export const THEME_PRESETS: ThemePreset[] = [
  { id: "navy", name: "Biru Malam", theme: DEFAULT_PROJECTOR_THEME },
  {
    id: "black",
    name: "Hitam Klasik",
    theme: {
      ...DEFAULT_PROJECTOR_THEME,
      bgKind: "solid",
      bgValue: "#05070a",
      textColor: "#ffffff",
      accentColor: "#93c5fd",
    },
  },
  {
    id: "emerald",
    name: "Hijau Zamrud",
    theme: {
      ...DEFAULT_PROJECTOR_THEME,
      bgKind: "gradient",
      bgValue: "linear-gradient(145deg, #052e2b 0%, #064e3b 55%, #022c22 100%)",
      textColor: "#f0fdf4",
      accentColor: "#6ee7b7",
    },
  },
  {
    id: "purple",
    name: "Ungu Senja",
    theme: {
      ...DEFAULT_PROJECTOR_THEME,
      bgKind: "gradient",
      bgValue: "linear-gradient(145deg, #1e1b4b 0%, #3b0764 55%, #0f172a 100%)",
      textColor: "#faf5ff",
      accentColor: "#d8b4fe",
    },
  },
  {
    id: "light",
    name: "Terang Bersih",
    theme: {
      ...DEFAULT_PROJECTOR_THEME,
      bgKind: "solid",
      bgValue: "#f8fafc",
      textColor: "#0f172a",
      accentColor: "#0369a1",
    },
  },
  {
    id: "warm",
    name: "Krem Hangat",
    theme: {
      ...DEFAULT_PROJECTOR_THEME,
      bgKind: "solid",
      bgValue: "#faf4e6",
      textColor: "#1c1917",
      accentColor: "#92400e",
    },
  },
];

export const DEFAULT_SERMON_FORM: SermonFormState = {
  title: "",
  titleTrans: "",
  showSubtitle: false,
  subtitle: "",
  subtitleTrans: "",
  showFooter: false,
  footer: "",
};

export const STARTER_OUTLINE_MARKDOWN = `# Poin 1: Kasih Allah
- Allah mengasihi setiap orang
- Yoh 3:16

---

# Poin 2: Hidup Baru
- Berjalan dalam terang
- 1 Kor 13:4-7`;

interface ViewSnapshot {
  current: SlideContent;
  next: SlideContent | null;
}

export interface SequenceNav {
  currentIndex: number;
  total: number;
  onStep: (nextIndex: number) => void | Promise<void>;
}

interface StoreState {
  projection: ProjectionState;
  displayStatus: DisplayStatus;
  monitors: MonitorInfo[];
  dbStats: DbStats | null;
  theme: ThemeMode;
  projectorTheme: ProjectorTheme;
  bilingual: boolean;
  viewSnapshots: Partial<Record<ViewKind, ViewSnapshot>>;
  hymnLists: Record<HymnListKey, HymnDetail[]>;
  activeHymnCursor: ActiveHymnCursor | null;
  bibleVersions: BibleVersion[];
  primaryBibleId: number | null;
  secondaryBibleId: number | null;
  bibleBooks: BibleBook[];
  bibleChapterVerses: BibleVerse[];
  bibleBookNum: number;
  bibleChapter: number;
  bibleRangeStart: number;
  bibleRangeEnd: number;
  versesPerSlide: number;
  activeBibleChunkStart: number | null;
  bibleHistory: BibleHistoryItem[];
  sequenceNav: Partial<Record<"outline" | "slides", SequenceNav>>;
  sermonForm: SermonFormState;
  outlineDraft: OutlineDraftState;
  error: string | null;
  hydrate: () => Promise<() => void>;
  refreshMonitors: () => Promise<void>;
  refreshDbStats: () => Promise<void>;
  updateProjection: (patch: Partial<ProjectionState>) => Promise<void>;
  projectSlide: (
    activeView: ViewKind,
    current: SlideContent,
    next?: SlideContent | null,
  ) => Promise<void>;
  setScreenMode: (mode: ScreenMode) => Promise<void>;
  setActiveView: (view: ViewKind) => Promise<void>;
  openDisplayWindow: (kind: DisplayKind, monitorIndex: number | null) => Promise<void>;
  closeDisplayWindow: (kind: DisplayKind) => Promise<void>;
  toggleTheme: () => Promise<void>;
  toggleBilingual: () => Promise<void>;
  setProjectorTheme: (patch: Partial<ProjectorTheme>) => Promise<void>;
  resetProjectorTheme: () => Promise<void>;
  setStandbyText: (title: string, subtitle: string) => Promise<void>;
  setSermonForm: (patch: Partial<SermonFormState>) => void;
  clearSermonForm: () => void;
  setOutlineDraft: (patch: Partial<OutlineDraftState>) => void;
  buildCurrentLineupPayload: () => LineupPayload;
  applyLineupPayload: (payload: LineupPayload) => Promise<void>;
  addHymnToList: (listKey: HymnListKey, hymnId: number) => Promise<void>;
  removeHymnFromList: (listKey: HymnListKey, hymnId: number) => void;
  clearHymnList: (listKey: HymnListKey) => void;
  syncUpdatedHymn: (updated: HymnDetail) => Promise<void>;
  removeDeletedHymn: (hymnId: number) => void;
  projectHymnSlide: (listKey: HymnListKey, hymn: HymnDetail, slideIndex: number) => Promise<void>;
  loadBibleData: () => Promise<void>;
  setPrimaryBible: (versionId: number) => Promise<void>;
  setSecondaryBible: (versionId: number | null) => Promise<void>;
  selectBibleChapter: (
    bookNum: number,
    chapter: number,
    rangeStart?: number,
    rangeEnd?: number,
  ) => Promise<BibleVerse[]>;
  setBibleRange: (start: number, end: number) => Promise<void>;
  setVersesPerSlide: (count: number) => Promise<void>;
  projectBibleFromVerse: (verseNum: number) => Promise<void>;
  setSequenceNav: (view: "outline" | "slides", nav: SequenceNav | null) => void;
  setCountdownTarget: (iso: string | null) => Promise<void>;
  stepActiveSlide: (delta: -1 | 1) => Promise<void>;
  clearError: () => void;
}

function applyThemeClass(theme: ThemeMode) {
  const root = document.documentElement;
  if (theme === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
}

function buildHymnSlides(hymn: HymnDetail): SlideContent[] {
  const code = `${hymn.bookCode} ${hymn.number}`;
  const bookLabel = hymn.bookCode === "KR" ? `Kidung Rohani ${hymn.number}` : code;
  const titleSlide: SlideContent = {
    badge: code,
    title: hymn.title,
    subtitle: bookLabel,
    footer: null,
  };
  const sectionSlides: SlideContent[] = hymn.sections.map((sec) => {
    const secLabel = sec.sectionType === "verse" ? `Bait ${sec.label}` : sec.label;
    return {
      badge: `${code} · ${secLabel}`,
      body: sec.body,
      footer: `${hymn.title} (${code})`,
    };
  });
  return [titleSlide, ...sectionSlides];
}

function parseJsonSetting<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function buildBibleChunkSlide(
  verses: BibleVerse[],
  startVerse: number,
  endVerse: number,
  versesPerSlide: number,
  bookName: string,
  chapter: number,
  version: BibleVersion,
  bilingual: boolean,
): { slide: SlideContent; from: number; to: number } | null {
  const slice = verses
    .filter((v) => v.verse >= startVerse && v.verse <= endVerse)
    .slice(0, versesPerSlide);
  if (slice.length === 0) return null;
  const from = slice[0].verse;
  const to = slice[slice.length - 1].verse;
  const rangeLabel = to > from ? `${from}-${to}` : `${from}`;
  const secondaryLines = bilingual
    ? slice.filter((v) => v.secondaryText && v.secondaryText.trim().length > 0)
    : [];

  return {
    from,
    to,
    slide: {
      badge: `${bookName} ${chapter}:${rangeLabel} (${version.code})`,
      body: slice.map((v) => `${v.verse}. ${v.text}`).join("\n"),
      secondaryBody:
        secondaryLines.length > 0
          ? secondaryLines.map((v) => `${v.verse}. ${v.secondaryText}`).join("\n")
          : null,
      footer: version.name,
      align: "left",
    },
  };
}

export const useProjectionStore = create<StoreState>((set, get) => ({
  projection: DEFAULT_PROJECTION,
  displayStatus: { projectorOpen: false, stageOpen: false },
  monitors: [],
  dbStats: null,
  theme: "dark",
  projectorTheme: DEFAULT_PROJECTOR_THEME,
  bilingual: false,
  viewSnapshots: {},
  hymnLists: { worship: [], sermon: [] },
  activeHymnCursor: null,
  bibleVersions: [],
  primaryBibleId: null,
  secondaryBibleId: null,
  bibleBooks: [],
  bibleChapterVerses: [],
  bibleBookNum: 1,
  bibleChapter: 1,
  bibleRangeStart: 1,
  bibleRangeEnd: 0,
  versesPerSlide: 1,
  activeBibleChunkStart: null,
  bibleHistory: [],
  sequenceNav: {},
  sermonForm: DEFAULT_SERMON_FORM,
  outlineDraft: { id: null, title: "Poin Khotbah Baru", markdown: STARTER_OUTLINE_MARKDOWN },
  error: null,

  hydrate: async () => {
    const unlisteners: Array<() => void> = [];
    try {
      const [
        proj,
        status,
        monitors,
        stats,
        savedTheme,
        savedBilingual,
        savedProjTheme,
        savedStandby,
      ] = await Promise.all([
        fetchProjectionState(),
        fetchDisplayStatus(),
        fetchMonitors(),
        fetchDbStats(),
        fetchSetting("ui.theme"),
        fetchSetting("app.bilingual"),
        fetchSetting("projector.theme"),
        fetchSetting("projector.standby"),
      ]);

      const parsedTheme = parseJsonSetting<string>(savedTheme, "dark");
      const theme: ThemeMode = parsedTheme === "light" ? "light" : "dark";
      const bilingual = parseJsonSetting<boolean>(savedBilingual, false) === true;
      const projectorTheme: ProjectorTheme = {
        ...DEFAULT_PROJECTOR_THEME,
        ...parseJsonSetting<Partial<ProjectorTheme>>(savedProjTheme, {}),
      };
      const standby = parseJsonSetting<{ title?: string; subtitle?: string }>(savedStandby, {});
      const nextProj: ProjectionState = {
        ...proj,
        theme: projectorTheme,
        standbyTitle: standby.title ?? proj.standbyTitle,
        standbySubtitle: standby.subtitle ?? proj.standbySubtitle,
      };

      applyThemeClass(theme);
      set({
        projection: nextProj,
        displayStatus: status,
        monitors,
        dbStats: stats,
        theme,
        projectorTheme,
        bilingual,
      });

      void pushProjectionState(nextProj).catch(() => {});
      await get().loadBibleData();

      unlisteners.push(
        await onProjectionUpdate((next) => set({ projection: next })),
        await onDisplayStatus((next) => set({ displayStatus: next })),
      );
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
    return () => {
      for (const fn of unlisteners) fn();
    };
  },

  refreshMonitors: async () => {
    try {
      const monitors = await fetchMonitors();
      set({ monitors });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  refreshDbStats: async () => {
    try {
      const dbStats = await fetchDbStats();
      set({ dbStats });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  updateProjection: async (patch) => {
    const prev = get().projection;
    const next: ProjectionState = {
      ...prev,
      ...patch,
      theme: patch.theme !== undefined ? patch.theme : get().projectorTheme,
      revision: prev.revision + 1,
    };
    set({ projection: next });
    try {
      await pushProjectionState(next);
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  projectSlide: async (activeView, current, next = null) => {
    set((s) => ({
      viewSnapshots: {
        ...s.viewSnapshots,
        [activeView]: { current, next },
      },
    }));
    await get().updateProjection({
      activeView,
      screenMode: "live",
      current,
      next,
    });
  },

  setScreenMode: async (mode) => {
    await get().updateProjection({ screenMode: mode });
  },

  setActiveView: async (view) => {
    const snap = get().viewSnapshots[view];
    if (!snap) return;
    await get().updateProjection({
      activeView: view,
      screenMode: "live",
      current: snap.current,
      next: snap.next,
    });
  },

  openDisplayWindow: async (kind, monitorIndex) => {
    try {
      const displayStatus = await openDisplay(kind, monitorIndex);
      set({ displayStatus, error: null });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  closeDisplayWindow: async (kind) => {
    try {
      const displayStatus = await closeDisplay(kind);
      set({ displayStatus, error: null });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  toggleTheme: async () => {
    const next: ThemeMode = get().theme === "dark" ? "light" : "dark";
    applyThemeClass(next);
    set({ theme: next });
    try {
      await saveSetting("ui.theme", JSON.stringify(next));
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  toggleBilingual: async () => {
    const next = !get().bilingual;
    set({ bilingual: next });
    try {
      await saveSetting("app.bilingual", JSON.stringify(next));
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
    const { primaryBibleId, bibleBookNum, bibleChapter, bibleRangeStart, bibleRangeEnd } = get();
    if (primaryBibleId !== null) {
      await get().selectBibleChapter(bibleBookNum, bibleChapter, bibleRangeStart, bibleRangeEnd);
    }
  },

  setProjectorTheme: async (patch) => {
    const next: ProjectorTheme = { ...get().projectorTheme, ...patch };
    set({ projectorTheme: next });
    try {
      await saveSetting("projector.theme", JSON.stringify(next));
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
    await get().updateProjection({ theme: next });
  },

  resetProjectorTheme: async () => {
    set({ projectorTheme: DEFAULT_PROJECTOR_THEME });
    try {
      await Promise.all([
        saveSetting("projector.theme", JSON.stringify(DEFAULT_PROJECTOR_THEME)),
        saveSetting(
          "projector.standby",
          JSON.stringify({ title: "SermonCast", subtitle: "Selamat Beribadah" }),
        ),
      ]);
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
    await get().updateProjection({
      theme: DEFAULT_PROJECTOR_THEME,
      standbyTitle: "SermonCast",
      standbySubtitle: "Selamat Beribadah",
    });
  },

  setStandbyText: async (title, subtitle) => {
    try {
      await saveSetting("projector.standby", JSON.stringify({ title, subtitle }));
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
    await get().updateProjection({ standbyTitle: title, standbySubtitle: subtitle });
  },

  setSermonForm: (patch) => set((s) => ({ sermonForm: { ...s.sermonForm, ...patch } })),
  clearSermonForm: () => set({ sermonForm: DEFAULT_SERMON_FORM }),
  setOutlineDraft: (patch) => set((s) => ({ outlineDraft: { ...s.outlineDraft, ...patch } })),

  buildCurrentLineupPayload: () => {
    const { sermonForm, hymnLists, bibleHistory, outlineDraft } = get();
    return {
      version: 1,
      sermon: { ...sermonForm },
      worshipHymns: hymnLists.worship.map((h) => ({
        bookCode: h.bookCode,
        number: h.number,
        lang: h.lang,
        title: h.title,
      })),
      sermonHymns: hymnLists.sermon.map((h) => ({
        bookCode: h.bookCode,
        number: h.number,
        lang: h.lang,
        title: h.title,
      })),
      bibleRefs: bibleHistory.map((b) => b.label),
      outline: { ...outlineDraft },
    };
  },

  applyLineupPayload: async (payload) => {
    const { bibleBooks } = get();
    const resolveList = async (refs: LineupPayload["worshipHymns"]): Promise<HymnDetail[]> => {
      const out: HymnDetail[] = [];
      for (const r of refs ?? []) {
        const matches = await searchHymns(String(r.number), 15);
        const hit =
          matches.find(
            (m) => m.number === r.number && m.bookCode === r.bookCode && m.lang === r.lang,
          ) ?? matches.find((m) => m.number === r.number && m.bookCode === r.bookCode);
        if (hit) {
          try {
            out.push(await getHymn(hit.id));
          } catch {
            // Skip if missing on target DB.
          }
        }
      }
      return out;
    };

    const [worship, sermon] = await Promise.all([
      resolveList(payload.worshipHymns ?? []),
      resolveList(payload.sermonHymns ?? []),
    ]);

    const history: BibleHistoryItem[] = [];
    for (const lbl of payload.bibleRefs ?? []) {
      const parsed = parseBibleRef(lbl, bibleBooks);
      if (!parsed) continue;
      const book = bibleBooks.find((b) => b.bookNum === parsed.bookNum);
      if (!book) continue;
      history.push({
        bookNum: parsed.bookNum,
        bookName: book.name,
        bookAbbr: book.abbr,
        chapter: parsed.chapter,
        startVerse: parsed.startVerse ?? 1,
        endVerse: parsed.endVerse ?? parsed.startVerse ?? 0,
        label: lbl,
      });
    }

    set({
      sermonForm: { ...DEFAULT_SERMON_FORM, ...(payload.sermon ?? {}) },
      hymnLists: { worship, sermon },
      activeHymnCursor: null,
      bibleHistory: history.slice(0, 30),
      outlineDraft: payload.outline
        ? { ...payload.outline }
        : { id: null, title: "Poin Khotbah Baru", markdown: STARTER_OUTLINE_MARKDOWN },
    });
  },

  addHymnToList: async (listKey, hymnId) => {
    const existing = get().hymnLists[listKey];
    if (existing.some((h) => h.id === hymnId)) return;
    try {
      const hymn = await getHymn(hymnId);
      set((s) => ({
        hymnLists: {
          ...s.hymnLists,
          [listKey]: s.hymnLists[listKey].some((h) => h.id === hymn.id)
            ? s.hymnLists[listKey]
            : [...s.hymnLists[listKey], hymn],
        },
        error: null,
      }));
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  removeHymnFromList: (listKey, hymnId) => {
    set((s) => ({
      hymnLists: {
        ...s.hymnLists,
        [listKey]: s.hymnLists[listKey].filter((h) => h.id !== hymnId),
      },
      activeHymnCursor:
        s.activeHymnCursor?.listKey === listKey && s.activeHymnCursor.hymnId === hymnId
          ? null
          : s.activeHymnCursor,
    }));
  },

  clearHymnList: (listKey) => {
    set((s) => ({
      hymnLists: { ...s.hymnLists, [listKey]: [] },
      activeHymnCursor: s.activeHymnCursor?.listKey === listKey ? null : s.activeHymnCursor,
    }));
  },

  syncUpdatedHymn: async (updated) => {
    const { hymnLists, activeHymnCursor, projection } = get();
    set({
      hymnLists: {
        worship: hymnLists.worship.map((h) => (h.id === updated.id ? updated : h)),
        sermon: hymnLists.sermon.map((h) => (h.id === updated.id ? updated : h)),
      },
    });
    if (activeHymnCursor?.hymnId === updated.id && projection.activeView === "hymns") {
      const clamped = Math.min(activeHymnCursor.slideIndex, updated.sections.length);
      await get().projectHymnSlide(activeHymnCursor.listKey, updated, clamped);
    }
  },

  removeDeletedHymn: (hymnId) => {
    set((s) => ({
      hymnLists: {
        worship: s.hymnLists.worship.filter((h) => h.id !== hymnId),
        sermon: s.hymnLists.sermon.filter((h) => h.id !== hymnId),
      },
      activeHymnCursor: s.activeHymnCursor?.hymnId === hymnId ? null : s.activeHymnCursor,
    }));
  },

  projectHymnSlide: async (listKey, hymn, slideIndex) => {
    const slides = buildHymnSlides(hymn);
    const clamped = Math.max(0, Math.min(slides.length - 1, slideIndex));
    set({ activeHymnCursor: { listKey, hymnId: hymn.id, slideIndex: clamped } });
    await get().projectSlide("hymns", slides[clamped], slides[clamped + 1] ?? null);
  },

  loadBibleData: async () => {
    try {
      const [versions, savedPrimary, savedSecondary] = await Promise.all([
        listBibleVersions(),
        fetchSetting("bible.primaryVersionId"),
        fetchSetting("bible.secondaryVersionId"),
      ]);
      if (versions.length === 0) {
        set({ bibleVersions: [], primaryBibleId: null, secondaryBibleId: null, bibleBooks: [] });
        return;
      }

      const prefPrimary = parseJsonSetting<number | null>(savedPrimary, null);
      const prefSecondary = parseJsonSetting<number | null>(savedSecondary, null);
      const primaryId = versions.some((v) => v.id === prefPrimary) ? prefPrimary! : versions[0].id;
      const secondaryId =
        prefSecondary !== null &&
        prefSecondary !== primaryId &&
        versions.some((v) => v.id === prefSecondary)
          ? prefSecondary
          : versions.find((v) => v.id !== primaryId)?.id ?? null;

      const books = await listBibleBooks(primaryId);
      const { bibleBookNum, bibleChapter, bilingual } = get();
      const targetBook = books.some((b) => b.bookNum === bibleBookNum)
        ? bibleBookNum
        : books[0]?.bookNum ?? 1;
      const verses = await getBibleChapter(
        primaryId,
        targetBook,
        bibleChapter,
        bilingual ? secondaryId : null,
      );

      set({
        bibleVersions: versions,
        primaryBibleId: primaryId,
        secondaryBibleId: secondaryId,
        bibleBooks: books,
        bibleBookNum: targetBook,
        bibleChapterVerses: verses,
        bibleRangeStart: 1,
        bibleRangeEnd: verses.length,
      });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  setPrimaryBible: async (versionId) => {
    try {
      await saveSetting("bible.primaryVersionId", JSON.stringify(versionId));
      const books = await listBibleBooks(versionId);
      const { bibleBookNum, bibleChapter, secondaryBibleId, bilingual } = get();
      const nextSecondary = secondaryBibleId === versionId ? null : secondaryBibleId;
      const verses = await getBibleChapter(
        versionId,
        bibleBookNum,
        bibleChapter,
        bilingual ? nextSecondary : null,
      );
      set({
        primaryBibleId: versionId,
        secondaryBibleId: nextSecondary,
        bibleBooks: books,
        bibleChapterVerses: verses,
        bibleRangeStart: 1,
        bibleRangeEnd: verses.length,
      });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  setSecondaryBible: async (versionId) => {
    set({ secondaryBibleId: versionId });
    try {
      await saveSetting("bible.secondaryVersionId", JSON.stringify(versionId));
      const { primaryBibleId, bibleBookNum, bibleChapter, bibleRangeStart, bibleRangeEnd, bilingual } =
        get();
      if (primaryBibleId !== null && bilingual) {
        await get().selectBibleChapter(bibleBookNum, bibleChapter, bibleRangeStart, bibleRangeEnd);
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },

  selectBibleChapter: async (bookNum, chapter, rangeStart, rangeEnd) => {
    const { primaryBibleId, secondaryBibleId, bilingual } = get();
    if (primaryBibleId === null) return [];
    try {
      const verses = await getBibleChapter(
        primaryBibleId,
        bookNum,
        chapter,
        bilingual ? secondaryBibleId : null,
      );
      const maxV = verses.length;
      const start = rangeStart && rangeStart >= 1 ? Math.min(rangeStart, Math.max(1, maxV)) : 1;
      const end =
        rangeEnd && rangeEnd >= start ? Math.min(rangeEnd, Math.max(start, maxV)) : maxV;
      set({
        bibleBookNum: bookNum,
        bibleChapter: chapter,
        bibleChapterVerses: verses,
        bibleRangeStart: start,
        bibleRangeEnd: end,
        error: null,
      });
      return verses;
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
      return [];
    }
  },

  setBibleRange: async (start, end) => {
    const maxV = get().bibleChapterVerses.length || 1;
    const safeStart = Math.max(1, Math.min(start, maxV));
    const safeEnd = Math.max(safeStart, Math.min(end > 0 ? end : maxV, maxV));
    set({ bibleRangeStart: safeStart, bibleRangeEnd: safeEnd });
    const { projection, activeBibleChunkStart } = get();
    if (projection.activeView === "bible" && projection.screenMode === "live" && activeBibleChunkStart !== null) {
      const clamped = Math.max(safeStart, Math.min(activeBibleChunkStart, safeEnd));
      await get().projectBibleFromVerse(clamped);
    }
  },

  setVersesPerSlide: async (count) => {
    const clamped = Math.max(1, Math.min(5, count));
    set({ versesPerSlide: clamped });
    const { projection, activeBibleChunkStart } = get();
    if (projection.activeView === "bible" && projection.screenMode === "live" && activeBibleChunkStart !== null) {
      await get().projectBibleFromVerse(activeBibleChunkStart);
    }
  },

  projectBibleFromVerse: async (verseNum) => {
    const {
      bibleVersions,
      primaryBibleId,
      bibleBooks,
      bibleChapterVerses,
      bibleBookNum,
      bibleChapter,
      bibleRangeStart,
      bibleRangeEnd,
      versesPerSlide,
      bilingual,
      bibleHistory,
    } = get();
    if (bibleChapterVerses.length === 0 || primaryBibleId === null) return;
    const version = bibleVersions.find((v) => v.id === primaryBibleId);
    const book = bibleBooks.find((b) => b.bookNum === bibleBookNum);
    if (!version || !book) return;

    const maxV = bibleChapterVerses[bibleChapterVerses.length - 1].verse;
    const effEnd = bibleRangeEnd > 0 ? Math.min(bibleRangeEnd, maxV) : maxV;
    const start = Math.max(1, Math.min(verseNum, maxV));
    const chunkEnd = Math.max(effEnd, start);

    const cur = buildBibleChunkSlide(
      bibleChapterVerses,
      start,
      chunkEnd,
      versesPerSlide,
      book.name,
      bibleChapter,
      version,
      bilingual,
    );
    if (!cur) return;

    const nextChunk = buildBibleChunkSlide(
      bibleChapterVerses,
      cur.to + 1,
      effEnd,
      versesPerSlide,
      book.name,
      bibleChapter,
      version,
      bilingual,
    );

    const label = `${book.abbr} ${bibleChapter}:${cur.from}${cur.to > cur.from ? `-${cur.to}` : ""}`;
    const entry: BibleHistoryItem = {
      bookNum: bibleBookNum,
      bookName: book.name,
      bookAbbr: book.abbr,
      chapter: bibleChapter,
      startVerse: bibleRangeStart,
      endVerse: effEnd,
      label,
    };
    const nextHistory = [entry, ...bibleHistory.filter((h) => h.label !== label)].slice(0, 30);

    set({ activeBibleChunkStart: cur.from, bibleHistory: nextHistory });
    await get().projectSlide("bible", cur.slide, nextChunk?.slide ?? null);
  },

  setSequenceNav: (view, nav) => {
    set((s) => {
      const next = { ...s.sequenceNav };
      if (nav) next[view] = nav;
      else delete next[view];
      return { sequenceNav: next };
    });
  },

  setCountdownTarget: async (iso) => {
    await get().updateProjection({ countdownTarget: iso });
  },

  stepActiveSlide: async (delta) => {
    const {
      projection,
      activeHymnCursor,
      hymnLists,
      activeBibleChunkStart,
      bibleChapterVerses,
      bibleRangeStart,
      bibleRangeEnd,
      versesPerSlide,
      sequenceNav,
    } = get();

    if (projection.activeView === "hymns" && activeHymnCursor) {
      const hymn = hymnLists[activeHymnCursor.listKey].find(
        (h) => h.id === activeHymnCursor.hymnId,
      );
      if (!hymn) return;
      const nextIdx = activeHymnCursor.slideIndex + delta;
      if (nextIdx < 0 || nextIdx > hymn.sections.length) return;
      await get().projectHymnSlide(activeHymnCursor.listKey, hymn, nextIdx);
      return;
    }

    if (projection.activeView === "bible" && activeBibleChunkStart !== null && bibleChapterVerses.length > 0) {
      const maxV = bibleChapterVerses[bibleChapterVerses.length - 1].verse;
      const effEnd = bibleRangeEnd > 0 ? Math.min(bibleRangeEnd, maxV) : maxV;
      const nextStart = activeBibleChunkStart + delta * versesPerSlide;
      if (delta < 0 && activeBibleChunkStart <= bibleRangeStart) return;
      if (delta > 0 && activeBibleChunkStart + versesPerSlide > effEnd) return;
      const clamped = Math.max(bibleRangeStart, Math.min(nextStart, effEnd));
      await get().projectBibleFromVerse(clamped);
      return;
    }

    if (projection.activeView === "outline" || projection.activeView === "slides") {
      const nav = sequenceNav[projection.activeView];
      if (!nav) return;
      const nextIdx = nav.currentIndex + delta;
      if (nextIdx < 0 || nextIdx >= nav.total) return;
      await nav.onStep(nextIdx);
    }
  },

  clearError: () => set({ error: null }),
}));
