import { describe, expect, it } from 'vitest';
import { compareWithStash, parsePattern } from '../lib/pattern';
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
