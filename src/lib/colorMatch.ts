import { dmcKey, lookupDmc } from '../data/dmc';
import { hasThread, isDmcBrand } from './floss';
import type { PatternRow } from './pattern';
import type { Item } from '../types';

type Lab = [number, number, number];

export function hexToLab(hex: string): Lab | null {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex.trim());
  if (!m) return null;
  const [r, g, b] = m.slice(1).map((x) => {
    const v = parseInt(x, 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  const z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** CIEDE2000: how different two colors look to a person. About 2 is barely visible, 10 is clearly another shade. */
export function colorDistance([L1, a1, b1]: Lab, [L2, a2, b2]: Lab): number {
  const rad = Math.PI / 180;
  const c7 = ((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2) ** 7;
  const G = 0.5 * (1 - Math.sqrt(c7 / (c7 + 25 ** 7)));
  const [ap1, ap2] = [a1 * (1 + G), a2 * (1 + G)];
  const [C1, C2] = [Math.hypot(ap1, b1), Math.hypot(ap2, b2)];
  const hue = (a: number, b: number) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360);
  const [h1, h2] = [hue(ap1, b1), hue(ap2, b2)];
  const gray = C1 * C2 === 0;
  let dh = gray ? 0 : h2 - h1;
  if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dL = L2 - L1;
  const dC = C2 - C1;
  const dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * rad);
  const L = (L1 + L2) / 2;
  const C = (C1 + C2) / 2;
  let h = h1 + h2;
  if (!gray) h = Math.abs(h1 - h2) <= 180 ? h / 2 : h < 360 ? (h + 360) / 2 : (h - 360) / 2;
  const T =
    1 -
    0.17 * Math.cos((h - 30) * rad) +
    0.24 * Math.cos(2 * h * rad) +
    0.32 * Math.cos((3 * h + 6) * rad) -
    0.2 * Math.cos((4 * h - 63) * rad);
  const SL = 1 + (0.015 * (L - 50) ** 2) / Math.sqrt(20 + (L - 50) ** 2);
  const SC = 1 + 0.045 * C;
  const SH = 1 + 0.015 * C * T;
  const RT =
    -2 * Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((h - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

export interface Swap {
  item: Item;
  hex: string;
  distance: number;
  closeness: 'close' | 'similar' | 'different';
}

/** Further apart than this, an owned color isn't worth suggesting. */
const MAX_DISTANCE = 15;

/**
 * The closest owned color for each pattern color there is none of. An owned color
 * stands in for one pattern color only, and never for one the pattern already uses,
 * so two shades in the design don't become the same.
 */
export function suggestSwaps(rows: PatternRow[], items: Item[]): Map<string, Swap> {
  const used = new Set(rows.map((r) => dmcKey(r.code)));
  const owned = new Map<string, { item: Item; hex: string; lab: Lab }>();
  for (const item of items) {
    if (!hasThread(item)) continue;
    const dmc = isDmcBrand(item.values.brand);
    const key = dmc ? dmcKey(String(item.values.code ?? '')) : item.id;
    if (used.has(key) || owned.has(key)) continue;
    const hex = String(item.values.hex ?? '') || (dmc ? lookupDmc(key)?.hex : '') || '';
    const lab = hexToLab(hex);
    if (lab) owned.set(key, { item, hex, lab });
  }

  const pairs: { code: string; key: string; distance: number }[] = [];
  for (const r of rows) {
    const lab = r.have === 0 ? hexToLab(r.hex) : null;
    if (!lab) continue;
    for (const [key, o] of owned) {
      const distance = colorDistance(lab, o.lab);
      if (distance <= MAX_DISTANCE) pairs.push({ code: r.code, key, distance });
    }
  }
  pairs.sort((a, b) => a.distance - b.distance);

  const out = new Map<string, Swap>();
  const taken = new Set<string>();
  for (const { code, key, distance } of pairs) {
    if (out.has(code) || taken.has(key)) continue;
    taken.add(key);
    const { item, hex } = owned.get(key)!;
    out.set(code, { item, hex, distance, closeness: distance < 5 ? 'close' : distance < 10 ? 'similar' : 'different' });
  }
  return out;
}
