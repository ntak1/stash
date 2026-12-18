import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLang } from '../i18n';
import { ensureBarcodeField, findByCode, itemTitle, setItemValue } from '../db/repo';
import { Scanner } from './Scanner';
import { ItemRow, SwatchCard } from './ItemViews';
import { useToast } from './Toast';
import type { Collection, Item } from '../types';

/**
 * Scans a product barcode and says whether it is already in the collection:
 * handy in a shop. Floss can be counted up by one skein right away; a code
 * nobody has yet opens the add form with the code filled in.
 */
export function ScanCheck({ c, onClose }: { c: Collection; onClose: () => void }) {
  const { t } = useLang();
  const nav = useNavigate();
  const toast = useToast();
  const [scanning, setScanning] = useState(true);
  const [result, setResult] = useState<{ code: string; item?: Item; c: Collection } | null>(null);

  const onResult = useCallback(
    async (code: string) => {
      setScanning(false);
      const col = await ensureBarcodeField(c);
      setResult({ code, c: col, item: await findByCode(col, code) });
    },
    [c]
  );

  const plusOne = async () => {
    if (!result?.item) return;
    const n = (Number(result.item.values.skeins) || 0) + 1;
    await setItemValue(result.item, result.c, 'skeins', n);
    setResult({ ...result, item: { ...result.item, values: { ...result.item.values, skeins: n } } });
    toast(t('barcode.nowSkeins', { count: n }));
  };

  if (scanning) return <Scanner kind="product" onResult={onResult} onClose={onClose} />;
  if (!result) return null;
  const { item } = result;
  const isFloss = result.c.templateId === 'floss';

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="scan-title" onClick={(e) => e.stopPropagation()}>
        {item ? (
          <>
            <h2 id="scan-title" className="h3">
              {t('barcode.haveIt')}: {itemTitle(item, result.c)}
            </h2>
            {isFloss ? <SwatchCard item={item} c={result.c} /> : <ItemRow item={item} c={result.c} />}
            {isFloss && (
              <button className="btn btn-primary btn-block" onClick={plusOne}>
                {t('barcode.plusOne')}
              </button>
            )}
            <button className={`btn btn-block ${isFloss ? '' : 'btn-primary'}`} onClick={() => nav(`/i/${item.id}`)}>
              {t('barcode.open')}
            </button>
          </>
        ) : (
          <>
            <h2 id="scan-title" className="h3">
              {t('barcode.notYet')}
            </h2>
            <p className="muted small">{result.code}</p>
            <button
              className="btn btn-primary btn-block"
              onClick={() => nav(`/c/${result.c.id}/new?code=${encodeURIComponent(result.code)}`)}
            >
              {t('barcode.add')}
            </button>
          </>
        )}
        <button
          className="btn btn-block"
          onClick={() => {
            setResult(null);
            setScanning(true);
          }}
        >
          {t('barcode.scanAnother')}
        </button>
        <button className="text-btn" onClick={onClose}>
          {t('barcode.close')}
        </button>
      </div>
    </div>
  );
}
