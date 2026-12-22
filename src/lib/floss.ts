import { dmcColors, dmcKey, lookupDmc, type DmcColor } from '../data/dmc';
import { normalize } from './text';
import type { FieldValue, Item } from '../types';

export function isDmcBrand(brand: FieldValue | undefined): boolean {
  const b = String(brand ?? '').trim().toUpperCase();
  return b === '' || b === 'DMC';
}

/** False once a color is marked as finished or its skein count is down to zero. */
export function hasThread(item: Item): boolean {
  return item.values.status !== 'out' && item.values.skeins !== 0;
}

/**
 * The collection's item for each DMC color, by `dmcKey`. When a color was added more than once,
 * an entry that still has thread wins.
 */
export function dmcItems(items: Item[]): Map<string, Item> {
  const out = new Map<string, Item>();
  for (const i of items) {
    if (!isDmcBrand(i.values.brand)) continue;
    const key = dmcKey(String(i.values.code ?? ''));
    if (!lookupDmc(key)) continue;
    const cur = out.get(key);
    if (!cur || (!hasThread(cur) && hasThread(i))) out.set(key, i);
  }
  return out;
}

/** Chart colors whose number starts with the query or whose name contains it, the exact number first. */
export function searchDmc(query: string): DmcColor[] {
  const text = normalize(query).trim();
  if (!text) return dmcColors;
  const key = dmcKey(query);
  const exact = lookupDmc(query);
  const rest = dmcColors.filter(
    (c) =>
      c !== exact &&
      ((key !== '' && dmcKey(c.code).startsWith(key)) ||
        normalize(c.name['pt-BR']).includes(text) ||
        normalize(c.name.en).includes(text))
  );
  return exact ? [exact, ...rest] : rest;
}

/**
 * Fills in the name and swatch for a new color code. When the code no longer matches a color,
 * what the previous code had filled in is cleared, but anything typed by hand is kept.
 */
export function fillFromDmc(
  prev: Record<string, FieldValue>,
  code: string,
  lang: 'pt-BR' | 'en'
): { values: Record<string, FieldValue>; hit: boolean } {
  const values: Record<string, FieldValue> = { ...prev, code };
  if (!isDmcBrand(prev.brand)) return { values, hit: false };
  const hit = lookupDmc(code);
  if (hit) return { values: { ...values, colorName: hit.name[lang], hex: hit.hex }, hit: true };
  const old = lookupDmc(String(prev.code ?? ''));
  if (old) {
    if (Object.values(old.name).includes(String(prev.colorName ?? ''))) values.colorName = null;
    if (prev.hex === old.hex) values.hex = null;
  }
  return { values, hit: false };
}
