import { db, defaultSettings } from './index';
import { barcodeField, getTemplate } from '../templates';
import { sameBarcode } from '../lib/barcode';
import { cleanIsbn, isbnVariants } from '../lib/isbn';
import { normalize, uuid } from '../lib/text';
import type { Collection, FieldDef, FieldValue, Item, Settings } from '../types';

const now = () => Date.now();

async function touch() {
  await updateSettings({ lastChangeAt: now() });
}

export async function getSettings(): Promise<Settings> {
  return (await db.settings.get('settings')) ?? defaultSettings;
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  const current = await getSettings();
  await db.settings.put({ ...current, ...patch, id: 'settings' });
}

export async function createCollection(templateId: string, name: string): Promise<Collection> {
  const t = getTemplate(templateId);
  const count = await db.collections.count();
  const c: Collection = {
    id: uuid(),
    createdAt: now(),
    updatedAt: now(),
    deletedAt: null,
    name: name.trim(),
    templateId: t.id,
    icon: t.icon,
    color: t.color,
    fieldDefs: structuredClone(t.fieldDefs),
    view: t.view,
    titleKey: t.titleKey,
    subtitleKey: t.subtitleKey,
    sortOrder: count,
    archived: false
  };
  await db.collections.add(c);
  await touch();
  return c;
}

export async function updateCollection(id: string, patch: Partial<Collection>): Promise<void> {
  await db.collections.update(id, { ...patch, updatedAt: now() });
  await touch();
}

/** Soft-deletes the collection and its items. */
export async function deleteCollection(id: string): Promise<void> {
  const t = now();
  await db.transaction('rw', db.collections, db.items, async () => {
    await db.collections.update(id, { deletedAt: t, updatedAt: t });
    await db.items.where('collectionId').equals(id).modify({ deletedAt: t, updatedAt: t });
  });
  await touch();
}

export function buildSearchText(values: Record<string, FieldValue>, fieldDefs: FieldDef[]): string {
  const parts: string[] = [];
  for (const f of fieldDefs) {
    const v = values[f.key];
    if (v == null || v === '') continue;
    if (f.type === 'choice' || f.type === 'multichoice') {
      const vals = Array.isArray(v) ? v : [String(v)];
      for (const val of vals) {
        const o = f.options?.find((x) => x.value === val);
        parts.push(val, o?.label['pt-BR'] ?? '', o?.label.en ?? '');
      }
    } else {
      parts.push(Array.isArray(v) ? v.join(' ') : String(v));
    }
  }
  return normalize(parts.join(' '));
}

export async function saveItem(
  collection: Collection,
  values: Record<string, FieldValue>,
  existing?: Item,
  photoIds?: string[],
  coverUrl?: string | null
): Promise<Item> {
  const item: Item = {
    id: existing?.id ?? uuid(),
    createdAt: existing?.createdAt ?? now(),
    updatedAt: now(),
    deletedAt: null,
    collectionId: collection.id,
    values,
    tagIds: existing?.tagIds ?? [],
    photoIds: photoIds ?? existing?.photoIds ?? [],
    coverUrl: coverUrl !== undefined ? coverUrl : (existing?.coverUrl ?? null),
    searchText: buildSearchText(values, collection.fieldDefs)
  };
  await db.items.put(item);
  await db.collections.update(collection.id, { updatedAt: now() });
  await touch();
  return item;
}

export async function duplicateItem(item: Item): Promise<Item> {
  const copy: Item = { ...structuredClone(item), id: uuid(), createdAt: now(), updatedAt: now(), photoIds: [] };
  await db.items.add(copy);
  await touch();
  return copy;
}

export async function setItemValue(item: Item, collection: Collection, key: string, value: FieldValue) {
  await saveItem(collection, { ...item.values, [key]: value }, item);
}

export async function deleteItem(id: string): Promise<void> {
  const t = now();
  await db.items.update(id, { deletedAt: t, updatedAt: t });
  await touch();
}

export async function restoreItem(id: string): Promise<void> {
  await db.items.update(id, { deletedAt: null, updatedAt: now() });
  await touch();
}

export async function addPhoto(itemId: string, blob: Blob, width: number, height: number): Promise<string> {
  const id = uuid();
  await db.photos.add({ id, itemId, blob, width, height, createdAt: now(), updatedAt: now(), deletedAt: null });
  return id;
}

export async function removePhoto(id: string): Promise<void> {
  await db.photos.delete(id);
}

export function itemTitle(item: Item, c: Collection): string {
  const v = item.values[c.titleKey];
  return v == null || v === '' ? '—' : String(v);
}

/** Stores a found cover on a book: as its first photo, or as a remote URL. */
export async function setCover(item: Item, cover: { blob: Blob; width: number; height: number } | { url: string }) {
  if ('url' in cover) {
    await db.items.update(item.id, { coverUrl: cover.url, updatedAt: now() });
  } else {
    const id = await addPhoto(item.id, cover.blob, cover.width, cover.height);
    await db.items.update(item.id, { photoIds: [id, ...item.photoIds], updatedAt: now() });
  }
  await touch();
}

/** Collections made before barcodes were supported get the barcode field the first time they scan one. */
export async function ensureBarcodeField(c: Collection): Promise<Collection> {
  if (c.fieldDefs.some((f) => f.type === 'barcode')) return c;
  const key = c.fieldDefs.some((f) => f.key === 'barcode') ? 'barcode2' : 'barcode';
  const notesAt = c.fieldDefs.findIndex((f) => f.type === 'longtext');
  const fieldDefs = [...c.fieldDefs];
  fieldDefs.splice(notesAt < 0 ? fieldDefs.length : notesAt, 0, { ...barcodeField, key });
  await updateCollection(c.id, { fieldDefs });
  return { ...c, fieldDefs };
}

/** The item in a collection that has this barcode (or ISBN), if any. */
export async function findByCode(c: Collection, code: string): Promise<Item | undefined> {
  const keys = c.fieldDefs.filter((f) => f.type === 'barcode' || f.type === 'isbn');
  if (!keys.length || !code) return undefined;
  const isbns = new Set(isbnVariants(code));
  const items = await db.items.where('collectionId').equals(c.id).toArray();
  return items.find(
    (i) =>
      !i.deletedAt &&
      keys.some((f) =>
        f.type === 'isbn'
          ? isbns.has(cleanIsbn(String(i.values[f.key] ?? ''))) && !!i.values[f.key]
          : sameBarcode(i.values[f.key], code)
      )
  );
}
