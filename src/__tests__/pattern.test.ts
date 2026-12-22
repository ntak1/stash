import { describe, expect, it } from 'vitest';
import { compareWithStash, parsePattern } from '../lib/pattern';
import { colorDistance, suggestSwaps } from '../lib/colorMatch';
import { tidyPhotoText } from '../lib/readPhoto';
import { cleanPage } from '../lib/scanPage';
import type { FieldValue, Item } from '../types';

const read = (text: string) => parsePattern(text).colors.map((c) => (c.skeins == null ? c.code : `${c.code}x${c.skeins}`));

const floss = (values: Record<string, FieldValue>): Item => ({
  id: String(Math.random()),
  collectionId: 'c',
  createdAt: 1,
  updatedAt: 1,
  values: { brand: 'DMC', ...values },
  tagIds: [],
  photoIds: [],
  searchText: ''
});

describe('reading a pattern color list', () => {
  it.each([
    ['plain list', '310, 321; 666\n3865', ['310', '321', '666', '3865']],
    ['no spaces', '310,321,666', ['310', '321', '666']],
    ['spaces only', '310 321 666 740', ['310', '321', '666', '740']],
    ['sentence', 'Cores: 310, 321 e 666', ['310', '321', '666']],
    ['names', '310 Black\n321 - Red\n666 Bright red', ['310', '321', '666']],
    ['names on one line', '310 Black, 321 Red, 666 Bright red', ['310', '321', '666']],
    ['name with a comma', '352 Coral, light\n310 Preto', ['352', '310']],
    ['name first', 'Black 310\nRed (321)', ['310', '321']],
    ['symbols', '● 310 Black\nA 321 Red\n3 666 Bright red\n■ DMC 740', ['310', '321', '666', '740']],
    ['letter symbols E and S', 'A 310 Black\nE 321 Red\nS 666 Bright red', ['310', '321', '666']],
    ['row numbers', '1. 310 Black\n2. 321 Red', ['310', '321']],
    ['skeins', 'DMC 310 Black 2 skeins\n321 Vermelho - 1,5 meadas\n666 x3\n2x 740\n741 (4)', ['310x2', '321x2', '666x3', '740x2', '741x4']],
    ['skeins on one line', '310 x2, 321 x1', ['310x2', '321x1']],
    ['skeins after a comma', '310 Black, 2 skeins', ['310x2']],
    ['skeins of', '2 skeins of 310', ['310x2']],
    ['stitch counts and strands', '310 Black 2 strands 1,250 stitches 1 skein\n321 2 1250', ['310x1', '321x2']],
    ['csv', '310, Black, 2, 1250\n321, Red, 1, 90', ['310', '321']],
    ['table with a header', 'Symbol\tDMC\tName\tStrands\tSkeins\n%\t310\tBlack\t2\t3\n5\t321\tRed\t2\t1', ['310x3', '321x1']],
    ['anchor equivalents', 'DMC 310 Anchor 403 Black\n321 9046 Red', ['310', '321']],
    ['named colors', 'Blanc\nEcru 2 skeins\nB5200 Snow white', ['BLANC', 'ECRUx2', 'B5200']],
    ['white', '★ White', ['BLANC']],
    ['metallics', 'E3852 Dark gold\nDMC E 168', ['E3852', 'E168']],
    ['blends', '310 + 321\n666/740 Blend', ['310', '321', '666', '740']],
    ['low numbers', '03 Tin\n5 Driftwood light\nDMC 8', ['03', '05', '08']],
    ['one cell per line', '310\nBlack\n2\n1250\n321\nRed\n1\n90', ['310', '321']],
    ['repeated color', '310 Black 1 skein\nBackstitch: 310 Black 1 skein', ['310x2']]
  ])('%s', (_, text, want) => {
    expect(read(text)).toEqual(want);
  });

  it('skips fabric, sizes and page numbers, and says so', () => {
    const p = parsePattern('Fabric: 14 count Aida, white\nSize: 120 x 150 stitches\nPage 2 of 5\n\n310 Black');
    expect(p.colors.map((c) => c.code)).toEqual(['310']);
    expect(p.ignored).toHaveLength(3);
  });

  it('reads nothing from ordinary text', () => {
    expect(read('Obrigada por comprar meu gráfico!\nWhite Christmas')).toEqual([]);
  });
});

describe('comparing with the collection', () => {
  const codes = (rows: { code: string }[]) => rows.map((r) => r.code);

  it('lists what is missing, running low and in stock', () => {
    const list = compareWithStash(parsePattern('310 x2\n321\n666\n740\n741').colors, [
      floss({ code: '310', skeins: 1 }),
      floss({ code: '321', skeins: 3, status: 'low' }),
      floss({ code: '666', skeins: 2, status: 'out' }),
      floss({ code: '740', skeins: null })
    ]);
    expect(list.buy.map((r) => [r.code, r.buy])).toEqual([['310', 1], ['666', 1], ['741', 1]]);
    expect(codes(list.low)).toEqual(['321']);
    expect(codes(list.have)).toEqual(['740']);
  });

  it('ignores other brands and adds up duplicates', () => {
    const list = compareWithStash(parsePattern('310 x3\n321').colors, [
      floss({ code: '310', skeins: 1 }),
      floss({ code: ' 310 ', skeins: 2, brand: '' }),
      floss({ code: '321', skeins: 5, brand: 'Anchor' })
    ]);
    expect(codes(list.have)).toEqual(['310']);
    expect(codes(list.buy)).toEqual(['321']);
  });

  it('matches named colors and uses changed quantities', () => {
    const list = compareWithStash(parsePattern('White\n310').colors, [floss({ code: 'blanc', skeins: 1 }), floss({ code: '310', skeins: 1 })], { '310': 3 });
    expect(codes(list.have)).toEqual(['BLANC']);
    expect(list.buy[0]).toMatchObject({ code: '310', need: 3, buy: 2 });
  });
});

describe('reading a photo', () => {
  it('fixes misread digits and splits columns read as one line', () => {
    expect(read(tidyPhotoText('Color key\n¢ 31O Black\n[2] DMC 4l5 Pearl grey\n85200 Snow white\n321 Red x 740 Tangerine'))).toEqual([
      '310', '415', 'B5200', '321', '740'
    ]);
    expect(read(tidyPhotoText('[+] DMC 310 Black [%] DMC 321 Red\n[2] DMC 666 Bright red DMC 740 Tangerine'))).toEqual(['310', '321', '666', '740']);
    expect(read(tidyPhotoText('DMC 310 Anchor 403 Black\n321 Red 666 stitches'))).toEqual(['310', '321']);
  });

  it('keeps letters and erases table lines and swatches', () => {
    const [w, h] = [600, 400];
    const px = new Uint8ClampedArray(w * h * 4).fill(200);
    const box = (x: number, y: number, bw: number, bh: number) => {
      for (let j = y; j < y + bh; j++) px.fill(30, (j * w + x) * 4, (j * w + x + bw) * 4);
    };
    box(0, 100, w, 2);
    box(300, 0, 2, h);
    box(50, 200, 100, 60);
    box(400, 200, 3, 12);
    const out = cleanPage(px, w, h);
    const black: number[] = [];
    for (let i = 0; i < w * h; i++) if (out[i * 4] === 0) black.push(i);
    expect(black.length).toBeGreaterThan(20);
    expect(black.every((i) => Math.abs((i % w) - 401) < 5 && Math.abs(Math.floor(i / w) - 206) < 10)).toBe(true);
  });
});

describe('closest owned colors', () => {
  const swaps = (text: string, items: Item[]) => {
    const l = compareWithStash(parsePattern(text).colors, items);
    return Object.fromEntries([...suggestSwaps([...l.buy, ...l.low, ...l.have], items)].map(([k, s]) => [k, s.item.values.code]));
  };

  it('measures CIEDE2000 like the published test data', () => {
    expect(colorDistance([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 3);
    expect(colorDistance([50, 2.5, 0], [73, 25, -18])).toBeCloseTo(27.1492, 3);
    expect(colorDistance([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514])).toBeCloseTo(0.9082, 3);
    expect(colorDistance([60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387])).toBeCloseTo(1.2644, 3);
  });

  it('suggests a near shade, once, and skips finished or faraway colors', () => {
    const items = [floss({ code: '817', skeins: 1 }), floss({ code: '666', skeins: 0 }), floss({ code: '699', skeins: 1 })];
    expect(swaps('321', items)).toEqual({ '321': '817' });
    expect(Object.values(swaps('321\n498', items))).toEqual(['817']);
    expect(swaps('321\n817', items)).toEqual({});
    expect(swaps('310', items)).toEqual({});
  });
});
