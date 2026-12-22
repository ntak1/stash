import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import { useLang } from '../i18n';
import { useSettings } from '../hooks';
import { updateSettings } from '../db/repo';
import { buildBackupZip, buildJsonExport, countLiveItems, importData, readBackupFile } from '../lib/backup';
import { useModeDialog } from '../components/ModeDialog';
import { backupToDrive } from '../lib/backupFlow';
import * as drive from '../lib/drive';
import { formatBytes, formatDate, formatRelative } from '../lib/format';
import { shareOrDownload, today } from '../lib/share';
import type { Lang, Theme } from '../types';

const DRIVE_ACTIONS = ['connect', 'backup', 'list', 'restore'];

export default function Settings() {
  const { t, lang } = useLang();
  const settings = useSettings();
  const toast = useToast();
  const [storage, setStorage] = useState<{ used: number; persisted: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [backups, setBackups] = useState<drive.DriveBackup[] | null>(null);
  const [modeDialog, askMode] = useModeDialog();

  useEffect(() => {
    (async () => {
      const est = await navigator.storage?.estimate?.();
      const persisted = (await navigator.storage?.persisted?.()) ?? false;
      setStorage({ used: est?.usage ?? 0, persisted });
    })();
  }, []);

  useEffect(() => {
    if (drive.driveConfigured) drive.loadGis().catch(() => {});
  }, []);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      console.error(e);
      const known = DRIVE_ACTIONS.includes(key) && drive.driveErrorKey(e);
      toast(known ? t(known) : t('settings.error', { message: (e as Error).message }));
    } finally {
      setBusy(null);
    }
  };

  const connect = () =>
    run('connect', async () => {
      await drive.connect();
      await updateSettings({ driveConnected: true });
      toast(t('drive.connected'));
    });

  const backupNow = () =>
    run('backup', async () => {
      await drive.connect();
      await backupToDrive();
      toast(t('drive.backedUp'));
    });

  const loadBackups = () => 
    run('list', async () => {
      await drive.connect();
      setBackups(await drive.listBackups());
    });

  const restore = (b: drive.DriveBackup) =>
    run('restore', async () => {
      const mode = await askMode(b.itemCount);
      if (!mode) return;
      await drive.connect();
      const file = await drive.downloadBackup(b.id);
      const res = await importData(await readBackupFile(file), mode);
      toast(t('restore.done', { count: res.items }));
    });

  const disconnect = () =>
    run('disconnect', async () => {
      drive.disconnect();
      await updateSettings({ driveConnected: false });
      setBackups(null);
    });

  const exportZip = () =>
    run('zip', async () => shareOrDownload(await buildBackupZip(), `stash-backup-${today()}.zip`));
  const exportJson = () => run('json', async () => shareOrDownload(await buildJsonExport(), `stash-${today()}.json`));

  const importFile = (f: File | undefined) =>
    f &&
    run('import', async () => {
      const parsed = await readBackupFile(f).catch(() => {
        throw new Error(t('restore.badFile'));
      });
      const mode = await askMode(countLiveItems(parsed.data));
      if (!mode) return;
      const res = await importData(parsed, mode);
      toast(t('restore.done', { count: res.items }));
    });

  const persist = async () => {
    const ok = await navigator.storage?.persist?.();
    setStorage((s) => (s ? { ...s, persisted: !!ok } : s));
    toast(ok ? t('storage.persisted') : t('storage.notPersisted'));
  };

  return (
    <main className="screen with-nav">
      <div className="page-head">
        <h1 className="h1">{t('settings.title')}</h1>
      </div>
      <div className="form">
        <section className="stack">
          <h2 className="h3">{t('settings.language')}</h2>
          <div className="segmented" role="radiogroup" aria-label={t('settings.language')}>
            {(['pt-BR', 'en'] as Lang[]).map((lg) => (
              <button key={lg} role="radio" aria-checked={lang === lg} onClick={() => updateSettings({ language: lg })}>
                {lg === 'pt-BR' ? 'Português (Brasil)' : 'English'}
              </button>
            ))}
          </div>
          <h2 className="h3">{t('settings.theme')}</h2>
          <div className="segmented" role="radiogroup" aria-label={t('settings.theme')}>
            {(['system', 'light', 'dark'] as Theme[]).map((th) => (
              <button key={th} role="radio" aria-checked={settings.theme === th} onClick={() => updateSettings({ theme: th })}>
                {t(`settings.theme_${th}`)}
              </button>
            ))}
          </div>
        </section>

        <section className="card pad-card stack">
          <h2 className="h3 row">
            <Icon name="cloud" /> {t('drive.title')}
          </h2>
          {!drive.driveConfigured ? (
            <p className="muted small">{t('drive.notConfigured')}</p>
          ) : (
            <>
              <p className="muted small">
                {settings.lastBackupAt
                  ? t('drive.lastBackup', { when: formatRelative(settings.lastBackupAt, lang) })
                  : t('drive.noBackupYet')}
              </p>
              {!settings.driveConnected ? (
                <button className="btn btn-primary btn-block" onClick={connect} disabled={!!busy}>
                  {t('drive.connect')}
                </button>
              ) : (
                <>
                  <button className="btn btn-primary btn-block" onClick={backupNow} disabled={!!busy}>
                    {busy === 'backup' ? t('drive.backingUp') : t('drive.backupNow')}
                  </button>
                  <button className="btn btn-block" onClick={loadBackups} disabled={!!busy}>
                    {busy === 'list' ? t('drive.loading') : t('drive.restore')}
                  </button>
                  {backups && (
                    <ul className="list">
                      {backups.length === 0 && <li className="muted small">{t('drive.noBackups')}</li>}
                      {backups.map((b) => (
                        <li key={b.id}>
                          <button className="item-row" onClick={() => restore(b)} disabled={!!busy}>
                            <span className="row-text">
                              <span className="row-title">{formatDate(b.createdTime, lang)}</span>
                              <span className="muted small">
                                {b.itemCount != null && t('drive.itemCount', { count: b.itemCount })}
                                {b.size && ` · ${formatBytes(Number(b.size), lang)}`}
                              </span>
                            </span>
                            <Icon name="download" size={18} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <button className="text-btn" onClick={disconnect}>
                    {t('drive.disconnect')}
                  </button>
                </>
              )}
              <p className="muted small">{t('drive.privacy')}</p>
            </>
          )}
        </section>

        <section className="card pad-card stack">
          <h2 className="h3">{t('export.title')}</h2>
          <button className="btn btn-block" onClick={exportZip} disabled={!!busy}>
            <Icon name="download" size={18} /> {t('export.zip')}
          </button>
          <button className="btn btn-block" onClick={exportJson} disabled={!!busy}>
            <Icon name="download" size={18} /> {t('export.json')}
          </button>
          <p className="muted small">{t('export.csvHint')}</p>
          <label className="btn btn-block">
            <Icon name="upload" size={18} /> {t('export.import')}
            <input
              type="file"
              accept=".zip,.json,application/zip,application/json"
              hidden
              onChange={(e) => {
                void importFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        </section>

        {storage && (
          <section className="card pad-card stack">
            <h2 className="h3">{t('storage.title')}</h2>
            <p className="muted small">{t('storage.used', { size: formatBytes(storage.used, lang) })}</p>
            {storage.persisted ? (
              <p className="small row">
                <Icon name="check" size={16} /> {t('storage.persisted')}
              </p>
            ) : (
              <button className="btn btn-block" onClick={persist}>
                {t('storage.persist')}
              </button>
            )}
          </section>
        )}

        <p className="muted small center">
          <Link to="/privacy">{t('privacy.link')}</Link> · Stash {__APP_VERSION__}
        </p>
      </div>
      {modeDialog}
    </main>
  );
}
