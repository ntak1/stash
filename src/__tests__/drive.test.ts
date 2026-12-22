import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings } from '../db';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SESSION = 'https://www.googleapis.com/upload/drive/v3/files?upload_id=abc';

function signIn() {
  sessionStorage.setItem('stash.driveToken', JSON.stringify({ token: 'tok', exp: Date.now() + 3600_000 }));
}

function fakeGoogle(response: object) {
  window.google = {
    accounts: { oauth2: { initTokenClient: (c) => ({ requestAccessToken: () => c.callback(response) }) } }
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client');
  sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  delete window.google;
});

describe('Google sign-in', () => {
  it('keeps the token when Drive access is granted', async () => {
    fakeGoogle({ access_token: 'tok', expires_in: 3600, scope: `openid ${SCOPE}` });
    const drive = await import('../lib/drive');
    expect(await drive.connect()).toBe('tok');
    expect(drive.hasValidToken()).toBe(true);
  });

  it('refuses a sign-in where the Drive permission was unticked', async () => {
    fakeGoogle({ access_token: 'tok', expires_in: 3600, scope: 'openid' });
    const drive = await import('../lib/drive');
    await expect(drive.connect()).rejects.toThrow('drive-scope-missing');
    expect(drive.hasValidToken()).toBe(false);
  });
});

describe('Drive upload', () => {
  function fakeDrive(onList: () => Response) {
    const calls: { url: string; method: string; body: unknown }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      calls.push({ url, method, body: init.body });
      if (url.includes('uploadType=resumable')) return new Response(null, { headers: { Location: SESSION } });
      if (method === 'PUT') return json({ id: 'new' });
      if (method === 'DELETE') return new Response(null, { status: 204 });
      if (decodeURIComponent(url).includes('google-apps.folder')) return json({ files: [{ id: 'folder' }] });
      return onList();
    });
    return calls;
  }

  it('sends the zip through a resumable session and keeps ten backups', async () => {
    signIn();
    const files = Array.from({ length: 12 }, (_, n) => ({ id: `b${n}`, name: 'stash-backup', createdTime: '' }));
    const calls = fakeDrive(() => json({ files }));
    const drive = await import('../lib/drive');
    const zip = new Blob(['zip']);
    await drive.uploadBackup(zip, 'stash-backup-2026-12-22.zip', 3);

    expect(calls.find((c) => c.method === 'PUT')).toMatchObject({ url: SESSION, body: zip });
    const deleted = calls.filter((c) => c.method === 'DELETE').map((c) => c.url.split('/').pop());
    expect(deleted).toEqual(['b10', 'b11']);
  });

  it('still succeeds when cleaning up old backups fails', async () => {
    signIn();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    fakeDrive(() => json({}, 500));
    const drive = await import('../lib/drive');
    await expect(drive.uploadBackup(new Blob(['zip']), 'b.zip', 1)).resolves.toBeUndefined();
  });

  it('explains a full Drive and an expired sign-in', async () => {
    signIn();
    const drive = await import('../lib/drive');
    const replies = [json({ error: { errors: [{ reason: 'storageQuotaExceeded' }] } }, 403), json({}, 401)];
    vi.stubGlobal('fetch', async () => replies.shift());
    const full = await drive.listBackups().catch((e) => e);
    expect(drive.driveErrorKey(full)).toBe('drive.err_full');
    const expired = await drive.listBackups().catch((e) => e);
    expect(drive.driveErrorKey(expired)).toBe('drive.err_expired');
    expect(drive.hasValidToken()).toBe(false);
  });
});

describe('backupDue', () => {
  it('needs both a change and a day-old backup', async () => {
    const { backupDue } = await import('../lib/backupFlow');
    const now = Date.now();
    const day = 24 * 3600_000;
    expect(backupDue({ ...defaultSettings, lastChangeAt: now })).toBe(true);
    expect(backupDue({ ...defaultSettings, lastChangeAt: now, lastBackupAt: now - 1000 })).toBe(false);
    expect(backupDue({ ...defaultSettings, lastChangeAt: now - 3 * day, lastBackupAt: now - 2 * day })).toBe(false);
    expect(backupDue({ ...defaultSettings, lastChangeAt: now, lastBackupAt: now - 2 * day })).toBe(true);
  });
});
