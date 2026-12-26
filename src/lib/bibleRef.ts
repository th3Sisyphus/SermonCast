import type { BibleBook } from "../types";

export interface ParsedBibleRef {
  bookNum: number;
  chapter: number;
  startVerse?: number;
  endVerse?: number;
}

const ALIAS_MAP: Record<string, number> = {
  // Indonesian & common English aliases
  kej: 1, kejadia: 1, gen: 1, genesis: 1,
  kel: 2, exo: 2, exod: 2, exodus: 2,
  im: 3, ima: 3, lev: 3, leviticus: 3,
  bil: 4, num: 4, numbers: 4,
  ul: 5, ula: 5, deu: 5, deut: 5, deuteronomy: 5,
  yos: 6, jos: 6, josh: 6, joshua: 6,
  hak: 7, jdg: 7, judg: 7, judges: 7,
  rut: 8, ruth: 8,
  "1sam": 9, "1sa": 9, "1samuel": 9,
  "2sam": 10, "2sa": 10, "2samuel": 10,
  "1raj": 11, "1ki": 11, "1kings": 11, "1raja": 11,
  "2raj": 12, "2ki": 12, "2kings": 12, "2raja": 12,
  "1taw": 13, "1ch": 13, "1chr": 13, "1chronicles": 13,
  "2taw": 14, "2ch": 14, "2chr": 14, "2chronicles": 14,
  ezr: 15, ezra: 15,
  neh: 16, nehemia: 16, nehemiah: 16,
  est: 17, ester: 17, esther: 17,
  ayb: 18, ayub: 18, job: 18,
  mzm: 19, maz: 19, mazmur: 19, ps: 19, psa: 19, psalm: 19, psalms: 19,
  ams: 20, amsal: 20, pro: 20, prov: 20, proverbs: 20,
  pkh: 21, peng: 21, ecc: 21, eccl: 21, ecclesiastes: 21,
  kid: 22, sng: 22, song: 22,
  yes: 23, isa: 23, isaiah: 23,
  yer: 24, jer: 24, jeremiah: 24,
  rat: 25, lam: 25, lamentations: 25,
  yeh: 26, ezk: 26, eze: 26, ezek: 26, ezekiel: 26,
  dan: 27, daniel: 27,
  hos: 28, hosea: 28,
  yl: 29, yoel: 29, jol: 29, joel: 29,
  am: 30, amos: 30,
  ob: 31, oba: 31, obaja: 31, obadiah: 31,
  yun: 32, yunusu: 32, jon: 32, jonah: 32,
  mi: 33, mik: 33, mikha: 33, mic: 33, micah: 33,
  nah: 34, nam: 34, nahum: 34,
  hab: 35, habakuk: 35, habakkuk: 35,
  zef: 36, zep: 36, zeph: 36, zephaniah: 36,
  hag: 37, hagai: 37, haggai: 37,
  za: 38, zak: 38, zec: 38, zech: 38, zechariah: 38,
  mal: 39, maleakhi: 39, malachi: 39,
  mat: 40, matt: 40, matthew: 40, matius: 40,
  mrk: 41, mk: 41, mark: 41, markus: 41,
  luk: 42, lk: 42, luke: 42, lukas: 42,
  yoh: 43, joh: 43, jn: 43, john: 43, yohanes: 43,
  kis: 44, act: 44, acts: 44,
  rm: 45, rom: 45, roma: 45, romans: 45,
  "1kor": 46, "1co": 46, "1cor": 46, "1korintus": 46, "1corinthians": 46,
  "2kor": 47, "2co": 47, "2cor": 47, "2korintus": 47, "2corinthians": 47,
  gal: 48, galatia: 48, galatians: 48,
  ef: 49, efe: 49, eph: 49, ephesians: 49,
  flp: 50, fil: 50, php: 50, phil: 50, philippians: 50,
  kol: 51, col: 51, colossians: 51,
  "1tes": 52, "1th": 52, "1thess": 52, "1thessalonians": 52,
  "2tes": 53, "2th": 53, "2thess": 53, "2thessalonians": 53,
  "1tim": 54, "1ti": 54, "1timothy": 54,
  "2tim": 55, "2ti": 55, "2timothy": 55,
  tit: 56, titus: 56,
  flm: 57, phm: 57, philemon: 57,
  ibr: 58, heb: 58, hebrews: 58,
  yak: 59, jas: 59, james: 59,
  "1ptr": 60, "1pet": 60, "1pe": 60, "1petrus": 60, "1peter": 60,
  "2ptr": 61, "2pet": 61, "2pe": 61, "2petrus": 61, "2peter": 61,
  "1yoh": 62, "1jn": 62, "1joh": 62, "1john": 62,
  "2yoh": 63, "2jn": 63, "2joh": 63, "2john": 63,
  "3yoh": 64, "3jn": 64, "3joh": 64, "3john": 64,
  yud: 65, jud: 65, jude: 65,
  why: 66, wah: 66, rev: 66, revelation: 66,
};

function normKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function resolveBookNum(rawBook: string, books: BibleBook[]): number | null {
  const key = normKey(rawBook);
  if (!key) return null;

  for (const b of books) {
    if (normKey(b.name) === key || normKey(b.abbr) === key) {
      return b.bookNum;
    }
  }
  if (key in ALIAS_MAP) {
    return ALIAS_MAP[key];
  }
  // Unique prefix match (at least 2 chars) against loaded books.
  if (key.length >= 2) {
    const matches = books.filter(
      (b) => normKey(b.name).startsWith(key) || normKey(b.abbr).startsWith(key),
    );
    if (matches.length === 1) return matches[0].bookNum;
  }
  return null;
}

const REF_RE =
  /^([1-3]?\s*[a-zA-ZÀ-ÿ][a-zA-ZÀ-ÿ\s.\-]*?)\s+(\d{1,3})(?:\s*[:.\s]\s*(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?)?$/;

export function parseBibleRef(input: string, books: BibleBook[]): ParsedBibleRef | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const m = REF_RE.exec(trimmed);
  if (!m) return null;

  const bookNum = resolveBookNum(m[1], books);
  if (bookNum === null) return null;

  let chapter = Number(m[2]);
  if (!Number.isInteger(chapter) || chapter <= 0) return null;

  const bookMeta = books.find((b) => b.bookNum === bookNum);
  if (bookMeta && bookMeta.chapterCount > 0) {
    chapter = Math.min(chapter, bookMeta.chapterCount);
  }

  const startVerse = m[3] ? Number(m[3]) : undefined;
  let endVerse = m[4] ? Number(m[4]) : undefined;
  if (startVerse !== undefined && (!Number.isInteger(startVerse) || startVerse <= 0)) {
    return null;
  }
  if (endVerse !== undefined) {
    if (!Number.isInteger(endVerse) || endVerse <= 0) return null;
    if (startVerse !== undefined && endVerse < startVerse) {
      endVerse = startVerse;
    }
  }

  return { bookNum, chapter, startVerse, endVerse };
}
