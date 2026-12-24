import type { ChoiceOption, FieldDef, Localized, Template } from '../types';

const L = (pt: string, en: string): Localized => ({ 'pt-BR': pt, en });
const opt = (value: string, pt: string, en: string): ChoiceOption => ({ value, label: L(pt, en) });

const notes: FieldDef = { key: 'notes', label: L('Notas', 'Notes'), type: 'longtext' };
/** Kinds of collection whose items have product barcodes. */
export const BARCODE_TEMPLATES = ['floss', 'records', 'boardgames', 'switch'];

/** Product barcode, so a scan can find the item again or fill it in from online databases. */
export const barcodeField: FieldDef = { key: 'barcode', label: L('Código de barras', 'Barcode'), type: 'barcode' };

const condition: FieldDef = {
  key: 'condition',
  label: L('Estado', 'Condition'),
  type: 'choice',
  options: [
    opt('new', 'Novo', 'New'),
    opt('good', 'Bom', 'Good'),
    opt('fair', 'Regular', 'Fair'),
    opt('poor', 'Ruim', 'Poor')
  ]
};

export const FLOSS_STATUS = ['full', 'partial', 'low', 'out'] as const;

export const templates: Template[] = [
  {
    id: 'floss',
    name: L('Linhas de ponto cruz', 'Cross-stitch floss'),
    unit: { 'pt-BR': ['linha', 'linhas'], en: ['color', 'colors'] },
    icon: 'thread',
    color: '#C72B3B',
    view: 'swatch',
    titleKey: 'code',
    subtitleKey: 'colorName',
    fieldDefs: [
      { key: 'brand', label: L('Marca', 'Brand'), type: 'text' },
      { key: 'code', label: L('Número', 'Color code'), type: 'text', required: true },
      { key: 'colorName', label: L('Nome da cor', 'Color name'), type: 'text' },
      { key: 'hex', label: L('Cor', 'Swatch'), type: 'color' },
      { key: 'skeins', label: L('Meadas', 'Skeins'), type: 'quantity' },
      {
        key: 'status',
        label: L('Situação', 'Status'),
        type: 'choice',
        options: [
          opt('full', 'Cheia', 'Full'),
          opt('partial', 'Pela metade', 'Partial'),
          opt('low', 'Acabando', 'Low'),
          opt('out', 'Acabou', 'Out')
        ]
      },
      { key: 'storage', label: L('Onde guardo', 'Storage spot'), type: 'text' },
      barcodeField,
      notes
    ]
  },
  {
    id: 'books',
    name: L('Livros', 'Books'),
    unit: { 'pt-BR': ['livro', 'livros'], en: ['book', 'books'] },
    icon: 'book',
    color: '#8A4B2E',
    view: 'cover',
    titleKey: 'title',
    subtitleKey: 'authors',
    fieldDefs: [
      { key: 'title', label: L('Título', 'Title'), type: 'text', required: true },
      { key: 'authors', label: L('Autor(es)', 'Author(s)'), type: 'text' },
      { key: 'isbn', label: L('ISBN', 'ISBN'), type: 'isbn' },
      { key: 'publisher', label: L('Editora', 'Publisher'), type: 'text' },
      { key: 'year', label: L('Ano', 'Year'), type: 'number' },
      { key: 'genre', label: L('Gênero', 'Genre'), type: 'text' },
      { key: 'language', label: L('Idioma', 'Language'), type: 'text' },
      {
        key: 'format',
        label: L('Formato', 'Format'),
        type: 'choice',
        options: [
          opt('paperback', 'Brochura', 'Paperback'),
          opt('hardcover', 'Capa dura', 'Hardcover'),
          opt('ebook', 'E-book', 'E-book'),
          opt('audiobook', 'Audiolivro', 'Audiobook')
        ]
      },
      {
        key: 'readStatus',
        label: L('Leitura', 'Read status'),
        type: 'choice',
        options: [opt('toread', 'Quero ler', 'To read'), opt('reading', 'Lendo', 'Reading'), opt('read', 'Lido', 'Read')]
      },
      { key: 'rating', label: L('Nota', 'Rating'), type: 'rating' },
      { key: 'lentTo', label: L('Emprestado a', 'Lent to'), type: 'text' },
      { key: 'location', label: L('Onde está', 'Shelf location'), type: 'text' },
      notes
    ]
  },
  {
    id: 'records',
    name: L('Vinis e CDs', 'Records and CDs'),
    unit: { 'pt-BR': ['disco', 'discos'], en: ['record', 'records'] },
    icon: 'disc',
    color: '#1C1B1A',
    view: 'list',
    titleKey: 'title',
    subtitleKey: 'artist',
    fieldDefs: [
      { key: 'title', label: L('Título', 'Title'), type: 'text', required: true },
      { key: 'artist', label: L('Artista', 'Artist'), type: 'text' },
      {
        key: 'format',
        label: L('Formato', 'Format'),
        type: 'choice',
        options: [opt('lp', 'LP', 'LP'), opt('ep', 'EP / compacto', 'EP / single'), opt('cd', 'CD', 'CD'), opt('tape', 'Fita', 'Tape')]
      },
      { key: 'year', label: L('Ano', 'Year'), type: 'number' },
      { key: 'label', label: L('Gravadora', 'Label'), type: 'text' },
      condition,
      barcodeField,
      notes
    ]
  },
  {
    id: 'boardgames',
    name: L('Jogos de tabuleiro', 'Board games'),
    unit: { 'pt-BR': ['jogo', 'jogos'], en: ['game', 'games'] },
    icon: 'dice',
    color: '#3A4FA0',
    view: 'list',
    titleKey: 'title',
    subtitleKey: 'players',
    fieldDefs: [
      { key: 'title', label: L('Título', 'Title'), type: 'text', required: true },
      { key: 'players', label: L('Jogadores', 'Players'), type: 'text' },
      { key: 'playTime', label: L('Duração (min)', 'Play time (min)'), type: 'number' },
      condition,
      { key: 'lastPlayed', label: L('Última partida', 'Last played'), type: 'date' },
      barcodeField,
      notes
    ]
  },
  {
    id: 'switch',
    name: L('Jogos de Nintendo Switch', 'Nintendo Switch games'),
    unit: { 'pt-BR': ['jogo', 'jogos'], en: ['game', 'games'] },
    icon: 'gamepad',
    color: '#0A7391',
    view: 'cover',
    titleKey: 'title',
    subtitleKey: 'format',
    fieldDefs: [
      { key: 'title', label: L('Título', 'Title'), type: 'text', required: true },
      {
        key: 'console',
        label: L('Console', 'Console'),
        type: 'choice',
        options: [opt('switch', 'Switch', 'Switch'), opt('switch2', 'Switch 2', 'Switch 2')]
      },
      {
        key: 'format',
        label: L('Formato', 'Format'),
        type: 'choice',
        options: [
          opt('cartridge', 'Cartucho', 'Cartridge'),
          opt('keycard', 'Cartão-chave (Switch 2)', 'Game-key card (Switch 2)'),
          opt('digital', 'Digital', 'Digital')
        ]
      },
      {
        key: 'playStatus',
        label: L('Progresso', 'Play status'),
        type: 'choice',
        options: [
          opt('toplay', 'Quero jogar', 'To play'),
          opt('playing', 'Jogando', 'Playing'),
          opt('finished', 'Zerado', 'Finished'),
          opt('dropped', 'Abandonado', 'Dropped')
        ]
      },
      { key: 'rating', label: L('Nota', 'Rating'), type: 'rating' },
      { key: 'genre', label: L('Gênero', 'Genre'), type: 'text' },
      { key: 'publisher', label: L('Publicadora', 'Publisher'), type: 'text' },
      { key: 'year', label: L('Ano', 'Year'), type: 'number' },
      { key: 'lentTo', label: L('Emprestado a', 'Lent to'), type: 'text' },
      { key: 'location', label: L('Onde está', 'Location'), type: 'text' },
      barcodeField,
      notes
    ]
  },
  {
    id: 'plants',
    name: L('Plantas', 'Plants'),
    unit: { 'pt-BR': ['planta', 'plantas'], en: ['plant', 'plants'] },
    icon: 'leaf',
    color: '#5E8C4A',
    view: 'list',
    titleKey: 'name',
    subtitleKey: 'species',
    fieldDefs: [
      { key: 'name', label: L('Nome', 'Name'), type: 'text', required: true },
      { key: 'species', label: L('Espécie', 'Species'), type: 'text' },
      { key: 'location', label: L('Onde fica', 'Location'), type: 'text' },
      { key: 'waterEvery', label: L('Regar a cada (dias)', 'Water every (days)'), type: 'number' },
      { key: 'lastWatered', label: L('Última rega', 'Last watered'), type: 'date' },
      notes
    ]
  },
  {
    id: 'stamps',
    name: L('Selos e moedas', 'Stamps and coins'),
    unit: { 'pt-BR': ['peça', 'peças'], en: ['piece', 'pieces'] },
    icon: 'coin',
    color: '#B4532A',
    view: 'list',
    titleKey: 'denomination',
    subtitleKey: 'country',
    fieldDefs: [
      { key: 'denomination', label: L('Valor facial', 'Denomination'), type: 'text', required: true },
      { key: 'country', label: L('País', 'Country'), type: 'text' },
      { key: 'year', label: L('Ano', 'Year'), type: 'number' },
      condition,
      { key: 'catalogNumber', label: L('Número de catálogo', 'Catalog number'), type: 'text' },
      notes
    ]
  },
  {
    id: 'custom',
    name: L('Personalizada', 'Custom'),
    unit: { 'pt-BR': ['item', 'itens'], en: ['item', 'items'] },
    icon: 'box',
    color: '#7A3E8C',
    view: 'list',
    titleKey: 'name',
    fieldDefs: [
      { key: 'name', label: L('Nome', 'Name'), type: 'text', required: true },
      { key: 'quantity', label: L('Quantidade', 'Quantity'), type: 'quantity' },
      notes
    ]
  }
];

export function getTemplate(id: string): Template {
  return templates.find((t) => t.id === id) ?? templates[templates.length - 1];
}
