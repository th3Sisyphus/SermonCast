import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Globe,
  Image as ImageIcon,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  deleteCustomSlide,
  listCustomSlides,
  readSlideMedia,
  saveCustomSlide,
} from "../../lib/ipc";
import { normalizeGoogleSlidesUrl, splitMarkdownSlides } from "../../lib/markdownSlides";
import { useProjectionStore } from "../../stores/projectionStore";
import type { CustomSlide, CustomSlideType, SlideContent } from "../../types";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface DefaultSlideDef {
  id: string;
  name: string;
  badge: string;
  title: string;
  subtitle?: string;
  body?: string;
  isCountdown?: boolean;
}

const DEFAULT_SLIDES: DefaultSlideDef[] = [
  {
    id: "default-devices",
    name: "Matikan HP",
    badge: "PENGINGAT IBADAH",
    title: "Mohon Tenang & Matikan Alat Komunikasi",
    body: "Silakan menonaktifkan atau mengubah ponsel ke mode senyap\nselama kebaktian berlangsung.",
  },
  {
    id: "default-pray",
    name: "Cara Berdoa",
    badge: "PANDUAN DOA",
    title: "Sikap Berdoa",
    body: "1. Berlutut dan menundukkan kepala dengan khidmat\n2. Mengucapkan: \"Dalam nama Tuhan Yesus, kami berdoa\"\n3. Memuji Tuhan: \"Haleluya\" (diulang dengan segenap hati)\n4. Mengakhiri doa dengan: \"Amin\"",
  },
  {
    id: "default-lords-prayer",
    name: "Doa Bapa Kami",
    badge: "MATIUS 6:9-13",
    title: "Doa Bapa Kami",
    body: "Bapa kami yang di sorga, Dikuduskanlah nama-Mu,\ndatanglah Kerajaan-Mu, jadilah kehendak-Mu di bumi seperti di sorga.\nBerikanlah kami pada hari ini makanan kami yang secukupnya\ndan ampunilah kami akan kesalahan kami,\nseperti kami juga mengampuni orang yang bersalah kepada kami;\ndan janganlah membawa kami ke dalam pencobaan,\ntetapi lepaskanlah kami dari pada yang jahat.\nKarena Engkaulah yang empunya Kerajaan dan kuasa dan kemuliaan\nsampai selama-lamanya. Amin.",
  },
  {
    id: "default-countdown",
    name: "Countdown Ibadah",
    badge: "COUNTDOWN",
    title: "Kebaktian Segera Dimulai",
    isCountdown: true,
  },
];

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunk = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function mimeFromExt(filename: string): string {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  return "image/png";
}

function defaultStartTime(): string {
  const d = new Date(Date.now() + 10 * 60 * 1000);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function SlidesPanel() {
  const {
    projection,
    bibleBooks,
    projectSlide,
    setSequenceNav,
    setCountdownTarget,
  } = useProjectionStore();

  const [customSlides, setCustomSlides] = useState<CustomSlide[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>(DEFAULT_SLIDES[0].id);

  // Countdown state
  const [cdTitle, setCdTitle] = useState("Kebaktian Segera Dimulai");
  const [cdTime, setCdTime] = useState(defaultStartTime);

  // Custom media & PDF state
  const mediaCacheRef = useRef<Map<string, string>>(new Map());
  const pdfDocRef = useRef<{ id: number; doc: pdfjsLib.PDFDocumentProxy } | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // Add custom slide modal
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<CustomSlideType>("markdown");
  const [newText, setNewText] = useState("");
  const [newFile, setNewFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  useEffect(() => {
    if (!addOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) setAddOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [addOpen, saving]);

  useEffect(() => {
    void listCustomSlides()
      .then(setCustomSlides)
      .catch(() => {});
  }, []);

  const selectedDefault = DEFAULT_SLIDES.find((d) => d.id === selectedKey) ?? null;
  const selectedCustom = customSlides.find((c) => `custom-${c.id}` === selectedKey) ?? null;

  const customMdSlides = useMemo(() => {
    if (selectedCustom?.slideType !== "markdown") return [];
    return splitMarkdownSlides(selectedCustom.contentOrPath, bibleBooks);
  }, [selectedCustom, bibleBooks]);

  // Load image / PDF when a custom media slide is selected.
  useEffect(() => {
    setMediaError(null);
    setImagePreviewUrl(null);
    setPdfPreviewUrl(null);
    setPdfPageCount(0);
    setPdfPage(1);

    if (!selectedCustom) return;

    if (selectedCustom.slideType === "image") {
      const cacheKey = `img:${selectedCustom.contentOrPath}`;
      const cached = mediaCacheRef.current.get(cacheKey);
      if (cached) {
        setImagePreviewUrl(cached);
        return;
      }
      setLoadingMedia(true);
      void readSlideMedia(selectedCustom.contentOrPath)
        .then((b64) => {
          const url = `data:${mimeFromExt(selectedCustom.contentOrPath)};base64,${b64}`;
          mediaCacheRef.current.set(cacheKey, url);
          setImagePreviewUrl(url);
        })
        .catch((err) => setMediaError(err instanceof Error ? err.message : String(err)))
        .finally(() => setLoadingMedia(false));
    } else if (selectedCustom.slideType === "pdf") {
      let active = true;
      setLoadingMedia(true);
      void readSlideMedia(selectedCustom.contentOrPath)
        .then(async (b64) => {
          const data = base64ToUint8Array(b64);
          const doc = await pdfjsLib.getDocument({ data }).promise;
          if (!active) return;
          pdfDocRef.current = { id: selectedCustom.id, doc };
          setPdfPageCount(doc.numPages);
          const url = await renderPdfPage(selectedCustom.id, doc, 1);
          if (active) setPdfPreviewUrl(url);
        })
        .catch((err) => {
          if (active) setMediaError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          if (active) setLoadingMedia(false);
        });
      return () => {
        active = false;
      };
    }
  }, [selectedCustom?.id, selectedCustom?.slideType, selectedCustom?.contentOrPath]);

  const renderPdfPage = async (
    slideId: number,
    doc: pdfjsLib.PDFDocumentProxy,
    pageNum: number,
  ): Promise<string> => {
    const key = `pdf:${slideId}:${pageNum}`;
    const cached = mediaCacheRef.current.get(key);
    if (cached) return cached;

    const page = await doc.getPage(pageNum);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = Math.min(2.0, 1920 / baseVp.width);
    const vp = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Gagal membuat canvas PDF.");
    await page.render({ canvasContext: ctx, viewport: vp, canvas } as Parameters<
      typeof page.render
    >[0]).promise;
    const url = canvas.toDataURL("image/jpeg", 0.9);
    mediaCacheRef.current.set(key, url);
    return url;
  };

  const projectPdfPage = async (pageNum: number) => {
    if (!selectedCustom || !pdfDocRef.current || pdfDocRef.current.id !== selectedCustom.id) return;
    const doc = pdfDocRef.current.doc;
    const safePage = Math.max(1, Math.min(pageNum, doc.numPages));
    setLoadingMedia(true);
    try {
      const url = await renderPdfPage(selectedCustom.id, doc, safePage);
      setPdfPage(safePage);
      setPdfPreviewUrl(url);
      setSequenceNav("slides", {
        currentIndex: safePage - 1,
        total: doc.numPages,
        onStep: (idx) => void projectPdfPage(idx + 1),
      });
      await projectSlide(
        "slides",
        {
          badge: `PDF · HAL ${safePage}/${doc.numPages}`,
          title: `${selectedCustom.name} (${safePage}/${doc.numPages})`,
          mediaKind: "image",
          mediaSrc: url,
        },
        safePage < doc.numPages
          ? { badge: `PDF · HAL ${safePage + 1}/${doc.numPages}`, title: `${selectedCustom.name} (${safePage + 1}/${doc.numPages})` }
          : null,
      );
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingMedia(false);
    }
  };

  const projectCustomMarkdown = async (idx: number) => {
    if (!selectedCustom) return;
    const s = customMdSlides[idx];
    if (!s) return;
    const toContent = (i: number): SlideContent | null => {
      const item = customMdSlides[i];
      if (!item) return null;
      return {
        badge: `${selectedCustom.name} · ${i + 1}/${customMdSlides.length}`,
        title: item.title,
        body: item.body || null,
        align: item.body ? "left" : "center",
      };
    };
    setSequenceNav("slides", {
      currentIndex: idx,
      total: customMdSlides.length,
      onStep: (n) => void projectCustomMarkdown(n),
    });
    await projectSlide("slides", toContent(idx)!, toContent(idx + 1));
  };

  const projectCountdown = async () => {
    const [hh, mm] = cdTime.split(":").map(Number);
    if (Number.isNaN(hh) || Number.isNaN(mm)) return;
    const target = new Date();
    target.setHours(hh, mm, 0, 0);
    if (target.getTime() <= Date.now()) {
      target.setDate(target.getDate() + 1);
    }
    const iso = target.toISOString();
    const dateStr = target.toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    setSequenceNav("slides", null);
    await useProjectionStore.getState().updateProjection({
      activeView: "slides",
      screenMode: "live",
      countdownTarget: iso,
      current: {
        badge: "COUNTDOWN",
        title: cdTitle.trim() || "Kebaktian Segera Dimulai",
        subtitle: `${dateStr} · ${cdTime}`,
        mediaKind: "countdown",
      },
      next: null,
    });
  };

  const setCountdownPreset = (minutes: number) => {
    const d = new Date(Date.now() + minutes * 60 * 1000);
    setCdTime(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
  };

  const handleSaveCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newName.trim()) {
      setFormError("Nama slide wajib diisi.");
      return;
    }
    setSaving(true);
    try {
      let saved: CustomSlide;
      if (newType === "markdown") {
        if (!newText.trim()) throw new Error("Konten Markdown wajib diisi.");
        saved = await saveCustomSlide({
          id: null,
          name: newName.trim(),
          slideType: "markdown",
          contentOrPath: newText,
        });
      } else if (newType === "google_slides") {
        const embed = normalizeGoogleSlidesUrl(newText);
        if (!embed) {
          throw new Error("Masukkan URL https://docs.google.com/presentation/... yang valid.");
        }
        saved = await saveCustomSlide({
          id: null,
          name: newName.trim(),
          slideType: "google_slides",
          contentOrPath: embed,
        });
      } else {
        if (!newFile) throw new Error("Pilih file gambar atau PDF terlebih dahulu.");
        const ext = newFile.name.split(".").pop()?.toLowerCase() ?? (newType === "pdf" ? "pdf" : "png");
        saved = await saveCustomSlide({
          id: null,
          name: newName.trim(),
          slideType: newType,
          bytesBase64: arrayBufferToBase64(await newFile.arrayBuffer()),
          fileExt: ext,
        });
      }
      const rows = await listCustomSlides();
      setCustomSlides(rows);
      setSelectedKey(`custom-${saved.id}`);
      setAddOpen(false);
      setNewName("");
      setNewText("");
      setNewFile(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCustom = async (id: number) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    try {
      await deleteCustomSlide(id);
      const rows = await listCustomSlides();
      setCustomSlides(rows);
      setConfirmDeleteId(null);
      if (selectedKey === `custom-${id}`) {
        setSelectedKey(DEFAULT_SLIDES[0].id);
      }
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[220px_1fr] overflow-hidden">
      {/* Left List: Default + Custom Slides */}
      <aside className="min-h-0 border-b md:border-b-0 md:border-r border-[var(--border-subtle)] p-3 overflow-y-auto space-y-4">
        <div className="space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 pb-1">
            Slide Bawaan
          </div>
          {DEFAULT_SLIDES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSelectedKey(s.id)}
              className={`w-full px-2.5 py-2 rounded-md text-left text-xs font-medium flex items-center gap-2 cursor-pointer ${
                selectedKey === s.id
                  ? "bg-sky-600 text-white"
                  : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
              }`}
            >
              {s.isCountdown ? (
                <Clock className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <FileText className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">{s.name}</span>
            </button>
          ))}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between px-2 pb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Slide Kustom
            </span>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setAddOpen(true);
              }}
              title="Tambah slide kustom"
              className="h-5 w-5 rounded hover:bg-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          {customSlides.length === 0 ? (
            <p className="px-2 text-[11px] text-slate-400">Belum ada slide kustom.</p>
          ) : (
            customSlides.map((c) => {
              const Icon =
                c.slideType === "image"
                  ? ImageIcon
                  : c.slideType === "google_slides"
                    ? Globe
                    : FileText;
              const isSelected = selectedKey === `custom-${c.id}`;
              return (
                <div
                  key={c.id}
                  className={`flex items-center rounded-md pr-1 ${
                    isSelected
                      ? "bg-sky-600 text-white"
                      : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedKey(`custom-${c.id}`)}
                    className="flex-1 min-w-0 px-2.5 py-2 text-left text-xs font-medium flex items-center gap-2 cursor-pointer"
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{c.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCustom(c.id)}
                    title="Hapus slide"
                    className={`px-1.5 py-1 rounded text-[10px] font-semibold cursor-pointer ${
                      confirmDeleteId === c.id
                        ? "bg-red-600 text-white"
                        : isSelected
                          ? "text-white/80 hover:text-white"
                          : "text-slate-400 hover:text-red-500"
                    }`}
                  >
                    {confirmDeleteId === c.id ? "Ya?" : <Trash2 className="w-3 h-3" />}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Control Area */}
      <div className="min-h-0 p-4 overflow-y-auto space-y-4">
        {mediaError && (
          <div className="px-3 py-2 rounded-md border border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300 text-xs">
            {mediaError}
          </div>
        )}

        {selectedDefault && !selectedDefault.isCountdown && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  {selectedDefault.badge}
                </span>
                <h3 className="text-base font-bold">{selectedDefault.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSequenceNav("slides", null);
                  void projectSlide(
                    "slides",
                    {
                      badge: selectedDefault.badge,
                      title: selectedDefault.title,
                      body: selectedDefault.body,
                    },
                    null,
                  );
                }}
                className="h-9 px-4 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Tayangkan
              </button>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-100 p-6 space-y-3 text-center">
              <div className="text-lg font-bold">{selectedDefault.title}</div>
              <p className="text-xs whitespace-pre-line leading-relaxed text-slate-300">
                {selectedDefault.body}
              </p>
            </div>
          </div>
        )}

        {selectedDefault?.isCountdown && (
          <div className="space-y-4 max-w-md">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-500">
                COUNTDOWN
              </span>
              <h3 className="text-base font-bold">Countdown Ibadah</h3>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-400">Judul Layar</span>
              <input
                type="text"
                value={cdTitle}
                onChange={(e) => setCdTitle(e.target.value)}
                className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <div className="space-y-2">
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-400">
                  Jam Mulai Ibadah
                </span>
                <input
                  type="time"
                  value={cdTime}
                  onChange={(e) => setCdTime(e.target.value)}
                  className="h-9 px-3 rounded-md border border-slate-300 bg-white text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <div className="flex gap-1.5">
                {[5, 10, 15, 30].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setCountdownPreset(m)}
                    className="h-7 px-2.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    +{m}m
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void projectCountdown()}
                className="h-9 px-4 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5" />
                Tayangkan Countdown
              </button>
              {projection.countdownTarget && (
                <button
                  type="button"
                  onClick={() => void setCountdownTarget(null)}
                  className="h-9 px-3 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Hentikan
                </button>
              )}
            </div>
          </div>
        )}

        {selectedCustom?.slideType === "markdown" && (
          <div className="space-y-3">
            <h3 className="text-base font-bold">{selectedCustom.name}</h3>
            <div className="space-y-2">
              {customMdSlides.map((s) => (
                <button
                  key={s.index}
                  type="button"
                  onClick={() => void projectCustomMarkdown(s.index)}
                  className="w-full text-left rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 hover:border-sky-500 p-3 space-y-1 cursor-pointer"
                >
                  <div className="text-[10px] font-bold uppercase text-sky-600 dark:text-sky-400">
                    Slide {s.index + 1}
                  </div>
                  {s.title && <div className="font-bold text-sm">{s.title}</div>}
                  {s.body && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line">
                      {s.body}
                    </p>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {selectedCustom?.slideType === "image" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold">{selectedCustom.name}</h3>
              <button
                type="button"
                disabled={!imagePreviewUrl}
                onClick={() => {
                  if (!imagePreviewUrl) return;
                  setSequenceNav("slides", null);
                  void projectSlide(
                    "slides",
                    {
                      badge: "GAMBAR",
                      title: selectedCustom.name,
                      mediaKind: "image",
                      mediaSrc: imagePreviewUrl,
                    },
                    null,
                  );
                }}
                className="h-9 px-4 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Tayangkan
              </button>
            </div>
            <div className="aspect-video rounded-lg bg-black overflow-hidden flex items-center justify-center border border-slate-800">
              {loadingMedia ? (
                <span className="text-xs text-slate-400">Memuat gambar...</span>
              ) : imagePreviewUrl ? (
                <img
                  src={imagePreviewUrl}
                  alt={selectedCustom.name}
                  className="w-full h-full object-contain"
                />
              ) : null}
            </div>
          </div>
        )}

        {selectedCustom?.slideType === "pdf" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-base font-bold">{selectedCustom.name}</h3>
                <p className="text-[11px] text-slate-500">
                  Halaman {pdfPage} dari {pdfPageCount || "—"}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={loadingMedia || pdfPage <= 1}
                  onClick={() => void projectPdfPage(pdfPage - 1)}
                  className="h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 text-xs disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={loadingMedia || pdfPage >= pdfPageCount}
                  onClick={() => void projectPdfPage(pdfPage + 1)}
                  className="h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 text-xs disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={loadingMedia || pdfPageCount === 0}
                  onClick={() => void projectPdfPage(pdfPage)}
                  className="h-8 px-3 rounded bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Tayangkan
                </button>
              </div>
            </div>
            <div className="aspect-video rounded-lg bg-black overflow-hidden flex items-center justify-center border border-slate-800">
              {loadingMedia && !pdfPreviewUrl ? (
                <span className="text-xs text-slate-400">Merender PDF...</span>
              ) : pdfPreviewUrl ? (
                <img
                  src={pdfPreviewUrl}
                  alt={`Halaman ${pdfPage}`}
                  className="w-full h-full object-contain"
                />
              ) : null}
            </div>
            {pdfPageCount > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {Array.from({ length: pdfPageCount }, (_, i) => i + 1).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void projectPdfPage(p)}
                    className={`h-7 min-w-8 px-2 rounded text-xs font-semibold cursor-pointer ${
                      p === pdfPage
                        ? "bg-sky-600 text-white"
                        : "border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {selectedCustom?.slideType === "google_slides" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold">{selectedCustom.name}</h3>
              <button
                type="button"
                onClick={() => {
                  setSequenceNav("slides", null);
                  void projectSlide(
                    "slides",
                    {
                      badge: "GOOGLE SLIDES",
                      title: selectedCustom.name,
                      mediaKind: "iframe",
                      mediaSrc: selectedCustom.contentOrPath,
                    },
                    null,
                  );
                }}
                className="h-9 px-4 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Tayangkan Embed
              </button>
            </div>
            <p className="text-xs text-amber-600 dark:text-amber-400">
              Embed Google Slides memerlukan koneksi internet aktif saat ditayangkan.
            </p>
            <div className="text-[11px] font-mono break-all p-2.5 rounded-md bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              {selectedCustom.contentOrPath}
            </div>
          </div>
        )}
      </div>

      {/* Add Custom Slide Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setAddOpen(false);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label="Tambah Slide Kustom"
            onSubmit={handleSaveCustom}
            className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] overflow-hidden shadow-2xl"
          >
            <header className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <h2 className="font-bold text-sm">Tambah Slide Kustom</h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </header>
            <div className="p-5 space-y-3">
              {formError && (
                <div className="px-3 py-2 rounded-md border border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300 text-xs">
                  {formError}
                </div>
              )}
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-400">Nama Slide</span>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="mis. Warta Gereja"
                  className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-400">Tipe</span>
                <select
                  value={newType}
                  onChange={(e) => {
                    setNewType(e.target.value as CustomSlideType);
                    setNewFile(null);
                    setNewText("");
                  }}
                  className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="markdown">Teks / Markdown</option>
                  <option value="image">Gambar (PNG/JPG/WebP)</option>
                  <option value="pdf">PDF Lokal (Offline)</option>
                  <option value="google_slides">Google Slides (URL Online)</option>
                </select>
              </label>

              {newType === "markdown" && (
                <textarea
                  rows={6}
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  placeholder="# Pengumuman&#10;- Kebaktian doa Jumat 19.00&#10;---&#10;# Slide 2"
                  className="w-full p-2.5 rounded-md border border-slate-300 bg-white text-xs font-mono dark:border-slate-700 dark:bg-slate-950"
                />
              )}

              {newType === "google_slides" && (
                <input
                  type="url"
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  placeholder="https://docs.google.com/presentation/d/.../edit"
                  className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              )}

              {(newType === "image" || newType === "pdf") && (
                <input
                  type="file"
                  accept={newType === "pdf" ? ".pdf,application/pdf" : "image/png,image/jpeg,image/webp,image/gif"}
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setNewFile(f);
                    if (f && !newName.trim()) {
                      setNewName(f.name.replace(/\.[^.]+$/, ""));
                    }
                  }}
                  className="block w-full text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-sky-600 file:text-white file:font-semibold hover:file:bg-sky-700 cursor-pointer"
                />
              )}
            </div>
            <footer className="px-5 py-3 border-t border-[var(--border-subtle)] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                disabled={saving}
                className="h-8 px-3 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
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
      )}
    </div>
  );
}
