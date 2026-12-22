import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { ItemRow } from '../components/ItemViews';
import { useLang } from '../i18n';
import { useAllItems, useCollections, useSettings } from '../hooks';
import { getTemplate } from '../templates';
import { formatRelative, unitLabel } from '../lib/format';
import { normalize } from '../lib/text';
import { DriveBackupNotice } from '../components/DriveBackupNotice';
import { driveConfigured } from '../lib/drive';
import { InstallHint } from '../components/InstallHint';
import type { Item } from '../types';

const BACKUP_REMINDER_DAYS = 14;

export default function Home() {
  const { t, lang } = useLang();
  const collections = useCollections();
  const items = useAllItems();
  const settings = useSettings();
  const [q, setQ] = useState('');

  const byCollection = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of items ?? []) m.set(i.collectionId, [...(m.get(i.collectionId) ?? []), i]);
    return m;
  }, [items]);
  const colMap = useMemo(() => new Map((collections ?? []).map((c) => [c.id, c])), [collections]);

  const query = normalize(q);
  const results = useMemo(
    () =>
      query
        ? (items ?? []).filter((i) => colMap.has(i.collectionId) && i.searchText.includes(query)).slice(0, 100)
        : [],
    [items, query, colMap]
  );
  const recent = useMemo(
    () =>
      [...(items ?? [])]
        .filter((i) => colMap.has(i.collectionId))
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 5),
    [items, colMap]
  );

  const usesDrive = driveConfigured && settings.driveConnected;
  const needsBackup =
    !usesDrive &&
    (items?.length ?? 0) > 0 &&
    (!settings.lastBackupAt || Date.now() - settings.lastBackupAt > BACKUP_REMINDER_DAYS * 86400_000);

  if (!collections) return <main className="screen" />;

  return (
    <main className="screen with-nav">
      <div className="home-head">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="logo" size={20} />
          </span>
          <h1>Stash</h1>
        </div>
      </div>
      <label className="search">
        <Icon name="search" size={18} />
        <input
          type="search"
          placeholder={t('home.searchPlaceholder')}
          aria-label={t('home.search')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>

      {query ? (
        <section className="section">
          <h2 className="h2">{t('home.results', { count: results.length })}</h2>
          {results.length === 0 && <p className="muted">{t('home.noResults')}</p>}
          <div className="list">
            {results.map((i) => (
              <ItemRow key={i.id} item={i} c={colMap.get(i.collectionId)!} />
            ))}
          </div>
        </section>
      ) : (
        <>
          {needsBackup && (
            <Link to="/settings" className="notice">
              <Icon name="cloud" size={20} />
              <span>
                {settings.lastBackupAt
                  ? t('home.backupReminder', { when: formatRelative(settings.lastBackupAt, lang) })
                  : t('home.backupNever')}
              </span>
            </Link>
          )}
          {usesDrive && <DriveBackupNotice settings={settings} />}
          <InstallHint />
          <div className="section-head">
            <h2 className="h2">{t('home.myCollections')}</h2>
            <span className="muted small">{t('home.collectionCount', { count: collections.length })}</span>
          </div>
          {collections.length === 0 ? (
            <div className="empty">
              <p>{t('home.empty')}</p>
              <Link to="/new-collection" className="btn btn-primary">
                {t('home.createFirst')}
              </Link>
            </div>
          ) : (
            <div className="collection-grid">
              {collections.map((c) => {
                const its = byCollection.get(c.id) ?? [];
                const dots =
                  c.templateId === 'floss'
                    ? its.slice(0, 4).map((i) => String(i.values.hex ?? c.color))
                    : [];
                return (
                  <Link key={c.id} to={`/c/${c.id}`} className="collection-card">
                    <span className="collection-top">
                      <span className="collection-icon" style={{ background: c.color }}>
                        <Icon name={c.icon} size={18} />
                      </span>
                      <span className="dots">
                        {dots.map((d, n) => (
                          <span key={n} className="dot" style={{ background: d }} />
                        ))}
                      </span>
                    </span>
                    <span className="collection-name">{c.name}</span>
                    <span className="muted small">{unitLabel(its.length, getTemplate(c.templateId).unit, lang)}</span>
                  </Link>
                );
              })}
              <Link to="/new-collection" className="collection-card collection-new">
                <Icon name="plus" size={22} />
                <span>{t('home.newCollection')}</span>
              </Link>
            </div>
          )}
          {recent.length > 0 && (
            <section className="section">
              <h2 className="h3">{t('home.recent')}</h2>
              <div className="list">
                {recent.map((i) => (
                  <ItemRow key={i.id} item={i} c={colMap.get(i.collectionId)!} right={formatRelative(i.createdAt, lang)} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
