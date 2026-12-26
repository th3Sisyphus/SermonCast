import { parseBibleRef, type ParsedBibleRef } from "./bibleRef";
import type { BibleBook } from "../types";

export interface DetectedBibleRef {
  raw: string;
  ref: ParsedBibleRef;
  label: string;
}

export interface ParsedMarkdownSlide {
  index: number;
  title: string | null;
  body: string;
  refs: DetectedBibleRef[];
}

const CANDIDATE_REF_RE =
  /(?:[1-3]\s*)?[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ.\-]{1,20}\s+\d{1,3}(?:\s*:\s*\d{1,3}(?:\s*[-–—]\s*\d{1,3})?)?/g;

function cleanInlineMarkdown(line: string): string {
  return line
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/`(.+?)`/g, "$1")
    .replace(/^\s*[-*]\s+/, "• ")
    .trimEnd();
}

export function findBibleRefsInText(text: string, books: BibleBook[]): DetectedBibleRef[] {
  const seen = new Set<string>();
  const out: DetectedBibleRef[] = [];
  for (const m of text.matchAll(CANDIDATE_REF_RE)) {
    const raw = m[0].trim();
    const parsed = parseBibleRef(raw, books);
    if (!parsed) continue;
    const key = `${parsed.bookNum}:${parsed.chapter}:${parsed.startVerse ?? ""}:${parsed.endVerse ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const book = books.find((b) => b.bookNum === parsed.bookNum);
    const abbr = book?.abbr ?? `K${parsed.bookNum}`;
    const versePart = parsed.startVerse
      ? `:${parsed.startVerse}${parsed.endVerse && parsed.endVerse > parsed.startVerse ? `-${parsed.endVerse}` : ""}`
      : "";
    out.push({
      raw,
      ref: parsed,
      label: `${abbr} ${parsed.chapter}${versePart}`,
    });
  }
  return out;
}

export function splitMarkdownSlides(markdown: string, books: BibleBook[]): ParsedMarkdownSlide[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const chunks: string[][] = [];
  let current: string[] = [];

  const flush = () => {
    const trimmed = current.join("\n").trim();
    if (trimmed) chunks.push(current.slice());
    current = [];
  };

  for (const line of lines) {
    if (/^\s*---+\s*$/.test(line)) {
      flush();
      continue;
    }
    const isHeading = /^#{1,2}\s+/.test(line.trim());
    if (isHeading && current.some((l) => l.trim().length > 0)) {
      flush();
    }
    current.push(line);
  }
  flush();

  return chunks.map((chunkLines, index) => {
    const rawText = chunkLines.join("\n");
    let title: string | null = null;
    const bodyLines: string[] = [];
    for (const rawLine of chunkLines) {
      const t = rawLine.trim();
      if (title === null && /^#{1,2}\s+/.test(t)) {
        title = cleanInlineMarkdown(t.replace(/^#{1,2}\s+/, ""));
      } else if (/^#{3,6}\s+/.test(t)) {
        bodyLines.push(cleanInlineMarkdown(t.replace(/^#{3,6}\s+/, "")));
      } else {
        bodyLines.push(cleanInlineMarkdown(rawLine));
      }
    }
    return {
      index,
      title,
      body: bodyLines.join("\n").trim(),
      refs: findBibleRefsInText(rawText, books),
    };
  });
}

export function normalizeGoogleSlidesUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith("https://docs.google.com/presentation/")) return null;
  if (trimmed.includes("/embed")) return trimmed;
  const base = trimmed.split(/[?#]/)[0];
  const converted = base.replace(/\/(edit|present|preview|pub)$/, "/embed");
  if (converted.endsWith("/embed")) {
    return `${converted}?start=false&loop=false&delayms=60000`;
  }
  return `${converted.replace(/\/$/, "")}/embed?start=false&loop=false&delayms=60000`;
}
