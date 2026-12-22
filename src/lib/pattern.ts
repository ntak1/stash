import { dmcKey, lookupDmc } from '../data/dmc';
import { hasThread, isDmcBrand } from './floss';
import { normalize } from './text';
import type { Item } from '../types';

export interface PatternColor {
  code: string;
  /** Skeins the pattern asks for; null when the list doesn't say. */
  skeins: number | null;
}

export interface ParsedPattern {
  colors: PatternColor[];
  /** Lines with numbers in them that no color was read from. */
  ignored: string[];
}

export interface PatternRow {
  code: string;
  name: { 'pt-BR': string; en: string } | null;
  hex: string;
  need: number;
  have: number;
  buy: number;
  low: boolean;
  inChart: boolean;
}

export interface ShoppingList {
  buy: PatternRow[];
  /** Enough skeins, but marked as running low. */
  low: PatternRow[];
  have: PatternRow[];
}

/** The chart's spelling of a color number, or a tidied-up version of one that isn't in it. */
const chartCode = (code: string) => lookupDmc(code)?.code ?? dmcKey(code);

/** Threads patterns call by name instead of a number. */
const WORD_CODES: Record<string, string> = { blanc: 'BLANC', white: 'BLANC', branco: 'BLANC', ecru: 'ECRU', cru: 'ECRU' };

const CODE = /^(?:B5200|[ES]\d{3,4}|\d{1,4})$/i;
const UNIT = '(?:skeins?|sk|meadas?|novelos?)';
const NUM = '(?:\\d+/\\d+|\\d+(?:\\.\\d+)?)';
const QTY = [
  new RegExp(`(${NUM})\\s*${UNIT}(?![\\p{L}\\d])`, 'iu'),
  new RegExp(`(?<![\\p{L}])${UNIT}\\s*[:=]?\\s*(${NUM})(?![\\d])`, 'iu'),
  /(?<=[\s)])x\s*(\d{1,2})(?![\p{L}\d])/iu,
  /(?<![\p{L}\d])(\d{1,2})\s*x(?=\s*(?:dmc\s*)?[a-z]?\d)/iu,
  /\(\s*(\d{1,2})\s*\)/
];
const MEASURE =
  /(?:\d{1,3}(?:[.,]\d{3})+|\d+(?:[./]\d+)?)\s*(?:stitches|stitch|sts?|pontos?|pts|cruzes|strands?|fios?|cabos?|metros?|meters?|yards?|yds?|inch(?:es)?|cm|mm|m|in|ct|count|colou?rs|cores|%)(?![\p{L}\d])/giu;
const DIMENSIONS = /\d{2,4}\s*x\s*\d{3,4}(?!\d)/gi;
const FABRIC = /(?<!\p{L})(?:aida|evenweave|linen|linho|etamine|tecido|fabric|copyright)(?!\p{L})|©/iu;
const HEAD_SKEINS = /^(?:skeins?|meadas?|novelos?|qty|quantity|qtde?\.?|quantidade)$/;
const HEAD_CODE = /^(?:dmc|code|color code|colou?r|number|no\.?|numero|codigo|cor|floss|linha)$/;

function toSkeins(s: string): number {
  const [a, b] = s.split('/').map(Number);
  return Math.max(1, Math.ceil(b ? a / b : a));
}

function takeQuantity(s: string): [string, number | null] {
  for (const re of QTY) {
    const m = s.match(re);
    if (m) return [s.replace(re, ' '), toSkeins(m[1])];
  }
  return [s, null];
}

/** Whether a line starts with one of the chart's own words for that color, e.g. "3 Tin". */
function namedLikeChart(code: string, words: string[]): boolean {
  const c = lookupDmc(code);
  if (!c) return false;
  const names = normalize(`${c.name.en} ${c.name['pt-BR']}`).split(/[^a-z]+/);
  return words.some((w) => w.length > 2 && names.includes(normalize(w)));
}

/** Reads one entry, such as "● 310 Black 2 skeins", "310 321 666" or "310 + 3371". */
function readEntry(raw: string, letterSymbols: boolean): { codes: string[]; skeins: number | null; words: boolean } {
  const [noQty, qty] = takeQuantity(raw.replace(MEASURE, ' '));
  let s = noQty
    .replace(/(?<!\p{L})anchor\s*[:#]?\s*\d+/giu, ' ')
    .replace(/^[^\p{L}\d]+/u, '')
    .replace(/^\d{1,3}[.)]\s+/, '');
  const dmc = /(?<!\p{L})dmc/iu.test(s);
  // "DMC 310" says where the number is, whatever symbol or label comes first.
  const afterDmc = s.match(/(?<!\p{L})dmc\s*[:#-]?\s*(?=[bes]?\s?\d|blanc|ecru|white)/iu);
  if (afterDmc) s = s.slice(afterDmc.index! + afterDmc[0].length);
  if (!letterSymbols) s = s.replace(/^([ES])\s+(?=\d{3,4}(?!\d))/i, '$1');
  const tokens = s.split(/[^\p{L}\d]+/u).filter((x) => x && !/^(?:dmc|and|e|of|de)$/i.test(x));
  // Every one- and two-digit color is in the chart, so other small numbers are something else.
  const isCode = (x: string | undefined): boolean => !!x && CODE.test(x) && (x.length > 2 || !!lookupDmc(x));
  const words = tokens.filter((x) => !isCode(x) && x.length > 1);
  const result = (codes: string[], skeins = qty) => ({ codes, skeins, words: words.length > 0 });

  if (!tokens.length) return result([]);

  if (tokens.every(isCode)) {
    // "310 2" or "310 2 1250": color, skeins, stitches.
    if (tokens.length > 1 && tokens.length <= 3 && tokens[0].length > 2 && /^[1-9]$/.test(tokens[1])) {
      return result([tokens[0]], qty ?? Number(tokens[1]));
    }
    // "310 1250": the second number is a stitch count, not a color.
    if (tokens.length === 2 && !/[+/&]/.test(s) && lookupDmc(tokens[0]) && !lookupDmc(tokens[1])) {
      return result([tokens[0]]);
    }
    return result(tokens);
  }

  // Skip a one-character chart symbol or a row number before the color.
  let at = 0;
  if (tokens[0].length <= 2 && isCode(tokens[1]) && tokens[1].length > 2) at = 1;
  else if (tokens[0].length === 1 && isCode(tokens[1])) at = 1;
  const lead = tokens[at];
  if (isCode(lead)) {
    const short = /^\d{1,2}$/.test(lead);
    if (!short || dmc || lead.startsWith('0') || namedLikeChart(lead, words)) {
      const blend = s.match(/(?<![\p{L}\d])((?:B|E|S)?\d{2,4})\s*[+/&]\s*((?:B|E|S)?\d{2,4})(?![\p{L}\d])/iu);
      return result(blend && blend[1] === lead ? [blend[1], blend[2]] : [lead]);
    }
  }

  const numbered = tokens.find((x) => isCode(x) && !/^\d{1,2}$/.test(x) && lookupDmc(x));
  if (numbered) return result([numbered]);

  // "Blanc", "Ecru" and "White" have no number.
  const first = tokens.findIndex((x) => x.length > 1);
  const word = WORD_CODES[normalize(tokens[first] ?? '')];
  const others = tokens.slice(first + 1).filter((x) => x.length > 1 && !isCode(x));
  if (word && (/^(?:blanc|ecru)$/i.test(tokens[first]) || others.every((x) => WORD_CODES[normalize(x)]))) {
    return result([word]);
  }
  return result([]);
}

/**
 * Reads the DMC colors out of a pattern's color list pasted from a PDF, a web
 * page, a spreadsheet or a message. Stitch counts, strands and fabric are skipped.
 */
export function parsePattern(text: string): ParsedPattern {
  const found = new Map<string, PatternColor>();
  const ignored: string[] = [];
  const add = (code: string, skeins: number | null) => {
    const key = chartCode(code);
    const cur = found.get(key);
    // A color listed twice (stitches and backstitch) needs the skeins of both.
    if (!cur) found.set(key, { code: key, skeins });
    else if (skeins != null) cur.skeins = (cur.skeins ?? 0) + skeins;
  };

  const lines = text
    .replace(/[×✕]/g, 'x')
    .replace(new RegExp(`(?<!\\d)(\\d),(\\d{1,2})(?=\\s*${UNIT})`, 'gi'), '$1.$2')
    .split(/\r?\n/);
  const letterSymbols = lines.some((l) => /^\s*(?![ES]\s)[A-Z]\s+(?:DMC\s*)?\d{3,4}(?!\d)/i.test(l));
  let codeCol = -1;
  let skeinCol = -1;
  let nameAlone = false;

  for (const line of lines) {
    if (!line.trim()) continue;
    const before = found.size;
    let read = false;

    if (line.includes('\t')) {
      const cells = line.split('\t').map((x) => x.trim());
      const heads = cells.map(normalize);
      if (!/\d/.test(line) && heads.some((h) => HEAD_CODE.test(h) || HEAD_SKEINS.test(h))) {
        codeCol = heads.indexOf('dmc') >= 0 ? heads.indexOf('dmc') : heads.findIndex((h) => HEAD_CODE.test(h));
        skeinCol = heads.findIndex((h) => HEAD_SKEINS.test(h));
        continue;
      }
      const code = codeCol >= 0 ? readEntry(`DMC ${cells[codeCol] ?? ''}`, letterSymbols) : null;
      if (code?.codes.length) {
        const n = skeinCol >= 0 ? cells[skeinCol]?.replace(',', '.').match(/\d+(?:\.\d+)?/)?.[0] : undefined;
        for (const c of code.codes) add(c, n && Number(n) > 0 ? toSkeins(n) : code.skeins);
        continue;
      }
    }

    if (FABRIC.test(line) && !/^[^\p{L}\d]*(?:dmc\s*)?[bes]?\d{3,4}(?!\d)/iu.test(line)) {
      if (/\d/.test(line)) ignored.push(line.trim());
      continue;
    }

    const cleaned = line
      .replace(DIMENSIONS, ' ')
      .replace(MEASURE, ' ')
      .replace(/^[^\d:]{0,40}:\s*/, (m) => (/(?<!\p{L})dmc/iu.test(m) ? 'DMC ' : ' '));

    // PDFs can put every cell on its own line: "310", "Black", "2", "1250". After a line with only
    // a name, a small number or one outside the chart is a quantity.
    if (!/\d/.test(line)) nameAlone = readEntry(line, letterSymbols).codes.length === 0;
    else if (nameAlone && /^\s*\d+\s*$/.test(line) && (/^\s*[1-9]\d?\s*$/.test(line) || !lookupDmc(line))) {
      ignored.push(line.trim());
      continue;
    } else nameAlone = false;

    let last: string[] = [];
    let named = false;
    for (const part of cleaned.split(/[,;]/)) {
      const e = readEntry(part, letterSymbols);
      // "310, Black, 2": a bare number after the name isn't another color.
      if (e.codes.length && (!named || e.words)) {
        for (const c of e.codes) add(c, e.skeins);
        last = e.codes;
        read = true;
      } else if (!e.codes.length) {
        if (e.skeins != null) for (const c of last) add(c, e.skeins);
        if (e.words && last.length) named = true;
      }
    }
    if (!read && found.size === before && /\d/.test(line)) ignored.push(line.trim());
  }
  return { colors: [...found.values()], ignored };
}

/** Compares a pattern with the floss in a collection. Other brands' numbers are different colors. */
export function compareWithStash(
  colors: PatternColor[],
  items: Item[],
  needs: Record<string, number> = {}
): ShoppingList {
  const owned = new Map<string, { have: number; low: boolean; item: Item }>();
  for (const item of items) {
    const code = String(item.values.code ?? '').trim();
    if (!code || !isDmcBrand(item.values.brand)) continue;
    const { skeins, status } = item.values;
    // An item saved without a skein count is still one you own.
    const n = !hasThread(item) ? 0 : skeins == null || skeins === '' ? 1 : Number(skeins) || 0;
    const low = n > 0 && status === 'low';
    const key = dmcKey(code);
    const cur = owned.get(key);
    // With two entries for a color, it's only running low if every one is.
    if (!cur) owned.set(key, { have: n, low, item });
    else owned.set(key, { have: cur.have + n, low: n === 0 ? cur.low : cur.have === 0 ? low : cur.low && low, item: cur.item });
  }

  const out: ShoppingList = { buy: [], low: [], have: [] };
  for (const c of colors) {
    const chart = lookupDmc(c.code);
    const own = owned.get(dmcKey(c.code));
    const need = needs[c.code] ?? c.skeins ?? 1;
    const have = own?.have ?? 0;
    const ownName = String(own?.item.values.colorName ?? '');
    const row: PatternRow = {
      code: c.code,
      name: chart?.name ?? (ownName ? { 'pt-BR': ownName, en: ownName } : null),
      hex: String(own?.item.values.hex ?? '') || chart?.hex || '',
      need,
      have,
      buy: Math.max(0, need - have),
      low: own?.low ?? false,
      inChart: !!chart
    };
    (row.buy > 0 ? out.buy : row.low ? out.low : out.have).push(row);
  }
  const coll = new Intl.Collator('en', { numeric: true });
  for (const list of Object.values(out) as PatternRow[][]) list.sort((a, b) => coll.compare(a.code, b.code));
  return out;
}
