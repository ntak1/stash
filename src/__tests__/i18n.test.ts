import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ptBR from '../i18n/locales/pt-BR.json';
import en from '../i18n/locales/en.json';
import { templates } from '../templates';

function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]
  );
}

/** Collects every literal t('...') key used in the source. */
function usedKeys(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__') out.push(...usedKeys(p));
    } else if (/\.tsx?$/.test(entry.name)) {
      for (const m of readFileSync(p, 'utf8').matchAll(/\bt\('([a-zA-Z_.]+)'/g)) out.push(m[1]);
    }
  }
  return out;
}

describe('translations', () => {
  it('pt-BR and en have the same keys', () => {
    expect(keys(en).sort()).toEqual(keys(ptBR).sort());
  });

  it('every key used in the code exists in both languages', () => {
    const all = new Set(keys(ptBR).map((k) => k.replace(/_(one|other)$/, '')));
    const missing = [...new Set(usedKeys(join(__dirname, '..')))].filter((k) => !all.has(k));
    expect(missing).toEqual([]);
  });

  it('every template, field and option has both labels', () => {
    for (const t of templates) {
      expect(t.name['pt-BR'] && t.name.en).toBeTruthy();
      expect(ptBR.templates).toHaveProperty(t.id);
      for (const f of t.fieldDefs) {
        expect(f.label['pt-BR'] && f.label.en, `${t.id}.${f.key}`).toBeTruthy();
        for (const o of f.options ?? []) expect(o.label['pt-BR'] && o.label.en).toBeTruthy();
      }
      expect(t.fieldDefs.some((f) => f.key === t.titleKey)).toBe(true);
    }
  });

  it('every field type has a label', () => {
    const types = new Set(templates.flatMap((t) => t.fieldDefs.map((f) => f.type)));
    for (const ty of types) expect(ptBR.fieldType).toHaveProperty(ty);
  });
});
