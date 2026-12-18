import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { db, SCHEMA_VERSION } from '../db';
import type { Collection, Item, Photo, Settings, Tag } from '../types';

export interface PhotoMeta extends Omit<Photo, 'blob'> {
  file: string;
}

export interface StashData {
  format: 'stash-backup';
  schemaVersion: number;
  exportedAt: string;
  collections: Collection[];
  items: Item[];
  tags: Tag[];
  settings: Settings | null;
  photos: PhotoMeta[];
}

export type ImportMode = 'replace' | 'merge';

export async function collectData(): Promise<{ data: StashData; photos: Photo[] }> {
  const [collections, items, tags, settings, photos] = await Promise.all([
    db.collections.toArray(),
    db.items.toArray(),
    db.tags.toArray(),
    db.settings.get('settings'),
    db.photos.toArray()
  ]);
  const data: StashData = {
    format: 'stash-backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    collections,
    items,
    tags,
    settings: settings ?? null,
    photos: photos.map(({ blob: _blob, ...meta }) => ({ ...meta, file: `photos/${meta.id}.webp` }))
  };
  return { data, photos };
}

/** The full Stash backup: data.json plus a photos/ folder. Same file for Drive and export. */
export async function buildBackupZip(): Promise<Blob> {
  const { data, photos } = await collectData();
  const files: Record<string, Uint8Array> = { 'data.json': strToU8(JSON.stringify(data)) };
  for (const p of photos) files[`photos/${p.id}.webp`] = new Uint8Array(await p.blob.arrayBuffer());
  const zipped = zipSync(files, { level: 0 });
  return new Blob([zipped as BlobPart], { type: 'application/zip' });
}

/** JSON export: same as data.json, without photos. */
export async function buildJsonExport(): Promise<Blob> {
  const { data } = await collectData();
  return new Blob([JSON.stringify({ ...data, photos: [] }, null, 2)], { type: 'application/json' });
}

export function parseData(json: string): StashData {
  const data = JSON.parse(json) as StashData;
  if (data?.format !== 'stash-backup' || !Array.isArray(data.collections) || !Array.isArray(data.items)) {
    throw new Error('not-a-stash-backup');
  }
  if (data.schemaVersion > SCHEMA_VERSION) throw new Error('newer-version');
  return { ...data, tags: data.tags ?? [], photos: data.photos ?? [] };
}

export async function readBackupFile(file: Blob): Promise<{ data: StashData; photos: Photo[] }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!isZip) return { data: parseData(new TextDecoder().decode(bytes)), photos: [] };
  const entries = unzipSync(bytes);
  if (!entries['data.json']) throw new Error('not-a-stash-backup');
  const data = parseData(strFromU8(entries['data.json']));
  const photos: Photo[] = [];
  for (const meta of data.photos) {
    const raw = entries[meta.file];
    if (!raw) continue;
    const { file: _file, ...rest } = meta;
    photos.push({ ...rest, blob: new Blob([raw as BlobPart], { type: 'image/webp' }) });
  }
  return { data, photos };
}

function mergeRecords<T extends { id: string; updatedAt: number }>(current: T[], incoming: T[]): T[] {
  const byId = new Map(current.map((r) => [r.id, r]));
  const out: T[] = [];
  for (const r of incoming) {
    const mine = byId.get(r.id);
    if (!mine || r.updatedAt > mine.updatedAt) out.push(r);
  }
  return out;
}

export interface ImportResult {
  collections: number;
  items: number;
}

export async function importData(
  { data, photos }: { data: StashData; photos: Photo[] },
  mode: ImportMode
): Promise<ImportResult> {
  return db.transaction('rw', [db.collections, db.items, db.tags, db.photos, db.settings], async () => {
    if (mode === 'replace') {
      await Promise.all([db.collections.clear(), db.items.clear(), db.tags.clear(), db.photos.clear()]);
      await db.collections.bulkPut(data.collections);
      await db.items.bulkPut(data.items);
      await db.tags.bulkPut(data.tags);
      await db.photos.bulkPut(photos);
    } else {
      await db.collections.bulkPut(mergeRecords(await db.collections.toArray(), data.collections));
      await db.items.bulkPut(mergeRecords(await db.items.toArray(), data.items));
      await db.tags.bulkPut(mergeRecords(await db.tags.toArray(), data.tags));
      const have = new Set(await db.photos.toCollection().primaryKeys());
      await db.photos.bulkPut(photos.filter((p) => !have.has(p.id)));
    }
    return {
      collections: data.collections.filter((c) => !c.deletedAt).length,
      items: data.items.filter((i) => !i.deletedAt).length
    };
  });
}

export function countLiveItems(data: StashData): number {
  return data.items.filter((i) => !i.deletedAt).length;
}
