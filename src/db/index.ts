import Dexie, { type EntityTable } from 'dexie';
import type { Collection, Item, Photo, Settings, Tag } from '../types';

export const SCHEMA_VERSION = 1;

export class StashDB extends Dexie {
  collections!: EntityTable<Collection, 'id'>;
  items!: EntityTable<Item, 'id'>;
  photos!: EntityTable<Photo, 'id'>;
  tags!: EntityTable<Tag, 'id'>;
  settings!: EntityTable<Settings, 'id'>;

  constructor(name = 'stash') {
    super(name);
    this.version(SCHEMA_VERSION).stores({
      collections: 'id, sortOrder, updatedAt',
      items: 'id, collectionId, updatedAt, createdAt',
      photos: 'id, itemId',
      tags: 'id, name',
      settings: 'id'
    });
  }
}

export const db = new StashDB();

export const defaultSettings: Settings = {
  id: 'settings',
  language: null,
  theme: 'system',
  lastBackupAt: null,
  driveConnected: false,
  lastChangeAt: null
};
