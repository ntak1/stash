export interface BookInfo {
  title?: string;
  authors?: string;
  publisher?: string;
  year?: number;
  coverUrl?: string;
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
  if (s.length === 13 && /^\d+$/.test(s)) {
    let sum = 0;
    for (let i = 0; i < 13; i++) sum += Number(s[i]) * (i % 2 ? 3 : 1);
    return sum % 10 === 0;
  }
  return false;
}

/** Looks up a book on Open Library. Only the ISBN leaves the device. */
export async function lookupIsbn(raw: string): Promise<BookInfo | null> {
  const isbn = cleanIsbn(raw);
  const res = await fetch(
    `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const b = data[`ISBN:${isbn}`];
  if (!b) return null;
  const year = Number(String(b.publish_date ?? '').match(/\d{4}/)?.[0]);
  return {
    title: b.title,
    authors: (b.authors ?? []).map((a: { name: string }) => a.name).join(', ') || undefined,
    publisher: b.publishers?.[0]?.name,
    year: Number.isFinite(year) && year > 0 ? year : undefined,
    coverUrl: b.cover?.large ?? b.cover?.medium
  };
}
