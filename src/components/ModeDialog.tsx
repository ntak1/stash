import { useCallback, useRef, useState } from 'react';
import { useLang } from '../i18n';
import type { ImportMode } from '../lib/backup';

/** Asks whether a restore should merge with or replace the data on this device. */
export function useModeDialog(): [React.ReactNode, (itemCount?: number) => Promise<ImportMode | null>] {
  const { t } = useLang();
  const [open, setOpen] = useState<{ count?: number } | null>(null);
  const resolver = useRef<(m: ImportMode | null) => void>(() => {});

  const ask = useCallback((count?: number) => {
    setOpen({ count });
    return new Promise<ImportMode | null>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const answer = (m: ImportMode | null) => {
    setOpen(null);
    resolver.current(m);
  };

  const node = open && (
    <div className="sheet-backdrop" onClick={() => answer(null)}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="mode-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="mode-title" className="h3">
          {t('restore.title')}
        </h2>
        {open.count != null && <p className="muted small">{t('drive.itemCount', { count: open.count })}</p>}
        <button className="btn btn-primary btn-block" onClick={() => answer('merge')}>
          {t('restore.merge')}
        </button>
        <p className="muted small">{t('restore.mergeHint')}</p>
        <button className="btn btn-block btn-danger" onClick={() => answer('replace')}>
          {t('restore.replace')}
        </button>
        <p className="muted small">{t('restore.replaceHint')}</p>
        <button className="text-btn" onClick={() => answer(null)}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
  return [node, ask];
}
