import { lookupDmc } from '../data/dmc';
import { cleanPage } from './scanPage';

const MAX = 2600;

/** Fixes what text recognition gets wrong in color numbers, and keeps only lines that can hold a color. */
export function tidyPhotoText(text: string): string {
  return text
    .split(/\r?\n/)
    .flatMap((line) => {
      const fixed = line
        .replace(/(?<![\p{L}\d])[\dOoIlS]{3,4}(?![\p{L}\d])/gu, (m) =>
          (m.match(/\d/g)?.length ?? 0) < 2 ? m : m.replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5')
        )
        .replace(/(?<!\d)85200(?!\d)/g, 'B5200')
        // Two columns read as one line: "310 Black 321 Red" becomes two lines.
        .replace(
          /(\p{L}{3,})([^\p{L}\d]+(?:[\p{L}\d][^\p{L}\d]+)?(?:dmc\s*)?)(\d{3,4})(?=\s+(?!(?:stitches|sts?|pontos?|skeins?|meadas?|x)(?!\p{L}))\p{L}{3,})/giu,
          (m, word: string, gap: string, code: string) =>
            /^(?:anchor|dmc)$/i.test(word) || !lookupDmc(code) ? m : `${word}\n${gap.trim()} ${code}`
        );
      return fixed.split('\n');
    })
    .map((l) => l.trim())
    .filter((l) => /\d{2}/.test(l) || /(?<!\p{L})(?:blanc|ecru|white|branco)(?!\p{L})/iu.test(l))
    .join('\n');
}

async function toCleanCanvas(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  // Small screenshots are enlarged: letters need some height to be readable.
  const scale = Math.min(2, MAX / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  ctx.putImageData(new ImageData(cleanPage(ctx.getImageData(0, 0, w, h).data, w, h), w, h), 0, 0);
  return canvas;
}

/**
 * Reads the text in photos of a pattern's color key. Everything runs on the
 * device: the reader (about 7 MB) is downloaded from this site the first time.
 */
export async function readPhotos(files: Blob[]): Promise<string> {
  const [{ createWorker, PSM }, { default: workerPath }, { default: corePath }, { default: dataUrl }] = await Promise.all([
    import('tesseract.js'),
    import('tesseract.js/dist/worker.min.js?url'),
    import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'),
    import('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url')
  ]);
  // The reader looks for "eng.traineddata.gz" in this folder, so the build keeps that file's name.
  const langPath = new URL(dataUrl, location.href).href.replace(/\/[^/]*$/, '');
  const worker = await createWorker('eng', 1, {
    langPath,
    workerPath,
    corePath,
    workerBlobURL: false,
    cacheMethod: 'none'
  });
  try {
    // Keeps each row of the key on one line, with its name and skeins.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    const texts: string[] = [];
    for (const f of files) texts.push(tidyPhotoText((await worker.recognize(await toCleanCanvas(f))).data.text));
    return texts.filter(Boolean).join('\n');
  } finally {
    await worker.terminate();
  }
}
