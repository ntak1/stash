import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db';
import { createCollection, deleteItem, saveItem } from '../db/repo';
import { buildBackupZip, importData, parseData, readBackupFile, collectData } from '../lib/backup';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('backup', () => {
  it('round-trips through the .zip format', async () => {
    const c = await createCollection('books', 'Livros');
    await saveItem(c, { title: 'Torto Arado', authors: 'Itamar Vieira Junior' });
    const zip = await buildBackupZip();

    await Promise.all(db.tables.map((t) => t.clear()));
    const parsed = await readBackupFile(zip);
    const res = await importData(parsed, 'replace');
    expect(res).toEqual({ collections: 1, items: 1 });
    const items = await db.items.toArray();
    expect(items[0].values.title).toBe('Torto Arado');
  });

  it('merge keeps the newest version of each record', async () => {
    const c = await createCollection('floss', 'Linhas');
    const a = await saveItem(c, { code: '310', skeins: 1 });
    const { data } = await collectData();

    // A newer local edit must survive a merge with the older backup.
    await saveItem(c, { code: '310', skeins: 5 }, { ...a, updatedAt: a.updatedAt });
    await db.items.update(a.id, { updatedAt: a.updatedAt + 1000 });
    const b = await saveItem(c, { code: '321', skeins: 2 });
    await db.items.delete(b.id);

    await importData({ data, photos: [] }, 'merge');
    expect((await db.items.get(a.id))?.values.skeins).toBe(5);
    expect(await db.items.count()).toBe(1);
  });

  it('keeps deletions as tombstones', async () => {
    const c = await createCollection('custom', 'Coisas');
    const i = await saveItem(c, { name: 'x' });
    await deleteItem(i.id);
    const { data } = await collectData();
    expect(data.items[0].deletedAt).toBeTruthy();
  });

  it('rejects files that are not Stash backups', () => {
    expect(() => parseData('{"hello":1}')).toThrow('not-a-stash-backup');
  });
});
