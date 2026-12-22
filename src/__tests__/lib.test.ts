import { describe, expect, it } from 'vitest';
import { amazonCoverUrls, findCover, openLibraryCoverUrls, pickCover, sameBook } from '../lib/covers';
import { ScanConfirmer } from '../lib/scanConfirm';
import { normalize } from '../lib/text';
import { cleanIsbn, isValidIsbn, isbnVariants, lookupIsbn } from '../lib/isbn';
import { guessMapping, parseCell, parseCsv, toCsv } from '../lib/csv';
import { dmcColors, dmcKey, lookupDmc } from '../data/dmc';
import { dmcItems, fillFromDmc, hasThread, searchDmc } from '../lib/floss';
import { getTemplate } from '../templates';
import { buildSearchText } from '../db/repo';
import type { Collection, Item } from '../types';

const floss = getTemplate('floss');
const collection: Collection = {
  id: 'c1',
  name: 'Linhas',
  templateId: 'floss',
  icon: floss.icon,
  color: floss.color,
  fieldDefs: floss.fieldDefs,
  view: floss.view,
  titleKey: floss.titleKey,
  subtitleKey: floss.subtitleKey,
  sortOrder: 0,
  archived: false,
  createdAt: 1,
  updatedAt: 1
};

describe('search text', () => {
  it('ignores accents and case', () => {
    expect(normalize('Ação Linha')).toBe('acao linha');
  });
  it('indexes choice labels in both languages', () => {
    const s = buildSearchText({ code: '3865', status: 'low', colorName: 'Marfim' }, floss.fieldDefs);
    expect(s).toContain('3865');
    expect(s).toContain('acabando');
    expect(s).toContain('low');
    expect(s).toContain('marfim');
  });
});

describe('ISBN', () => {
  it('validates ISBN-13 and ISBN-10', () => {
    expect(isValidIsbn('9780306406158')).toBe(false);
    expect(isValidIsbn('9780306406157')).toBe(true);
    expect(isValidIsbn('0-306-40615-2')).toBe(true);
    expect(isValidIsbn('123')).toBe(false);
    // A valid EAN-13 product barcode that isn't a book (ISBNs start with 978 or 979).
    expect(isValidIsbn('9766955353035')).toBe(false);
  });
  it('cleans separators', () => {
    expect(cleanIsbn('978-0-306-40615-7')).toBe('9780306406157');
  });
});

describe('DMC chart', () => {
  it('finds a color by code', () => {
    expect(lookupDmc('310')?.name.en).toBe('Black');
    expect(lookupDmc('b5200')?.hex).toBe('#FFFFFF');
    expect(lookupDmc('99999')).toBeUndefined();
  });

  it('has the 489 solid colors, each once, with both names and a valid swatch', () => {
    expect(new Set(dmcColors.map((c) => dmcKey(c.code))).size).toBe(489);
    expect(dmcColors).toHaveLength(489);
    for (const c of dmcColors) {
      expect(c.hex, c.code).toMatch(/^#[0-9A-F]{6}$/);
      expect(c.name['pt-BR'] && c.name.en, c.code).toBeTruthy();
    }
  });

  it('accepts the different ways of writing a color', () => {
    for (const s of ['3', '03', 'DMC 03', ' dmc 3 ']) expect(lookupDmc(s)?.code, s).toBe('03');
    for (const s of ['White', 'branco', 'Blanc']) expect(lookupDmc(s)?.code, s).toBe('BLANC');
    expect(lookupDmc('E310')).toBeUndefined();
    expect(lookupDmc('')).toBeUndefined();
  });

  it('searches by number, exact first, and by name in either language', () => {
    expect(searchDmc('31')[0].code).toBe('31');
    expect(searchDmc('31').map((c) => c.code)).toContain('310');
    expect(searchDmc('azul bebe').map((c) => c.code)).toContain('3755');
    expect(searchDmc('baby blue').map((c) => c.code)).toContain('3755');
    expect(searchDmc('')).toHaveLength(489);
    expect(searchDmc('zzz')).toEqual([]);
  });

  it('matches collection items to chart colors', () => {
    const item = (id: string, values: Item['values']) => ({ id, values }) as Item;
    const owned = dmcItems([
      item('a', { brand: 'DMC', code: '3', skeins: 1 }),
      item('b', { code: '310', status: 'out' }),
      item('c', { code: '310', skeins: 2 }),
      item('d', { brand: 'Anchor', code: '403' }),
      item('e', { brand: 'dmc', code: '666', skeins: 0 }),
      item('f', { code: 'nope' })
    ]);
    expect([...owned.entries()].map(([k, i]) => [k, i.id])).toEqual([['3', 'a'], ['310', 'c'], ['666', 'e']]);
    expect(hasThread(owned.get('666')!)).toBe(false);
    expect(hasThread(owned.get('310')!)).toBe(true);
  });

  it('fills in a color and clears it when the number stops matching', () => {
    const a = fillFromDmc({ brand: 'DMC' }, '310', 'pt-BR');
    expect(a).toEqual({ hit: true, values: { brand: 'DMC', code: '310', colorName: 'Preto', hex: '#000000' } });
    const b = fillFromDmc(a.values, '3109', 'pt-BR');
    expect(b).toEqual({ hit: false, values: { brand: 'DMC', code: '3109', colorName: null, hex: null } });
    const typed = fillFromDmc({ ...a.values, colorName: 'Meu preto' }, '3109', 'pt-BR');
    expect(typed.values.colorName).toBe('Meu preto');
    expect(fillFromDmc({ brand: 'Anchor' }, '310', 'en').hit).toBe(false);
  });
});

describe('CSV', () => {
  const items: Item[] = [
    {
      id: 'i1',
      collectionId: 'c1',
      values: { brand: 'DMC', code: '310', colorName: 'Preto, "puro"', skeins: 4, status: 'low' },
      tagIds: [],
      photoIds: [],
      searchText: '',
      createdAt: 1,
      updatedAt: 1
    }
  ];

  it('exports labels in the chosen language and round-trips', () => {
    const csv = toCsv(collection, items, 'pt-BR');
    expect(csv.startsWith('\uFEFFMarca,Número,Nome da cor')).toBe(true);
    expect(csv).toContain('"Preto, ""puro"""');
    expect(csv).toContain('Acabando');

    const rows = parseCsv(csv);
    expect(rows).toHaveLength(2);
    const mapping = guessMapping(rows[0], collection.fieldDefs);
    expect(mapping.slice(0, 3)).toEqual(['brand', 'code', 'colorName']);
    expect(rows[1][2]).toBe('Preto, "puro"');
  });

  it('reads semicolon CSV from Excel in Portuguese', () => {
    const rows = parseCsv('Número;Meadas\r\n321;2\r\n');
    expect(rows).toEqual([
      ['Número', 'Meadas'],
      ['321', '2']
    ]);
  });

  it('maps choice labels from either language', () => {
    const status = floss.fieldDefs.find((f) => f.key === 'status')!;
    expect(parseCell(status, 'Acabando')).toBe('low');
    expect(parseCell(status, 'out')).toBe('out');
    const skeins = floss.fieldDefs.find((f) => f.key === 'skeins')!;
    expect(parseCell(skeins, '2,5')).toBe(2.5);
  });
});

describe('ISBN lookup', () => {
  it('converts between ISBN-10 and ISBN-13', () => {
    expect(isbnVariants('9780306406157')).toEqual(['9780306406157', '0306406152']);
    expect(isbnVariants('0306406152')).toEqual(['0306406152', '9780306406157']);
  });

  it('fills gaps from later sources and skips failing ones', async () => {
    const info = await lookupIsbn('9780306406157', [
      async () => {
        throw new Error('down');
      },
      async () => ({ title: 'Torto Arado', authors: 'Itamar Vieira Junior' }),
      async () => ({ title: 'Other title', year: 2019, coverUrl: 'https://x/c.jpg' })
    ]);
    expect(info).toEqual({
      title: 'Torto Arado',
      authors: 'Itamar Vieira Junior',
      year: 2019,
      coverUrl: 'https://x/c.jpg',
      coverUrls: ['https://x/c.jpg']
    });
  });

  it('returns null when nobody knows the book and throws when all sources fail', async () => {
    expect(await lookupIsbn('9780306406157', [async () => null])).toBeNull();
    await expect(
      lookupIsbn('9780306406157', [
        async () => {
          throw new Error('down');
        }
      ])
    ).rejects.toThrow();
  });
});

describe('covers', () => {
  it('builds Open Library cover URLs for both ISBN forms', () => {
    expect(openLibraryCoverUrls('9780306406157')).toEqual([
      'https://covers.openlibrary.org/b/isbn/9780306406157-L.jpg?default=false',
      'https://covers.openlibrary.org/b/isbn/0306406152-L.jpg?default=false'
    ]);
  });

  it('keeps the first URL to show directly when no image can be downloaded', async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (() => Promise.reject(new TypeError('CORS'))) as typeof fetch;
    try {
      const displays = async (u: string) => u.includes('google');
      expect(await pickCover(['https://books.google.com/a.jpg'], ['https://covers.openlibrary.org/x'], displays)).toEqual({
        url: 'https://books.google.com/a.jpg'
      });
      expect(await pickCover([], ['https://covers.openlibrary.org/x'], displays)).toBeNull();
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe('cover search', () => {
  it('builds the Amazon cover URL from the ISBN-10', () => {
    expect(amazonCoverUrls('9788535914849')).toEqual(['https://m.media-amazon.com/images/P/8535914846.01._SCLZZZZZZZ_.jpg']);
    expect(amazonCoverUrls('9791032305690')).toEqual([]);
  });

  it('matches the same book across editions but not lookalikes', () => {
    expect(sameBook({ title: 'Amar, verbo intransitivo', author: 'Mário de Andrade' }, { title: 'Amar, Verbo Intransitivo: idílio', authors: ['Mario de Andrade'] })).toBe(true);
    expect(sameBook({ title: 'Dom Casmurro' }, { title: 'Dom Casmurro (edição comentada)' })).toBe(true);
    expect(sameBook({ title: 'Poemas escolhidos', author: 'Gregório de Matos' }, { title: 'Poemas escolhidos', authors: ['Fernando Pessoa'] })).toBe(false);
    expect(sameBook({ title: 'Box Harry Potter' }, { title: 'Harry Potter Boxed Set' })).toBe(false);
    expect(sameBook({ title: 'Orgulho' }, { title: 'Orgulho e preconceito' })).toBe(true);
    expect(sameBook({ title: 'Orgulho e preconceito' }, { title: 'Orgulhosa' })).toBe(false);
  });

  it('falls back to a title and author search when the edition has no cover', async () => {
    const realFetch = globalThis.fetch;
    const asked: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      asked.push(url);
      if (url.includes('openlibrary.org/search.json'))
        return new Response(JSON.stringify({ docs: [{ title: 'Outro livro', cover_i: 1 }, { title: 'Amar, verbo intransitivo', author_name: ['Mário de Andrade'], cover_i: 42 }] }));
      if (url.includes('googleapis.com')) return new Response('{}');
      return new Response('', { status: 404 });
    }) as typeof fetch;
    try {
      // Nothing downloads here, so covers are picked by whether they display, in the order tried.
      const tried: string[] = [];
      const displays = async (u: string) => (tried.push(u), u.endsWith('/42-L.jpg'));
      const amazon = 'https://m.media-amazon.com/images/P/852093207X.01._SCLZZZZZZZ_.jpg';
      expect(
        await findCover({ isbn: '9788520932070' }, { title: 'Amar, verbo intransitivo', authors: 'Mário de Andrade', coverUrls: [] }, displays)
      ).toEqual({ url: 'https://covers.openlibrary.org/b/id/42-L.jpg' });
      expect(tried.indexOf(amazon)).toBeGreaterThanOrEqual(0);
      expect(tried.indexOf(amazon)).toBeLessThan(tried.indexOf('https://covers.openlibrary.org/b/id/42-L.jpg'));
      expect(tried).not.toContain('https://covers.openlibrary.org/b/id/1-L.jpg');
      expect(asked.some((u) => u.includes('googleapis.com') && u.includes('inauthor%3Aandrade'))).toBe(true);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe('scan confirmation', () => {
  it('accepts an ISBN only after three identical reads in a row', () => {
    const c = new ScanConfirmer(3);
    expect(c.push('9786555656435')).toBeNull();
    expect(c.push('9786555656435')).toBeNull();
    expect(c.push('9786555656435')).toBe('9786555656435');
  });

  it('restarts when a different code is read and ignores non-ISBN codes', () => {
    const c = new ScanConfirmer(3);
    c.push('9786555656435');
    c.push('9786555656435');
    expect(c.push('9766955353035')).toBeNull(); // valid EAN, not an ISBN: ignored
    expect(c.push('9780306406157')).toBeNull(); // a different ISBN restarts the count
    expect(c.push('9786555656435')).toBeNull();
    expect(c.progress).toBeCloseTo(1 / 3);
  });
});

describe('fetchWithTimeout', () => {
  it('gives up on a server that never answers', async () => {
    const { fetchWithTimeout } = await import('../lib/net');
    const realFetch = globalThis.fetch;
    globalThis.fetch = ((_: string, init?: RequestInit) =>
      new Promise((_r, reject) =>
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      )) as typeof fetch;
    try {
      await expect(fetchWithTimeout('https://example.invalid', (r) => r.json(), 50)).rejects.toThrow('aborted');
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
