/**
 * Fetches a URL and reads its body, giving up after `ms` milliseconds so a slow
 * or stalled server can never leave the app waiting forever.
 */
export async function fetchWithTimeout<T>(
  url: string,
  read: (res: Response) => Promise<T>,
  ms = 10000
): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    return await read(res);
  } finally {
    clearTimeout(timer);
  }
}
