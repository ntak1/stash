import { cleanIsbn, isValidIsbn } from './isbn';
import { cleanBarcode, isValidBarcode } from './barcode';

export type ScanKind = 'isbn' | 'product';

const accept: Record<ScanKind, (raw: string) => string | null> = {
  isbn: (raw) => {
    const code = cleanIsbn(raw);
    return isValidIsbn(code) ? code : null;
  },
  product: (raw) => {
    const code = cleanBarcode(raw);
    return isValidBarcode(code) ? code : null;
  }
};

/**
 * Camera reads of a blurry barcode can produce wrong digits that still pass the
 * check digit. Accept a code only once it is valid (an ISBN, or any product
 * barcode) and the same code was read `needed` times in a row.
 */
export class ScanConfirmer {
  private last: string | null = null;
  private count = 0;
  constructor(
    private needed = 3,
    private kind: ScanKind = 'isbn'
  ) {}

  /** Feeds one read; returns the confirmed code, or null while still unsure. */
  push(raw: string): string | null {
    const code = accept[this.kind](raw);
    if (!code) return null;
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
