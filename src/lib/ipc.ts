import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  BackupInfo,
  BibleBook,
  BibleSearchHit,
  BibleVerse,
  BibleVersion,
  ContentSyncReport,
  CustomSlide,
  DbStats,
  DisplayKind,
  DisplayStatus,
  HymnDetail,
  HymnSummary,
  ImportBibleInput,
  ImportBibleResult,
  MonitorInfo,
  ProjectionState,
  SaveCustomSlideInput,
  SaveHymnInput,
  SaveLineupInput,
  SaveOutlineInput,
  SermonOutline,
  ServiceLineup,
} from "../types";

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export const DEFAULT_PROJECTION: ProjectionState = {
  activeView: "sermon",
  screenMode: "standby",
  current: null,
  next: null,
  standbyTitle: "SermonCast",
  standbySubtitle: "Selamat Beribadah",
  countdownTarget: null,
  revision: 0,
};

export async function fetchDbStats(): Promise<DbStats | null> {
  if (!isTauri()) return null;
  return invoke<DbStats>("db_stats");
}

export async function fetchSetting(key: string): Promise<string | null> {
  if (!isTauri()) return null;
  return invoke<string | null>("get_setting", { key });
}

export async function saveSetting(key: string, valueJson: string): Promise<void> {
  if (!isTauri()) return;
  await invoke("set_setting", { key, valueJson });
}

export async function searchHymns(query: string, limit = 35): Promise<HymnSummary[]> {
  if (!isTauri()) return [];
  return invoke<HymnSummary[]>("search_hymns", { query, limit });
}

export async function getHymn(id: number): Promise<HymnDetail> {
  if (!isTauri()) {
    throw new Error("Database SQLite hanya tersedia di aplikasi desktop Tauri.");
  }
  return invoke<HymnDetail>("get_hymn", { id });
}

export async function saveHymn(input: SaveHymnInput): Promise<HymnDetail> {
  if (!isTauri()) {
    throw new Error("Database SQLite hanya tersedia di aplikasi desktop Tauri.");
  }
  return invoke<HymnDetail>("save_hymn", { input });
}

export async function deleteHymn(id: number): Promise<void> {
  if (!isTauri()) {
    throw new Error("Database SQLite hanya tersedia di aplikasi desktop Tauri.");
  }
  await invoke("delete_hymn", { id });
}

export async function listBibleVersions(): Promise<BibleVersion[]> {
  if (!isTauri()) return [];
  return invoke<BibleVersion[]>("list_bible_versions");
}

export async function listBibleBooks(versionId: number): Promise<BibleBook[]> {
  if (!isTauri()) return [];
  return invoke<BibleBook[]>("list_bible_books", { versionId });
}

export async function getBibleChapter(
  versionId: number,
  bookNum: number,
  chapter: number,
  secondaryVersionId: number | null = null,
): Promise<BibleVerse[]> {
  if (!isTauri()) return [];
  return invoke<BibleVerse[]>("get_bible_chapter", {
    versionId,
    bookNum,
    chapter,
    secondaryVersionId,
  });
}

export async function searchBibleText(
  versionId: number,
  query: string,
  limit = 30,
): Promise<BibleSearchHit[]> {
  if (!isTauri()) return [];
  return invoke<BibleSearchHit[]>("search_bible_text", { versionId, query, limit });
}

export async function importBibleFile(input: ImportBibleInput): Promise<ImportBibleResult> {
  if (!isTauri()) {
    throw new Error("Database SQLite hanya tersedia di aplikasi desktop Tauri.");
  }
  return invoke<ImportBibleResult>("import_bible_file", { input });
}

export async function deleteBibleVersion(versionId: number): Promise<void> {
  if (!isTauri()) {
    throw new Error("Database SQLite hanya tersedia di aplikasi desktop Tauri.");
  }
  await invoke("delete_bible_version", { versionId });
}

export async function listOutlines(): Promise<SermonOutline[]> {
  if (!isTauri()) return [];
  return invoke<SermonOutline[]>("list_outlines");
}

export async function saveOutline(input: SaveOutlineInput): Promise<SermonOutline> {
  if (!isTauri()) {
    throw new Error("Database SQLite hanya tersedia di aplikasi desktop Tauri.");
  }
  return invoke<SermonOutline>("save_outline", { input });
}

export async function deleteOutline(id: number): Promise<void> {
  if (!isTauri()) {
    throw new Error("Database SQLite hanya tersedia di aplikasi desktop Tauri.");
  }
  await invoke("delete_outline", { id });
}

export async function listCustomSlides(): Promise<CustomSlide[]> {
  if (!isTauri()) return [];
  return invoke<CustomSlide[]>("list_custom_slides");
}

export async function saveCustomSlide(input: SaveCustomSlideInput): Promise<CustomSlide> {
  if (!isTauri()) {
    throw new Error("Database SQLite hanya tersedia di aplikasi desktop Tauri.");
  }
  return invoke<CustomSlide>("save_custom_slide", { input });
}

export async function readSlideMedia(filename: string): Promise<string> {
  if (!isTauri()) {
    throw new Error("Database SQLite hanya tersedia di aplikasi desktop Tauri.");
  }
  return invoke<string>("read_slide_media", { filename });
}

export async function deleteCustomSlide(id: number): Promise<void> {
  if (!isTauri()) {
    throw new Error("Database SQLite hanya tersedia di aplikasi desktop Tauri.");
  }
  await invoke("delete_custom_slide", { id });
}

export async function listLineups(): Promise<ServiceLineup[]> {
  if (!isTauri()) return [];
  return invoke<ServiceLineup[]>("list_lineups");
}

export async function saveLineup(input: SaveLineupInput): Promise<ServiceLineup> {
  if (!isTauri()) {
    throw new Error("Database SQLite hanya tersedia di aplikasi desktop Tauri.");
  }
  return invoke<ServiceLineup>("save_lineup", { input });
}

export async function deleteLineup(id: number): Promise<void> {
  if (!isTauri()) {
    throw new Error("Database SQLite hanya tersedia di aplikasi desktop Tauri.");
  }
  await invoke("delete_lineup", { id });
}

export async function listDbBackups(): Promise<BackupInfo[]> {
  if (!isTauri()) return [];
  return invoke<BackupInfo[]>("list_db_backups");
}

export async function syncContentFromUrl(
  manifestUrl?: string | null,
): Promise<ContentSyncReport> {
  if (!isTauri()) {
    throw new Error("Sinkronisasi data hanya tersedia di aplikasi desktop Tauri.");
  }
  return invoke<ContentSyncReport>("sync_content_from_url", {
    manifestUrl: manifestUrl ?? null,
  });
}

export async function fetchProjectionState(): Promise<ProjectionState> {
  if (!isTauri()) return DEFAULT_PROJECTION;
  return invoke<ProjectionState>("get_projection_state");
}

export async function pushProjectionState(nextState: ProjectionState): Promise<void> {
  if (!isTauri()) return;
  await invoke("set_projection_state", { nextState });
}

export async function fetchMonitors(): Promise<MonitorInfo[]> {
  if (!isTauri()) return [];
  return invoke<MonitorInfo[]>("list_monitors");
}

export async function fetchDisplayStatus(): Promise<DisplayStatus> {
  if (!isTauri()) return { projectorOpen: false, stageOpen: false };
  return invoke<DisplayStatus>("get_display_status");
}

export async function openDisplay(
  kind: DisplayKind,
  monitorIndex: number | null,
): Promise<DisplayStatus> {
  if (!isTauri()) {
    return {
      projectorOpen: kind === "projector",
      stageOpen: kind === "stage",
    };
  }
  return invoke<DisplayStatus>("open_display_window", { kind, monitorIndex });
}

export async function closeDisplay(kind: DisplayKind): Promise<DisplayStatus> {
  if (!isTauri()) return { projectorOpen: false, stageOpen: false };
  return invoke<DisplayStatus>("close_display_window", { kind });
}

export async function onProjectionUpdate(
  cb: (state: ProjectionState) => void,
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<ProjectionState>("projection:update", (e) => cb(e.payload));
}

export async function onDisplayStatus(
  cb: (status: DisplayStatus) => void,
): Promise<UnlistenFn> {
  if (!isTauri()) return () => {};
  return listen<DisplayStatus>("display:status", (e) => cb(e.payload));
}
