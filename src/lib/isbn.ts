import { fetchWithTimeout } from './net';
export interface BookInfo {
  title?: string;
  authors?: string;
  publisher?: string;
  year?: number;
  coverUrl?: string;
  /** Every cover image URL the sources offered, best first. */
  coverUrls?: string[];
}

export function cleanIsbn(s: string): string {
  return s.replace(/[^0-9Xx]/g, '').toUpperCase();
}

export function isValidIsbn(raw: string): boolean {
  const s = cleanIsbn(raw);
  if (s.length === 10) {
    let sum = 0;
    for (let i = 0; i < 10; i++) {
      const c = s[i];
      const v = c === 'X' ? (i === 9 ? 10 : NaN) : Number(c);
      sum += v * (10 - i);
    }
    return sum % 11 === 0;
  }
  if (s.length === 13 && /^97[89]\d+$/.test(s)) {
    let sum = 0;
    for (let i = 0; i < 13; i++) sum += Number(s[i]) * (i % 2 ? 3 : 1);
    return sum % 10 === 0;
  }
  return false;
}

type Lookup = (isbn: string) => Promise<BookInfo | null>;

const yearOf = (s: unknown): number | undefined => {
  const y = Number(String(s ?? '').match(/\d{4}/)?.[0]);
  return Number.isFinite(y) && y > 0 ? y : undefined;
};
const https = (u?: string) => u?.replace(/^http:/, 'https:');

/** A Google Books thumbnail link, upgraded to HTTPS, without the page curl and at full size. */
export const googleCoverUrl = (thumb: string) =>
  thumb.replace(/^http:/, 'https:').replace('&edge=curl', '').replace('zoom=1', 'zoom=0');

async function getJson(url: string): Promise<unknown | null> {
  return fetchWithTimeout(url, async (res) => {
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  });
}

/** BrasilAPI combines Brazilian sources (CBL, Mercado Editorial) with Open Library and Google Books. */
const brasilApi: Lookup = async (isbn) => {
  const b = (await getJson(`https://brasilapi.com.br/api/isbn/v1/${isbn}`)) as {
    title?: string;
    subtitle?: string;
    authors?: string[];
    publisher?: string;
    year?: number;
    cover_url?: string;
  } | null;
  if (!b?.title) return null;
  return {
    title: b.subtitle ? `${b.title}: ${b.subtitle}` : b.title,
    authors: b.authors?.join(', ') || undefined,
    publisher: b.publisher || undefined,
    year: yearOf(b.year),
    coverUrl: https(b.cover_url ?? undefined)
  };
};

const googleBooks: Lookup = async (isbn) => {
  const r = (await getJson(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`)) as {
    items?: {
      volumeInfo: {
        title?: string;
        subtitle?: string;
        authors?: string[];
        publisher?: string;
        publishedDate?: string;
        imageLinks?: { thumbnail?: string };
      };
    }[];
  } | null;
  const v = r?.items?.[0]?.volumeInfo;
  if (!v?.title) return null;
  return {
    title: v.subtitle ? `${v.title}: ${v.subtitle}` : v.title,
    authors: v.authors?.join(', ') || undefined,
    publisher: v.publisher,
    year: yearOf(v.publishedDate),
    coverUrl: v.imageLinks?.thumbnail ? googleCoverUrl(v.imageLinks.thumbnail) : undefined
  };
};

const openLibrary: Lookup = async (isbn) => {
  const data = (await getJson(
    `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`
  )) as Record<string, {
    title?: string;
    authors?: { name: string }[];
    publishers?: { name: string }[];
    publish_date?: string;
    cover?: { large?: string; medium?: string };
  }> | null;
  const b = data?.[`ISBN:${isbn}`];
  if (!b?.title) return null;
  return {
    title: b.title,
    authors: (b.authors ?? []).map((a) => a.name).join(', ') || undefined,
    publisher: b.publishers?.[0]?.name,
    year: yearOf(b.publish_date),
    coverUrl: b.cover?.large ?? b.cover?.medium
  };
};

/** ISBN-10 and ISBN-13 forms of the same book, since sources index one or the other. */
export function isbnVariants(raw: string): string[] {
  const s = cleanIsbn(raw);
  if (s.length === 10) {
    const core = '978' + s.slice(0, 9);
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 ? 3 : 1);
    return [s, core + ((10 - (sum % 10)) % 10)];
  }
  if (s.length === 13 && s.startsWith('978')) {
    const core = s.slice(3, 12);
    let sum = 0;
    for (let i = 0; i < 9; i++) sum += Number(core[i]) * (10 - i);
    const c = (11 - (sum % 11)) % 11;
    return [s, core + (c === 10 ? 'X' : String(c))];
  }
  return [s];
}

/**
 * Looks up a book by ISBN in BrasilAPI, Google Books and Open Library, in that order,
 * filling gaps from later sources. Only the ISBN leaves the device.
 * Returns null when no source knows the book; throws only if every source failed.
 */
export async function lookupIsbn(raw: string, sources: Lookup[] = [brasilApi, googleBooks, openLibrary]): Promise<BookInfo | null> {
  const isbns = isbnVariants(raw);
  const results = await Promise.allSettled(
    sources.map(async (src) => {
      for (const isbn of isbns) {
        const r = await src(isbn);
        if (r) return r;
      }
      return null;
    })
  );
  if (results.every((r) => r.status === 'rejected')) throw new Error('lookup-failed');
  let info: BookInfo | null = null;
  const coverUrls: string[] = [];
  for (const r of results) {
    if (r.status !== 'fulfilled' || !r.value) continue;
    if (r.value.coverUrl) coverUrls.push(r.value.coverUrl);
    info = info ? { ...r.value, ...Object.fromEntries(Object.entries(info).filter(([, v]) => v != null)) } : r.value;
  }
  return info && coverUrls.length ? { ...info, coverUrls } : info;
}
