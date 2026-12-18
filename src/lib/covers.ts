import { isbnVariants, lookupIsbn } from './isbn';
import { fetchImage } from './photo';
import { fetchWithTimeout } from './net';

export type Cover = { blob: Blob; width: number; height: number } | { url: string };

/** Open Library serves covers by ISBN and answers 404 (with ?default=false) when it has none. */
export function openLibraryCoverUrls(isbn: string): string[] {
  return isbnVariants(isbn).map((i) => `https://covers.openlibrary.org/b/isbn/${i}-L.jpg?default=false`);
}

/** Open Library title search, for books saved without an ISBN. */
export async function searchCoverByTitle(title: string, author?: string): Promise<string | null> {
  const q = new URLSearchParams({ title, limit: '5', fields: 'title,author_name,cover_i' });
  if (author) q.set('author', author.split(',')[0].trim());
  const data = await fetchWithTimeout(`https://openlibrary.org/search.json?${q}`, (res) =>
    res.ok ? (res.json() as Promise<{ docs?: { cover_i?: number }[] }>) : Promise.resolve(null)
  );
  if (!data) return null;
  const hit = data.docs?.find((d) => d.cover_i);
  return hit ? `https://covers.openlibrary.org/b/id/${hit.cover_i}-L.jpg` : null;
}

/** Whether the browser can display an image from this URL (needs no download permission). */
export function imageLoads(url: string, timeoutMs = 8000): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(false), timeoutMs);
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      clearTimeout(timer);
      resolve(img.naturalWidth >= 40 && img.naturalHeight >= 40);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    img.src = url;
  });
}

/**
 * Tries each URL in order and keeps the first image that can be downloaded and
 * stored on the device, so it works offline and goes into backups. Some hosts
 * (Google Books) don't allow downloads from other sites; then the first URL that
 * displays is kept and shown directly.
 */
export async function pickCover(
  urls: string[],
  fallbackUrls: string[] = [],
  canDisplay: (url: string) => Promise<boolean> = imageLoads
): Promise<Cover | null> {
  const all = [...urls, ...fallbackUrls];
  for (const url of all) {
    try {
      const img = await fetchImage(url);
      if (img.width >= 40 && img.height >= 40) return img;
    } catch {
      /* try the next one */
    }
  }
  for (const url of all) if (await canDisplay(url)) return { url };
  return null;
}

/** Finds a cover for a book from its ISBN, or from its title and author when it has no ISBN. */
export async function findCover(book: { isbn?: string; title?: string; authors?: string }): Promise<Cover | null> {
  if (book.isbn) {
    const info = await lookupIsbn(book.isbn).catch(() => null);
    return pickCover(info?.coverUrls ?? [], openLibraryCoverUrls(book.isbn));
  }
  if (book.title) {
    const url = await searchCoverByTitle(book.title, book.authors).catch(() => null);
    return url ? pickCover([url]) : null;
  }
  return null;
}
