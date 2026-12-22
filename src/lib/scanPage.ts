/**
 * Turns a photo of a page into clean black text on white, so the text reader
 * copes with shadows, paper color, table lines and color swatches.
 *
 * Each pixel is compared with the brightness around it. Then every connected
 * dark shape much bigger than a letter (table grids, swatches, picture edges)
 * or smaller than a dot is erased.
 */
export function cleanPage(rgba: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray<ArrayBuffer> {
  const n = w * h;
  const gray = new Uint8Array(n);
  for (let i = 0; i < n; i++) gray[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8;

  // Summed-area table: the mean of any box in four look-ups.
  const W = w + 1;
  const sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
    }
  }
  const mean = (x: number, y: number, r: number) => {
    const x0 = Math.max(0, x - r);
    const y0 = Math.max(0, y - r);
    const x1 = Math.min(w, x + r + 1);
    const y1 = Math.min(h, y + r + 1);
    return (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
  };

  const long = Math.max(w, h);
  const radius = Math.max(8, Math.round(long / 100));
  const dark = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) if (mean(x, y, 1) < mean(x, y, radius) * 0.84) dark[y * w + x] = 1;
  }

  const out = new Uint8ClampedArray(n * 4).fill(255);
  const maxHeight = long / 25;
  const maxWidth = long / 12;
  const minSize = Math.max(4, (long / 900) ** 2);
  const stack = new Int32Array(n);
  const shape = new Int32Array(n);

  /** Copies letter-sized shapes to the output and marks the pixels of bigger ones with 3. */
  const keepLetters = (minHeight: number) => {
    for (let start = 0; start < n; start++) {
      if (dark[start] !== 1) continue;
      let top = 0;
      let size = 0;
      let [minX, maxX, minY, maxY] = [w, 0, h, 0];
      stack[top++] = start;
      dark[start] = 2;
      while (top) {
        const i = stack[--top];
        shape[size++] = i;
        const x = i % w;
        const y = (i - x) / w;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++) {
          for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
            const j = ny * w + nx;
            if (dark[j] === 1) {
              dark[j] = 2;
              stack[top++] = j;
            }
          }
        }
      }
      if (size < minSize || maxY - minY < minHeight) continue;
      const big = maxY - minY > maxHeight || maxX - minX > maxWidth;
      for (let k = 0; k < size; k++) {
        if (big) dark[shape[k]] = 3;
        else out.fill(0, shape[k] * 4, shape[k] * 4 + 3);
      }
    }
  };

  /** Finds straight runs too long for a letter in the big shapes, along rows or columns. */
  const erase = new Uint8Array(n);
  const markLines = (count: number, length: number, step: number, stride: number, minRun: number) => {
    for (let a = 0; a < count; a++) {
      let run = 0;
      for (let b = 0; b <= length; b++) {
        if (b < length && dark[a * stride + b * step] === 3) run++;
        else {
          if (run >= minRun) {
            for (let k = b - run; k < b; k++) {
              // The blurred edge of the line goes too.
              for (const side of [a - 1, a, a + 1]) if (side >= 0 && side < count) erase[side * stride + k * step] = 1;
            }
          }
          run = 0;
        }
      }
    }
  };

  keepLetters(0);
  // A letter touching a table line is part of the grid's shape: take the lines out and look again.
  markLines(h, w, 1, w, Math.round(long / 50));
  markLines(w, h, w, 1, Math.round(long / 50));
  // So are color swatches: solid blocks much thicker than a pen stroke.
  const block = Math.max(5, Math.round(long / 240));
  const margin = 3;
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += dark[y * w + x] === 3 ? 1 : 0;
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
    }
  }
  for (let y = 0; y + block <= h; y++) {
    for (let x = 0; x + block <= w; x++) {
      const solid = sum[(y + block) * W + x + block] - sum[y * W + x + block] - sum[(y + block) * W + x] + sum[y * W + x];
      if (solid < block * block * 0.95) continue;
      for (let j = Math.max(0, y - margin); j < Math.min(h, y + block + margin); j++) {
        erase.fill(1, j * w + Math.max(0, x - margin), j * w + Math.min(w, x + block + margin));
      }
    }
  }
  for (let i = 0; i < n; i++) if (dark[i] === 3) dark[i] = erase[i] ? 0 : 1;
  // Low leftovers are crumbs of the lines, not letters.
  keepLetters(long / 220);
  return out;
}
