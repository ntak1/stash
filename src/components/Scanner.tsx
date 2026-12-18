import { useEffect, useRef, useState } from 'react';
import { useLang } from '../i18n';

interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: new (o: { formats: string[] }) => Detector;
  }
}

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

/**
 * Camera barcode scanner for ISBNs. Uses the browser's BarcodeDetector where it
 * exists (Android Chrome) and loads ZXing on demand elsewhere (iOS Safari).
 */
export function Scanner({ onResult, onClose }: { onResult: (code: string) => void; onClose: () => void }) {
  const { t } = useLang();
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    let cleanup: (() => void) | undefined;
    const done = (code: string) => {
      if (stop) return;
      stop = true;
      onResult(code);
    };
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(t('scan.noCamera'));
        return;
      }
      try {
        if (window.BarcodeDetector) {
          const detector = new window.BarcodeDetector({ formats: FORMATS });
          const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
          cleanup = () => stream.getTracks().forEach((tr) => tr.stop());
          if (stop || !video.current) return cleanup();
          video.current.srcObject = stream;
          await video.current.play();
          while (!stop) {
            const codes = await detector.detect(video.current).catch(() => []);
            if (codes[0]?.rawValue) return done(codes[0].rawValue);
            await new Promise((r) => setTimeout(r, 250));
          }
        } else {
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          if (stop || !video.current) return;
          const reader = new BrowserMultiFormatReader();
          const controls = await reader.decodeFromConstraints(
            { video: { facingMode: 'environment' } },
            video.current,
            (result) => {
              if (result) done(result.getText());
            }
          );
          cleanup = () => controls.stop();
          if (stop) cleanup();
        }
      } catch {
        setError(t('scan.noCamera'));
      }
    })();
    return () => {
      stop = true;
      cleanup?.();
    };
  }, [onResult, t]);

  return (
    <div className="scanner" role="dialog" aria-modal="true" aria-label={t('scan.title')}>
      {error ? <p className="scanner-msg">{error}</p> : <video ref={video} playsInline muted />}
      {!error && <p className="scanner-msg">{t('scan.hint')}</p>}
      <button className="btn btn-block" onClick={onClose}>
        {t('common.cancel')}
      </button>
    </div>
  );
}
