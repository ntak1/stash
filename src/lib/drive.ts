/**
 * Google Drive backup using Google Identity Services (token model) and the Drive REST API.
 * Only the drive.file scope is requested, so Stash can reach only files it created.
 */
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_NAME = 'Stash';
const KEEP = 10;
const TOKEN_KEY = 'stash.driveToken';

/**
 * Stash's OAuth client ID. It is public by design: Google only accepts it from
 * the authorized origins of the "Stash" Google Cloud project.
 */
const DEFAULT_CLIENT_ID = '38014041200-osevr0r9dd4oueu00si3o3b6rsdfn2ec.apps.googleusercontent.com';

export const clientId: string = import.meta.env.VITE_GOOGLE_CLIENT_ID || DEFAULT_CLIENT_ID;

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  /** Space-separated scopes the person actually granted. */
  scope?: string;
  error?: string;
}
interface TokenClient {
  requestAccessToken(o?: { prompt?: string }): void;
}
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(c: {
            client_id: string;
            scope: string;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: { type: string }) => void;
          }): TokenClient;
        };
      };
    };
  }
}

let gisPromise: Promise<void> | null = null;
/** Loads Google's sign-in script. Call it early so the sign-in window can open right on the tap. */
export function loadGis(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve();
  gisPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gisPromise = null;
      reject(new Error('gis-load-failed'));
    };
    document.head.appendChild(s);
  });
  return gisPromise;
}

function cachedToken(): string | null {
  try {
    const raw = sessionStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const { token, exp } = JSON.parse(raw) as { token: string; exp: number };
    return Date.now() < exp - 60_000 ? token : null;
  } catch {
    return null;
  }
}

export function hasValidToken(): boolean {
  return cachedToken() !== null;
}

/**
 * Asks Google for an access token. Must be called first thing in a tap when no
 * token is cached: browsers block the sign-in window after slower work.
 */
export async function connect(): Promise<string> {
  const existing = cachedToken();
  if (existing) return existing;
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error(r.error ?? 'no-token'));
        // Google lets people untick the Drive permission and still finish signing in.
        if (!r.scope?.split(' ').includes(SCOPE)) return reject(new Error('drive-scope-missing'));
        sessionStorage.setItem(
          TOKEN_KEY,
          JSON.stringify({ token: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 })
        );
        resolve(r.access_token);
      },
      error_callback: (e) => reject(new Error(e.type))
    });
    client.requestAccessToken({ prompt: '' });
  });
}

/**
 * Forgets the sign-in on this device. It doesn't revoke the permission at Google,
 * because with drive.file that would also cut Stash off from its earlier backups.
 */
export function disconnect(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

async function failure(res: Response): Promise<Error> {
  if (res.status === 401) {
    sessionStorage.removeItem(TOKEN_KEY);
    return new Error('drive-401');
  }
  const body = await res.json().catch(() => null);
  const reason: string | undefined = body?.error?.errors?.[0]?.reason;
  return new Error(reason ? `drive-${res.status}-${reason}` : `drive-${res.status}`);
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const token = cachedToken();
  if (!token) throw new Error('drive-401');
  const res = await fetch(path.startsWith('https:') ? path : `${API}${path}`, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` }
  });
  if (!res.ok) throw await failure(res);
  return res;
}

async function folderId(): Promise<string> {
  const q = encodeURIComponent(
    `name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const found = await (await call(`/files?q=${q}&fields=files(id)&spaces=drive`)).json();
  if (found.files?.[0]) return found.files[0].id;
  const created = await (
    await call('/files?fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' })
    })
  ).json();
  return created.id;
}

export interface DriveBackup {
  id: string;
  name: string;
  createdTime: string;
  size?: string;
  itemCount?: number;
}

export async function listBackups(): Promise<DriveBackup[]> {
  const parent = await folderId();
  const q = encodeURIComponent(`'${parent}' in parents and trashed=false and name contains 'stash-backup'`);
  const r = await (
    await call(`/files?q=${q}&orderBy=createdTime desc&fields=files(id,name,createdTime,size,appProperties)`)
  ).json();
  return (r.files ?? []).map((f: DriveBackup & { appProperties?: { itemCount?: string } }) => ({
    id: f.id,
    name: f.name,
    createdTime: f.createdTime,
    size: f.size,
    itemCount: f.appProperties?.itemCount ? Number(f.appProperties.itemCount) : undefined
  }));
}

export async function uploadBackup(zip: Blob, name: string, itemCount: number): Promise<void> {
  const parent = await folderId();
  const meta = { name, parents: [parent], mimeType: 'application/zip', appProperties: { itemCount: String(itemCount) } };
  // Resumable upload: Drive's simpler multipart upload stops at 5 MB, which photos pass quickly.
  const session = await call(`${UPLOAD}/files?uploadType=resumable&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'application/zip' },
    body: JSON.stringify(meta)
  });
  const uploadUrl = session.headers.get('Location');
  if (!uploadUrl) throw new Error('drive-no-upload-url');
  await call(uploadUrl, { method: 'PUT', body: zip });
  // Keep the newest backups, delete older ones that Stash created. The new backup
  // is already safe, so a failed cleanup must not report the backup as failed.
  try {
    const all = await listBackups();
    for (const old of all.slice(KEEP)) await call(`/files/${old.id}`, { method: 'DELETE' });
  } catch (e) {
    console.warn('old backup cleanup failed', e);
  }
}

export async function downloadBackup(id: string): Promise<Blob> {
  return (await call(`/files/${id}?alt=media`)).blob();
}

const ERROR_KEYS: Record<string, string> = {
  popup_closed: 'drive.err_cancelled',
  access_denied: 'drive.err_cancelled',
  popup_failed_to_open: 'drive.err_popup',
  'drive-scope-missing': 'drive.err_scope',
  'drive-401': 'drive.err_expired',
  'drive-403-storageQuotaExceeded': 'drive.err_full',
  'drive-403-accessNotConfigured': 'drive.err_apiOff',
  'gis-load-failed': 'drive.err_offline'
};

/** Translation key that explains a Drive error, or null when there is nothing better than its message. */
export function driveErrorKey(e: unknown): string | null {
  // fetch() rejects with a TypeError when there is no connection.
  if (e instanceof TypeError) return 'drive.err_offline';
  return ERROR_KEYS[(e as Error)?.message] ?? null;
}
