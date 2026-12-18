import { cleanIsbn, isValidIsbn } from './isbn';

/**
 * Camera reads of a blurry barcode can produce wrong digits that still pass the
 * EAN check digit. Accept a code only once it is a valid ISBN and the same code
 * was read `needed` times in a row.
 */
export class ScanConfirmer {
  private last: string | null = null;
  private count = 0;
  constructor(private needed = 3) {}

  /** Feeds one read; returns the confirmed ISBN, or null while still unsure. */
  push(raw: string): string | null {
    const code = cleanIsbn(raw);
    if (!isValidIsbn(code)) return null;
    if (code === this.last) this.count++;
    else {
      this.last = code;
      this.count = 1;
    }
    return this.count >= this.needed ? code : null;
  }

  get progress(): number {
    return this.count / this.needed;
  }
}
