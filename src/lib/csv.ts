import type { Collection, FieldDef, FieldValue, Item, Lang } from '../types';

function escape(cell: string): string {
  return /[",\n\r;]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}

export function formatValue(f: FieldDef, v: FieldValue | undefined, lang: Lang): string {
  if (v == null || v === '') return '';
  if (f.type === 'choice' || f.type === 'multichoice') {
    const vals = Array.isArray(v) ? v : [String(v)];
    return vals.map((x) => f.options?.find((o) => o.value === x)?.label[lang] ?? x).join(', ');
  }
  return Array.isArray(v) ? v.join(', ') : String(v);
}

/** One row per item, one column per field, labels in the current language. */
export function toCsv(collection: Collection, items: Item[], lang: Lang): string {
  const fields = collection.fieldDefs;
  const lines = [fields.map((f) => escape(f.label[lang])).join(',')];
  for (const item of items) {
    lines.push(fields.map((f) => escape(formatValue(f, item.values[f.key], lang))).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

/** Parses CSV text (comma or semicolon separated, quoted cells allowed). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** Converts a CSV cell to a field value, matching choice labels in either language. */
export function parseCell(f: FieldDef, raw: string): FieldValue {
  const s = raw.trim();
  if (s === '') return null;
  switch (f.type) {
    case 'number':
    case 'quantity':
    case 'rating': {
      const n = Number(s.replace(',', '.'));
      return Number.isFinite(n) ? n : null;
    }
    case 'choice': {
      const low = s.toLowerCase();
      const o = f.options?.find(
        (x) => x.value === s || x.label['pt-BR'].toLowerCase() === low || x.label.en.toLowerCase() === low
      );
      return o?.value ?? s;
    }
    case 'multichoice':
      return s.split(',').map((x) => parseCell({ ...f, type: 'choice' }, x) as string);
    default:
      return s;
  }
}

/** Guesses which field each CSV column maps to, by label or key. */
export function guessMapping(header: string[], fields: FieldDef[]): (string | null)[] {
  const norm = (x: string) => x.trim().toLowerCase();
  return header.map((h) => {
    const n = norm(h);
    return fields.find((f) => norm(f.key) === n || norm(f.label['pt-BR']) === n || norm(f.label.en) === n)?.key ?? null;
  });
}
