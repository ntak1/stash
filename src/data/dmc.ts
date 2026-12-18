import raw from './dmc.json';

export interface DmcColor {
  code: string;
  hex: string;
  name: { 'pt-BR': string; en: string };
}

/**
 * Starter DMC chart. Hex values are close approximations for on-screen swatches,
 * not official DMC data. Extend this file to cover the full ~500-color range.
 */
export const dmcColors: DmcColor[] = (raw as [string, string, string, string][])
  .map(([code, hex, pt, en]) => ({ code, hex, name: { 'pt-BR': pt, en } }));

const byCode = new Map(dmcColors.map((c) => [c.code.toUpperCase(), c]));

export function lookupDmc(code: string): DmcColor | undefined {
  return byCode.get(code.trim().toUpperCase());
}
