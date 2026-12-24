import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db';
import { createCollection, ensureBarcodeField, findByCode, saveItem } from '../db/repo';
import { isValidBarcode, lookupBarcode, musicBrainz, openProductsFacts, sameBarcode } from '../lib/barcode';
import { ScanConfirmer } from '../lib/scanConfirm';

const realFetch = globalThis.fetch;
const mockFetch = (handler: (url: string) => unknown) => {
  globalThis.fetch = (async (url: string) => {
    const body = handler(String(url));
    return body == null ? new Response('', { status: 404 }) : new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
};
afterEach(() => {
  globalThis.fetch = realFetch;
});
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('barcodes', () => {
  it('checks EAN-13, UPC-A and EAN-8 check digits', () => {
    expect(isValidBarcode('4006381333931')).toBe(true);
    expect(isValidBarcode('036000291452')).toBe(true);
    expect(isValidBarcode('96385074')).toBe(true);
    expect(isValidBarcode('4006381333932')).toBe(false);
    expect(isValidBarcode('12345')).toBe(false);
  });

  it('treats a UPC-A and its EAN-13 form as the same code', () => {
    expect(sameBarcode('036000291452', '0036000291452')).toBe(true);
    expect(sameBarcode('', '')).toBe(false);
  });

  it('accepts any valid product barcode in product mode', () => {
    const c = new ScanConfirmer(2, 'product');
    expect(c.push('036000291452')).toBeNull();
    expect(c.push('036000291452')).toBe('036000291452');
    const isbnOnly = new ScanConfirmer(1, 'isbn');
    expect(isbnOnly.push('036000291452')).toBeNull();
  });
});

describe('barcode lookups', () => {
  it('reads an album from MusicBrainz, with Cover Art Archive covers', async () => {
    let asked = '';
    mockFetch((url) => {
      asked = url;
      return {
        releases: [
          {
            id: 'rel-1',
            title: 'Clube da Esquina',
            date: '1972-03',
            'artist-credit': [{ name: 'Milton Nascimento', joinphrase: ' & ' }, { name: 'Lô Borges' }],
            'label-info': [{ label: { name: 'EMI-Odeon' } }],
            media: [{ format: '12" Vinyl' }],
            'release-group': { id: 'rg-1' }
          }
        ]
      };
    });
    const r = await musicBrainz('036000291452');
    expect(decodeURIComponent(asked)).toContain('barcode:036000291452 OR barcode:0036000291452');
    expect(r?.values).toEqual({ title: 'Clube da Esquina', artist: 'Milton Nascimento & Lô Borges', year: 1972, label: 'EMI-Odeon', format: 'lp' });
    expect(r?.coverUrls).toEqual([
      'https://coverartarchive.org/release/rel-1/front-500',
      'https://coverartarchive.org/release-group/rg-1/front-500'
    ]);
  });

  it('reads a product name and photo from Open Products Facts', async () => {
    mockFetch(() => ({ status: 1, product: { product_name: 'Catan', image_front_url: 'https://img/catan.jpg' } }));
    expect(await openProductsFacts('4006381333931')).toEqual({ values: { title: 'Catan' }, coverUrls: ['https://img/catan.jpg'] });
  });

  it('returns null for unknown codes and collections without a source', async () => {
    mockFetch(() => ({ status: 0 }));
    expect(await lookupBarcode('boardgames', '4006381333931')).toBeNull();
    expect(await lookupBarcode('floss', '4006381333931')).toBeNull();
  });
});

describe('finding owned items by code', () => {
  it('finds floss by its barcode and books by either ISBN form', async () => {
    const floss = await createCollection('floss', 'Linhas');
    await saveItem(floss, { code: '310', barcode: '036000291452' });
    expect((await findByCode(floss, '0036000291452'))?.values.code).toBe('310');
    expect(await findByCode(floss, '4006381333931')).toBeUndefined();

    const books = await createCollection('books', 'Livros');
    await saveItem(books, { title: 'Iris Kelly não namora', isbn: '9786555656435' });
    expect((await findByCode(books, '6555656437'))?.values.title).toBe('Iris Kelly não namora');
  });

  it('looks up a Switch game by barcode and finds it again', async () => {
    mockFetch(() => ({ status: 1, product: { product_name: 'Mario Kart 8 Deluxe' } }));
    const info = await lookupBarcode('switch', '0045496590475');
    expect(info?.values.title).toBe('Mario Kart 8 Deluxe');
    const games = await createCollection('switch', 'Switch');
    await saveItem(games, { ...info!.values, barcode: '0045496590475' });
    expect((await findByCode(games, '045496590475'))?.values.title).toBe('Mario Kart 8 Deluxe');
  });

  it('adds a barcode field to older collections, before the notes', async () => {
    const c = await createCollection('floss', 'Linhas');
    const old = { ...c, fieldDefs: c.fieldDefs.filter((f) => f.type !== 'barcode') };
    await db.collections.put(old);
    const updated = await ensureBarcodeField(old);
    const keys = updated.fieldDefs.map((f) => f.key);
    expect(keys.indexOf('barcode')).toBe(keys.indexOf('notes') - 1);
    expect((await db.collections.get(c.id))?.fieldDefs.some((f) => f.type === 'barcode')).toBe(true);
  });
});
