import { buildBackupZip } from './backup';
import { hasValidToken, uploadBackup, driveConfigured } from './drive';
import { today } from './share';
import { db } from '../db';
import { getSettings, updateSettings } from '../db/repo';

const DAY = 24 * 60 * 60 * 1000;

export async function backupToDrive(): Promise<void> {
  const zip = await buildBackupZip();
  const count = await db.items.filter((i) => !i.deletedAt).count();
  await uploadBackup(zip, `stash-backup-${today()}.zip`, count);
  await updateSettings({ lastBackupAt: Date.now(), driveConnected: true });
}

/**
 * Daily automatic backup while the app is open, online and something changed.
 * Browsers only let Google sign-in open from a tap, so this runs when this
 * session already holds a Drive token.
 */
export async function maybeAutoBackup(): Promise<boolean> {
  if (!driveConfigured || !navigator.onLine || !hasValidToken()) return false;
  const s = await getSettings();
  if (!s.driveConnected) return false;
  const changed = (s.lastChangeAt ?? 0) > (s.lastBackupAt ?? 0);
  const due = Date.now() - (s.lastBackupAt ?? 0) > DAY;
  if (!changed || !due) return false;
  await backupToDrive();
  return true;
}
