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

export const clientId: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID || undefined;
export const driveConfigured = !!clientId;

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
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
          revoke(token: string, done?: () => void): void;
        };
      };
    };
  }
}

let gisPromise: Promise<void> | null = null;
function loadGis(): Promise<void> {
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

/** Asks Google for an access token. Must be called from a tap when no token is cached. */
export async function connect(): Promise<string> {
  const existing = cachedToken();
  if (existing) return existing;
  if (!clientId) throw new Error('drive-not-configured');
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error(r.error ?? 'no-token'));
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

export function disconnect(): void {
  const token = cachedToken();
  sessionStorage.removeItem(TOKEN_KEY);
  if (token && window.google?.accounts) window.google.accounts.oauth2.revoke(token);
}

async function call(path: string, init: RequestInit = {}, base = API): Promise<Response> {
  const token = cachedToken() ?? (await connect());
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` }
  });
  if (res.status === 401) sessionStorage.removeItem(TOKEN_KEY);
  if (!res.ok) throw new Error(`drive-${res.status}`);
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
  const body = new FormData();
  body.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
  body.append('file', zip);
  await call('/files?uploadType=multipart&fields=id', { method: 'POST', body }, UPLOAD);
  // Keep the newest backups, delete older ones that Stash created.
  const all = await listBackups();
  for (const old of all.slice(KEEP)) await call(`/files/${old.id}`, { method: 'DELETE' });
}

export async function downloadBackup(id: string): Promise<Blob> {
  return (await call(`/files/${id}?alt=media`)).blob();
}
