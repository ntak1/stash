import type { Lang } from '../types';

export function formatDate(ts: number | string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ts));
}

export function formatRelative(ts: number, lang: Lang): string {
  const diff = (ts - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
  return formatDate(ts, lang);
}

export function formatBytes(n: number, lang: Lang): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(n)} ${units[i]}`;
}

export function unitLabel(count: number, unit: { 'pt-BR': [string, string]; en: [string, string] }, lang: Lang) {
  const rule = new Intl.PluralRules(lang).select(count);
  const word = rule === 'one' ? unit[lang][0] : unit[lang][1];
  return `${new Intl.NumberFormat(lang).format(count)} ${word}`;
}
