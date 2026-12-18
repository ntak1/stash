import { fetchWithTimeout } from './net';

const MAX = 1600;

/** Resizes an image file on the device to at most 1600 px and encodes it as WebP. */
export async function resizeImage(file: Blob): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/webp', 0.85)
  );
  return { blob, width, height };
}

/** Downloads a cover image (e.g. from Open Library) and stores it like a user photo. */
export async function fetchImage(url: string) {
  const blob = await fetchWithTimeout(url, async (res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.blob();
  }, 15000);
  return resizeImage(blob);
}
