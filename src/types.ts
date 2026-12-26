export type ViewKind = "hymns" | "sermon" | "bible" | "outline" | "slides";
export type ScreenMode = "live" | "blank" | "standby";
export type DisplayKind = "projector" | "stage";
export type ThemeMode = "dark" | "light";
export type HymnListKey = "worship" | "sermon";
export type HymnSectionType = "verse" | "chorus" | "bridge";

export type OperatorTab =
  | "worship_hymns"
  | "sermon_hymns"
  | "bible"
  | "outline"
  | "slides"
  | "lineup";

export interface BackgroundSpec {
  kind: "solid" | "gradient" | "image";
  value: string;
  textColor?: string | null;
}

export interface SlideContent {
  badge?: string | null;
  title?: string | null;
  subtitle?: string | null;
  body?: string | null;
  secondaryBody?: string | null;
  footer?: string | null;
  background?: BackgroundSpec | null;
  align?: "center" | "left" | null;
  mediaKind?: "image" | "iframe" | "countdown" | null;
  mediaSrc?: string | null;
}

export interface ProjectorTheme {
  bgKind: "gradient" | "solid" | "image";
  bgValue: string;
  textColor: string;
  accentColor: string;
  fontFamily: "sans" | "serif" | "mono";
  fontScale: number;
  autoFit: boolean;
  fadeTransition: boolean;
}

export interface ProjectionState {
  activeView: ViewKind;
  screenMode: ScreenMode;
  current?: SlideContent | null;
  next?: SlideContent | null;
  standbyTitle: string;
  standbySubtitle: string;
  countdownTarget?: string | null;
  theme?: ProjectorTheme | null;
  revision: number;
}

export interface MonitorInfo {
  index: number;
  name: string;
  width: number;
  height: number;
  x: number;
  y: number;
  scaleFactor: number;
  isPrimary: boolean;
}

export interface DisplayStatus {
  projectorOpen: boolean;
  stageOpen: boolean;
}

export interface DbStats {
  hymnsCount: number;
  booksCount: number;
  versesCount: number;
}

export interface HymnSummary {
  id: number;
  bookCode: string;
  number: number;
  lang: string;
  title: string;
  isCustom: boolean;
  sectionCount: number;
}

export interface HymnSection {
  id: number;
  sectionType: HymnSectionType;
  label: string;
  orderIndex: number;
  body: string;
}

export interface HymnDetail {
  id: number;
  bookCode: string;
  number: number;
  lang: string;
  title: string;
  isCustom: boolean;
  sections: HymnSection[];
}

export interface SaveSectionInput {
  sectionType: HymnSectionType;
  label: string;
  body: string;
}

export interface SaveHymnInput {
  id: number | null;
  bookCode: string;
  number: number;
  lang: string;
  title: string;
  sections: SaveSectionInput[];
}

export interface ActiveHymnCursor {
  listKey: HymnListKey;
  hymnId: number;
  slideIndex: number;
}

export interface BibleVersion {
  id: number;
  code: string;
  name: string;
  lang: string;
  verseCount: number;
}

export interface BibleBook {
  bookNum: number;
  name: string;
  abbr: string;
  chapterCount: number;
}

export interface BibleVerse {
  bookNum: number;
  chapter: number;
  verse: number;
  text: string;
  secondaryText?: string | null;
}

export interface BibleSearchHit {
  bookNum: number;
  bookName: string;
  bookAbbr: string;
  chapter: number;
  verse: number;
  text: string;
}

export interface ImportBibleInput {
  format: "xml" | "json" | "sqlite";
  code: string;
  name: string;
  lang: string;
  textContent?: string | null;
  bytesBase64?: string | null;
}

export interface ImportBibleResult {
  version: BibleVersion;
  booksImported: number;
  versesImported: number;
}

export interface BibleHistoryItem {
  bookNum: number;
  bookName: string;
  bookAbbr: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
  label: string;
}

export interface SermonOutline {
  id: number;
  title: string;
  markdownContent: string;
  updatedAt: string;
}

export interface SaveOutlineInput {
  id: number | null;
  title: string;
  markdownContent: string;
}

export type CustomSlideType = "markdown" | "image" | "pdf" | "google_slides";

export interface CustomSlide {
  id: number;
  name: string;
  slideType: CustomSlideType;
  contentOrPath: string;
  updatedAt: string;
}

export interface SaveCustomSlideInput {
  id: number | null;
  name: string;
  slideType: CustomSlideType;
  contentOrPath?: string | null;
  bytesBase64?: string | null;
  fileExt?: string | null;
}

export interface ServiceLineup {
  id: number;
  name: string;
  serviceDate?: string | null;
  payloadJson: string;
  updatedAt: string;
}

export interface SaveLineupInput {
  id: number | null;
  name: string;
  serviceDate?: string | null;
  payloadJson: string;
}

export interface SermonFormState {
  title: string;
  titleTrans: string;
  showSubtitle: boolean;
  subtitle: string;
  subtitleTrans: string;
  showFooter: boolean;
  footer: string;
}

export interface OutlineDraftState {
  id: number | null;
  title: string;
  markdown: string;
}

export interface LineupHymnRef {
  bookCode: string;
  number: number;
  lang: string;
  title: string;
}

export interface LineupPayload {
  version: 1;
  sermon: SermonFormState;
  worshipHymns: LineupHymnRef[];
  sermonHymns: LineupHymnRef[];
  bibleRefs: string[];
  outline: OutlineDraftState;
}

export interface ContentSyncReport {
  contentVersion: string;
  added: number;
  updated: number;
  skippedLocalEdit: number;
  skippedCustom: number;
  backupFile?: string | null;
  notes?: string | null;
}

export interface BackupInfo {
  filename: string;
  sizeBytes: number;
}
