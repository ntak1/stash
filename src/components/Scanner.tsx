import { useEffect, useRef, useState } from 'react';
import { useLang } from '../i18n';
import { ScanConfirmer, type ScanKind } from '../lib/scanConfirm';

interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: new (o: { formats: string[] }) => Detector;
  }
}

/** Camera features that Chrome on Android exposes but TypeScript's DOM types don't list. */
interface CamCaps extends MediaTrackCapabilities {
  focusMode?: string[];
  zoom?: { min: number; max: number; step: number };
  torch?: boolean;
}
type CamConstraint = MediaTrackConstraintSet & { focusMode?: string; zoom?: number; torch?: boolean };

async function applyCam(track: MediaStreamTrack, c: CamConstraint) {
  try {
    await track.applyConstraints({ advanced: [c] } as MediaTrackConstraints);
  } catch {
    /* the camera ignores what it doesn't support */
  }
}

/**
 * Camera barcode scanner for ISBNs and product barcodes (EAN-13, UPC-A, EAN-8). Asks for a high-resolution stream with
 * continuous autofocus, starts at 2× zoom where the phone allows it (so the
 * book can be held far enough away for the lens to focus), and only accepts a
 * code that is valid (an ISBN, in `isbn` mode) and read three times in a row. Uses BarcodeDetector
 * where available (Android Chrome) and ZXing elsewhere (iOS Safari).
 */
export function Scanner({
  onResult,
  onClose,
  kind = 'isbn'
}: {
  onResult: (code: string) => void;
  onClose: () => void;
  kind?: ScanKind;
}) {
  const { t } = useLang();
  const video = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [caps, setCaps] = useState<CamCaps | null>(null);
  const [zoom, setZoom] = useState(1);
  const [torch, setTorch] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let stop = false;
    let stopZxing: (() => void) | undefined;
    let stream: MediaStream | undefined;
    const confirmer = new ScanConfirmer(3, kind);
    const seen = (raw: string) => {
      if (stop) return;
      const code = confirmer.push(raw);
      setProgress(confirmer.progress);
      if (code) {
        stop = true;
        navigator.vibrate?.(60);
        onResult(code);
      }
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(t('scan.noCamera'));
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }
        });
        if (stop || !video.current) return;
        const track = stream.getVideoTracks()[0];
        trackRef.current = track;
        const c = (track.getCapabilities?.() ?? {}) as CamCaps;
        setCaps(c);
        if (c.focusMode?.includes('continuous')) await applyCam(track, { focusMode: 'continuous' });
        if (c.zoom && c.zoom.max >= 2) {
          await applyCam(track, { zoom: 2 });
          setZoom(2);
        }
        video.current.srcObject = stream;
        await video.current.play();

        if (window.BarcodeDetector) {
          const detector = new window.BarcodeDetector({ formats: kind === 'isbn' ? ['ean_13'] : ['ean_13', 'upc_a', 'ean_8'] });
          while (!stop) {
            const codes = await detector.detect(video.current).catch(() => []);
            for (const code of codes) seen(code.rawValue);
            await new Promise((r) => setTimeout(r, 120));
          }
        } else {
          const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
            import('@zxing/browser'),
            import('@zxing/library')
          ]);
          const hints = new Map();
          hints.set(
            DecodeHintType.POSSIBLE_FORMATS,
            kind === 'isbn' ? [BarcodeFormat.EAN_13] : [BarcodeFormat.EAN_13, BarcodeFormat.UPC_A, BarcodeFormat.EAN_8]
          );
          hints.set(DecodeHintType.TRY_HARDER, true);
          const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 100 });
          if (stop) return;
          const controls = await reader.decodeFromStream(stream, video.current, (result) => {
            if (result) seen(result.getText());
          });
          stopZxing = () => controls.stop();
          if (stop) stopZxing();
        }
      } catch {
        setError(t('scan.noCamera'));
      }
    })();

    return () => {
      stop = true;
      stopZxing?.();
      stream?.getTracks().forEach((tr) => tr.stop());
      trackRef.current = null;
    };
  }, [onResult, t, kind]);

  const refocus = async () => {
    const track = trackRef.current;
    if (!track || !caps?.focusMode) return;
    if (caps.focusMode.includes('single-shot')) await applyCam(track, { focusMode: 'single-shot' });
    if (caps.focusMode.includes('continuous')) await applyCam(track, { focusMode: 'continuous' });
  };

  const setZoomLevel = async (z: number) => {
    if (!trackRef.current) return;
    await applyCam(trackRef.current, { zoom: z });
    setZoom(z);
  };

  const toggleTorch = async () => {
    if (!trackRef.current) return;
    await applyCam(trackRef.current, { torch: !torch });
    setTorch(!torch);
  };

  const zoomLevels = caps?.zoom ? [1, 2, 3].filter((z) => z >= caps.zoom!.min && z <= caps.zoom!.max) : [];

  return (
    <div className="scanner" role="dialog" aria-modal="true" aria-label={t('scan.title')}>
      {error ? (
        <p className="scanner-msg">{error}</p>
      ) : (
        <>
          <div className="scanner-view" onClick={refocus}>
            <video ref={video} playsInline muted />
            <div className="scanner-guide" aria-hidden="true">
              <div className="scanner-progress" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>
          <p className="scanner-msg">{progress > 0 ? t('scan.holdStill') : t('scan.hint')}</p>
          {(zoomLevels.length > 1 || caps?.torch) && (
            <div className="scanner-tools">
              {zoomLevels.length > 1 &&
                zoomLevels.map((z) => (
                  <button key={z} className={`chip ${zoom === z ? 'chip-on' : ''}`} onClick={() => setZoomLevel(z)}>
                    {z}×
                  </button>
                ))}
              {caps?.torch && (
                <button className={`chip ${torch ? 'chip-on' : ''}`} aria-pressed={torch} onClick={toggleTorch}>
                  {t('scan.light')}
                </button>
              )}
            </div>
          )}
        </>
      )}
      <button className="btn btn-block" onClick={onClose}>
        {t('common.cancel')}
      </button>
    </div>
  );
}
