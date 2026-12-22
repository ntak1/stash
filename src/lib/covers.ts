import { googleCoverUrl, isbnVariants, lookupIsbn } from './isbn';
import { fetchImage } from './photo';
import { fetchWithTimeout } from './net';
import { normalize } from './text';

export type Cover = { blob: Blob; width: number; height: number } | { url: string };

/** Open Library serves covers by ISBN and answers 404 (with ?default=false) when it has none. */
export function openLibraryCoverUrls(isbn: string): string[] {
  return isbnVariants(isbn).map((i) => `https://covers.openlibrary.org/b/isbn/${i}-L.jpg?default=false`);
}

/** "Dom Casmurro: edição comentada" -> "dom casmurro", for comparing titles across sources. */
function titleKey(s: string): string {
  return normalize(s.split(/[:(\[]/)[0]).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Whether a search result is the same book, so a lookalike never gets someone else's cover. */
export function sameBook(want: { title: string; author?: string }, got: { title?: string; authors?: string[] }): boolean {
  const a = titleKey(want.title);
  const b = titleKey(got.title ?? '');
  if (!a || !b || !(a === b || a.startsWith(b + ' ') || b.startsWith(a + ' '))) return false;
  if (!want.author || !got.authors?.length) return true;
  const surname = normalize(firstAuthor(want.author)).split(/\s+/).pop()!;
  return got.authors.some((n) => normalize(n).includes(surname));
}

const firstAuthor = (authors: string) => authors.split(/[,;&]/)[0].trim();

/** Open Library title search: covers of any edition of the same work. */
export async function searchCoverByTitle(title: string, author?: string): Promise<string[]> {
  const q = new URLSearchParams({ title, limit: '10', fields: 'title,author_name,cover_i' });
  if (author) q.set('author', firstAuthor(author));
  const data = await fetchWithTimeout(`https://openlibrary.org/search.json?${q}`, (res) =>
    res.ok
      ? (res.json() as Promise<{ docs?: { title?: string; author_name?: string[]; cover_i?: number }[] }>)
      : Promise.resolve(null)
  );
  return (data?.docs ?? [])
    .filter((d) => d.cover_i && sameBook({ title, author }, { title: d.title, authors: d.author_name }))
    .map((d) => `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg`);
}

/** Google Books title search, which knows many Brazilian editions that have no ISBN match. */
export async function searchGoogleBooksByTitle(title: string, author?: string): Promise<string[]> {
  const terms = [`intitle:${titleKey(title)}`];
  if (author) terms.push(`inauthor:${normalize(firstAuthor(author)).split(/\s+/).pop()}`);
  const q = new URLSearchParams({ q: terms.join(' '), maxResults: '10', printType: 'books' });
  const data = await fetchWithTimeout(`https://www.googleapis.com/books/v1/volumes?${q}`, (res) =>
    res.ok
      ? (res.json() as Promise<{
          items?: { volumeInfo: { title?: string; authors?: string[]; imageLinks?: { thumbnail?: string } } }[];
        }>)
      : Promise.resolve(null)
  );
  return (data?.items ?? [])
    .map((i) => i.volumeInfo)
    .filter((v) => v.imageLinks?.thumbnail && sameBook({ title, author }, v))
    .map((v) => googleCoverUrl(v.imageLinks!.thumbnail!));
}

/**
 * Amazon's image server answers by ISBN-10 (a book's ASIN) and has covers for most
 * books sold in Brazil. It sends a 1x1 image when it has none, which pickCover skips.
 */
export function amazonCoverUrls(isbn: string): string[] {
  const isbn10 = isbnVariants(isbn).find((i) => i.length === 10);
  return isbn10 ? [`https://m.media-amazon.com/images/P/${isbn10}.01._SCLZZZZZZZ_.jpg`] : [];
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

/** Every cover URL to try for this exact ISBN, best first. */
export function isbnCoverUrls(isbn: string, fromLookup: string[] = []): string[] {
  return [...new Set([...fromLookup, ...openLibraryCoverUrls(isbn), ...amazonCoverUrls(isbn)])];
}

/** Covers of the same title and author in any edition, for when the exact edition has none. */
export async function titleCoverUrls(title: string, author?: string): Promise<string[]> {
  if (!title.trim()) return [];
  const [google, ol] = await Promise.all([
    searchGoogleBooksByTitle(title, author).catch(() => []),
    searchCoverByTitle(title, author).catch(() => [])
  ]);
  return [...new Set([...google.slice(0, 3), ...ol.slice(0, 3)])];
}

/**
 * Finds a cover for a book: first the exact edition by ISBN, then any edition with the
 * same title and author. Pass `info` when the ISBN was already looked up.
 */
export async function findCover(
  book: { isbn?: string; title?: string; authors?: string },
  info?: { title?: string; authors?: string; coverUrls?: string[] } | null,
  canDisplay: (url: string) => Promise<boolean> = imageLoads
): Promise<Cover | null> {
  if (book.isbn) {
    if (info === undefined) info = await lookupIsbn(book.isbn).catch(() => null);
    const exact = await pickCover(isbnCoverUrls(book.isbn, info?.coverUrls), [], canDisplay);
    if (exact) return exact;
  }
  const title = book.title || info?.title;
  if (!title) return null;
  const urls = await titleCoverUrls(title, book.authors || info?.authors);
  return urls.length ? pickCover(urls, [], canDisplay) : null;
}
