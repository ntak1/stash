export type Lang = 'pt-BR' | 'en';
export type Localized = Record<Lang, string>;

export type FieldType =
  | 'text'
  | 'longtext'
  | 'number'
  | 'quantity'
  | 'date'
  | 'choice'
  | 'multichoice'
  | 'rating'
  | 'color'
  | 'isbn'
  | 'barcode'
  | 'url';

export interface ChoiceOption {
  value: string;
  label: Localized;
}

export interface FieldDef {
  key: string;
  label: Localized;
  type: FieldType;
  options?: ChoiceOption[];
  required?: boolean;
}

export type ViewKind = 'swatch' | 'cover' | 'list';

export interface BaseRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
}

export interface Collection extends BaseRecord {
  name: string;
  templateId: string;
  icon: string;
  color: string;
  fieldDefs: FieldDef[];
  view: ViewKind;
  /** Field key used as the item title. */
  titleKey: string;
  /** Field key used as the subtitle, if any. */
  subtitleKey?: string;
  sortOrder: number;
  archived: boolean;
}

export type FieldValue = string | number | string[] | null;

export interface Item extends BaseRecord {
  collectionId: string;
  values: Record<string, FieldValue>;
  tagIds: string[];
  photoIds: string[];
  /** Remote cover image, used when the image host doesn't allow saving it on the device. */
  coverUrl?: string | null;
  /** Lower-case, accent-free text of every field, for offline search. */
  searchText: string;
}

export interface Photo extends BaseRecord {
  itemId: string;
  blob: Blob;
  width: number;
  height: number;
}

export interface Tag extends BaseRecord {
  name: string;
  color: string;
}

export type Theme = 'light' | 'dark' | 'system';

export interface Settings {
  id: 'settings';
  language: Lang | null;
  theme: Theme;
  lastBackupAt: number | null;
  driveConnected: boolean;
  lastChangeAt: number | null;
}

export interface Template {
  id: string;
  name: Localized;
  /** Unit name for the item count, singular and plural. */
  unit: { 'pt-BR': [string, string]; en: [string, string] };
  icon: string;
  color: string;
  view: ViewKind;
  titleKey: string;
  subtitleKey?: string;
  fieldDefs: FieldDef[];
}
