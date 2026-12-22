import raw from './dmc.json';

export interface DmcColor {
  code: string;
  hex: string;
  name: { 'pt-BR': string; en: string };
}

/**
 * DMC six-strand cotton (Mouliné Spécial, art. 117): the 489 solid colors, ordered by color family.
 * Variegated, metallic, satin and Étoile threads are not included. Hex values are on-screen
 * approximations from craft-color-codes by MakeBead (CC BY 4.0), not official DMC data. The
 * Portuguese names are our translations of the English ones.
 */
export const dmcColors: DmcColor[] = (raw as [string, string, string, string][])
  .map(([code, hex, pt, en]) => ({ code, hex, name: { 'pt-BR': pt, en } }));

const ALIASES: Record<string, string> = {
  WHITE: 'BLANC',
  BRANCO: 'BLANC',
  CRU: 'ECRU',
  '5200': 'B5200'
};

/** One spelling per color: "dmc 3", "03" and "3" are the same thread, and so are "White" and "Blanc". */
export function dmcKey(code: string): string {
  const s = code
    .toUpperCase()
    .replace(/^\s*DMC\b/, '')
    .replace(/[\s#.]+/g, '')
    .replace(/^0+(?=\d)/, '');
  return ALIASES[s] ?? s;
}

const byKey = new Map(dmcColors.map((c) => [dmcKey(c.code), c]));

export function lookupDmc(code: string): DmcColor | undefined {
  return byKey.get(dmcKey(code));
}
