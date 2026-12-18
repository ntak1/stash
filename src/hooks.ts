import { useLiveQuery } from 'dexie-react-hooks';
import { db, defaultSettings } from './db';
import type { Collection, Item } from './types';

export function useCollections(includeArchived = false): Collection[] | undefined {
  return useLiveQuery(async () => {
    const all = await db.collections.orderBy('sortOrder').toArray();
    return all.filter((c) => !c.deletedAt && (includeArchived || !c.archived));
  }, [includeArchived]);
}

export function useCollection(id: string | undefined): Collection | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null;
    const c = await db.collections.get(id);
    return c && !c.deletedAt ? c : null;
  }, [id]);
}

export function useItems(collectionId: string | undefined): Item[] | undefined {
  return useLiveQuery(async () => {
    if (!collectionId) return [];
    const items = await db.items.where('collectionId').equals(collectionId).toArray();
    return items.filter((i) => !i.deletedAt);
  }, [collectionId]);
}

export function useAllItems(): Item[] | undefined {
  return useLiveQuery(async () => (await db.items.toArray()).filter((i) => !i.deletedAt));
}

export function useItem(id: string | undefined): Item | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null;
    const i = await db.items.get(id);
    return i && !i.deletedAt ? i : null;
  }, [id]);
}

export function useSettings() {
  return useLiveQuery(async () => (await db.settings.get('settings')) ?? defaultSettings) ?? defaultSettings;
}
