import { buildBackupZip } from './backup';
import { hasValidToken, uploadBackup, driveConfigured } from './drive';
import { today } from './share';
import { db } from '../db';
import { getSettings, updateSettings } from '../db/repo';
import type { Settings } from '../types';

const DAY = 24 * 60 * 60 * 1000;

/** True when something changed since the last backup and that backup is over a day old. */
export function backupDue(s: Settings): boolean {
  const last = s.lastBackupAt ?? 0;
  return (s.lastChangeAt ?? 0) > last && Date.now() - last > DAY;
}

let running: Promise<void> | null = null;

/** Needs a Drive token: call drive.connect() first. A second call joins the backup already running. */
export function backupToDrive(): Promise<void> {
  running ??= doBackup().finally(() => {
    running = null;
  });
  return running;
}

async function doBackup(): Promise<void> {
  // Edits made while the upload runs aren't in this zip, so they must count as newer than it.
  const startedAt = Date.now();
  const zip = await buildBackupZip();
  const count = await db.items.filter((i) => !i.deletedAt).count();
  await uploadBackup(zip, `stash-backup-${today()}.zip`, count);
  await updateSettings({ lastBackupAt: startedAt, driveConnected: true });
}

/**
 * Daily automatic backup while the app is open, online and something changed.
 * Browsers only let Google sign-in open from a tap, so this runs when this
 * session already holds a Drive token. Otherwise Home offers a one-tap backup.
 */
export async function maybeAutoBackup(): Promise<boolean> {
  if (!driveConfigured || !navigator.onLine || !hasValidToken()) return false;
  const s = await getSettings();
  if (!s.driveConnected || !backupDue(s)) return false;
  await backupToDrive();
  return true;
}
