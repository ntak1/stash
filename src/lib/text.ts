/** Lower-case and strip accents, so "Ação" matches "acao". */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

export function uuid(): string {
  return crypto.randomUUID();
}
