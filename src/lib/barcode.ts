import { fetchWithTimeout } from './net';

/** Digits only. */
export const cleanBarcode = (raw: string) => raw.replace(/\D/g, '');

/** Whether a code is an EAN-13, UPC-A (12 digits) or EAN-8 with a correct check digit. */
export function isValidBarcode(raw: string): boolean {
  const s = cleanBarcode(raw);
  if (!/^\d+$/.test(raw.trim()) || ![8, 12, 13].includes(s.length)) return false;
  let sum = 0;
  for (let i = s.length - 2, w = 3; i >= 0; i--, w = 4 - w) sum += Number(s[i]) * w;
  return (10 - (sum % 10)) % 10 === Number(s[s.length - 1]);
}

/** The same product read as UPC-A (12 digits) or EAN-13 (13, leading 0) compares equal. */
export function sameBarcode(a: unknown, b: unknown): boolean {
  const n = (v: unknown) => {
    const s = cleanBarcode(String(v ?? ''));
    return s.length === 12 ? '0' + s : s;
  };
  return n(a) !== '' && n(a) === n(b);
}

export interface ProductInfo {
  values: Record<string, string | number>;
  coverUrls: string[];
}

type Lookup = (code: string) => Promise<ProductInfo | null>;

async function getJson<T>(url: string): Promise<T | null> {
  return fetchWithTimeout(url, async (res) => {
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  });
}

interface MbRelease {
  id: string;
  score?: number;
  title?: string;
  date?: string;
  'artist-credit'?: { name?: string; joinphrase?: string; artist?: { name?: string } }[];
  'label-info'?: { label?: { name?: string } }[];
  media?: { format?: string }[];
  'release-group'?: { id?: string };
}

function mbFormat(format = ''): string | undefined {
  if (/CD/i.test(format)) return 'cd';
  if (/7"|EP|single/i.test(format)) return 'ep';
  if (/vinyl|LP|12"|10"/i.test(format)) return 'lp';
  if (/cassette/i.test(format)) return 'tape';
  return undefined;
}

/** MusicBrainz knows the barcodes of millions of albums; Cover Art Archive has their covers. */
export const musicBrainz: Lookup = async (code) => {
  const codes = code.length === 13 && code.startsWith('0') ? [code, code.slice(1)] : code.length === 12 ? [code, '0' + code] : [code];
  const q = codes.map((c) => `barcode:${c}`).join(' OR ');
  const r = await getJson<{ releases?: MbRelease[] }>(
    `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(q)}&fmt=json&limit=5`
  );
  const rel = r?.releases?.find((x) => x.title);
  if (!rel?.title) return null;
  const artist = (rel['artist-credit'] ?? []).map((a) => (a.name ?? a.artist?.name ?? '') + (a.joinphrase ?? '')).join('');
  const values: Record<string, string | number> = { title: rel.title };
  if (artist) values.artist = artist;
  const year = Number(rel.date?.slice(0, 4));
  if (year > 0) values.year = year;
  const label = rel['label-info']?.find((li) => li.label?.name)?.label?.name;
  if (label) values.label = label;
  const format = mbFormat(rel.media?.[0]?.format);
  if (format) values.format = format;
  const coverUrls = [`https://coverartarchive.org/release/${rel.id}/front-500`];
  if (rel['release-group']?.id) coverUrls.push(`https://coverartarchive.org/release-group/${rel['release-group'].id}/front-500`);
  return { values, coverUrls };
};

/** Open Products Facts: a free, crowd-sourced database of everyday products, games included. */
export const openProductsFacts: Lookup = async (code) => {
  const r = await getJson<{ status?: number; product?: { product_name?: string; brands?: string; image_front_url?: string; image_url?: string } }>(
    `https://world.openproductsfacts.org/api/v2/product/${code}.json?fields=product_name,brands,image_front_url,image_url`
  );
  const p = r?.status === 1 ? r.product : undefined;
  if (!p?.product_name) return null;
  const img = p.image_front_url ?? p.image_url;
  return { values: { title: p.product_name }, coverUrls: img ? [img] : [] };
};

const sourcesFor: Record<string, Lookup[]> = {
  records: [musicBrainz],
  boardgames: [openProductsFacts],
  switch: [openProductsFacts]
};

/** Whether this kind of collection has an online database to look barcodes up in. */
export const canLookUpBarcode = (templateId: string) => templateId in sourcesFor;

/**
 * Looks a product barcode up in the free databases that fit the collection.
 * Returns null when none knows it; throws only if every source failed.
 */
export async function lookupBarcode(templateId: string, code: string, sources = sourcesFor[templateId] ?? []): Promise<ProductInfo | null> {
  const results = await Promise.allSettled(sources.map((s) => s(code)));
  if (results.length && results.every((r) => r.status === 'rejected')) throw new Error('lookup-failed');
  for (const r of results) if (r.status === 'fulfilled' && r.value) return r.value;
  return null;
}
