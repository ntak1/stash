import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { TopBar } from '../components/TopBar';
import { Icon } from '../components/Icon';
import { CoverCard, ItemRow, SwatchCard, isLow } from '../components/ItemViews';
import { useLang } from '../i18n';
import { useCollection, useItems } from '../hooks';
import { BARCODE_TEMPLATES, getTemplate } from '../templates';
import { unitLabel } from '../lib/format';
import { normalize } from '../lib/text';
import { dmcColors } from '../data/dmc';
import { dmcItems, hasThread } from '../lib/floss';
import { formatValue } from '../lib/csv';
import { NotFound } from './NotFound';
import { ScanCheck } from '../components/ScanCheck';
import type { Item, ViewKind } from '../types';

type Quick = 'all' | 'low' | 'lent';

export default function CollectionView() {
  const { id } = useParams();
  const { t, l, lang } = useLang();
  const c = useCollection(id);
  const items = useItems(id);
  const [q, setQ] = useState('');
  const [quick, setQuick] = useState<Quick>('all');
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [showFilters, setShowFilters] = useState(false);
  const [sortKey, setSortKey] = useState<string>('');
  const [view, setView] = useState<ViewKind | null>(null);
  const [checking, setChecking] = useState(false);

  const choiceFields = useMemo(() => c?.fieldDefs.filter((f) => f.type === 'choice') ?? [], [c]);
  const effectiveSort = sortKey || c?.titleKey || '';

  const shown = useMemo(() => {
    if (!c || !items) return [];
    const query = normalize(q);
    const f = items.filter((i) => {
      if (query && !i.searchText.includes(query)) return false;
      if (quick === 'low' && !isLow(i)) return false;
      if (quick === 'lent' && !String(i.values.lentTo ?? '').trim()) return false;
      for (const [k, v] of Object.entries(filters)) if (i.values[k] !== v) return false;
      return true;
    });
    const field = c.fieldDefs.find((x) => x.key === effectiveSort);
    const val = (i: Item) => (sortKey === '__added' ? -i.createdAt : i.values[effectiveSort]);
    const coll = new Intl.Collator(lang, { numeric: true, sensitivity: 'base' });
    return f.sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      if (va == null || va === '') return 1;
      if (vb == null || vb === '') return -1;
      if (typeof va === 'number' && typeof vb === 'number') return va - vb;
      const sa = field ? formatValue(field, va, lang) : String(va);
      const sb = field ? formatValue(field, vb, lang) : String(vb);
      return coll.compare(sa, sb);
    });
  }, [c, items, q, quick, filters, effectiveSort, sortKey, lang]);

  if (c === undefined || items === undefined) return <main className="screen" />;
  if (c === null) return <NotFound />;

  const tpl = getTemplate(c.templateId);
  const isFloss = c.templateId === 'floss';
  const hasLent = c.fieldDefs.some((f) => f.key === 'lentTo');
  const lowCount = isFloss ? items.filter(isLow).length : 0;
  const skeins = isFloss ? items.reduce((s, i) => s + (Number(i.values.skeins) || 0), 0) : 0;
  const chartHave = isFloss ? [...dmcItems(items).values()].filter(hasThread).length : 0;
  const currentView = view ?? c.view;
  const hasIsbn = c.fieldDefs.some((f) => f.type === 'isbn');
  const productScan =
    !hasIsbn && (c.fieldDefs.some((f) => f.type === 'barcode') || BARCODE_TEMPLATES.includes(c.templateId));

  return (
    <main className="screen with-nav">
      <TopBar
        back="/"
        right={
          <>
            {hasIsbn && (
              <Link to={`/c/${c.id}/new?scan=1`} className="icon-btn" aria-label={t('collection.scan')}>
                <Icon name="scan" />
              </Link>
            )}
            {productScan && (
              <button className="icon-btn" aria-label={t('collection.scan')} onClick={() => setChecking(true)}>
                <Icon name="scan" />
              </button>
            )}
            <Link to={`/c/${c.id}/edit`} className="icon-btn" aria-label={t('collection.options')}>
              <Icon name="more" />
            </Link>
          </>
        }
      />
      <div className="page-head">
        <h1 className="h1">{c.name}</h1>
        <p className="muted">
          {unitLabel(items.length, tpl.unit, lang)}
          {isFloss && (
            <>
              {' · '}
              {t('floss.skeins', { count: skeins })}
              {lowCount > 0 && (
                <>
                  {' · '}
                  <span className="warn">{t('floss.lowCount', { count: lowCount })}</span>
                </>
              )}
            </>
          )}
        </p>
      </div>

      {isFloss && (
        <Link to={`/c/${c.id}/chart`} className="chart-link">
          <Icon name="grid" size={20} />
          <span className="row-text">
            <span className="row-title">{t('chart.title')}</span>
            <span className="muted small">{t('chart.progress', { have: chartHave, total: dmcColors.length })}</span>
          </span>
          <span aria-hidden="true">›</span>
        </Link>
      )}

      <label className="search">
        <Icon name="search" size={18} />
        <input
          type="search"
          placeholder={t('collection.searchIn', { name: c.name })}
          aria-label={t('home.search')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>

      <div className="chips toolbar">
        <button className={`chip ${quick === 'all' ? 'chip-on' : ''}`} onClick={() => setQuick('all')}>
          {t('collection.all')}
        </button>
        {isFloss && (
          <button className={`chip ${quick === 'low' ? 'chip-on' : ''}`} onClick={() => setQuick('low')}>
            <Icon name="cart" size={16} /> {t('floss.shoppingList')}
          </button>
        )}
        {isFloss && (
          <Link to={`/c/${c.id}/pattern`} className="chip">
            <Icon name="thread" size={16} /> {t('pattern.link')}
          </Link>
        )}
        {hasLent && (
          <button className={`chip ${quick === 'lent' ? 'chip-on' : ''}`} onClick={() => setQuick('lent')}>
            {t('collection.lent')}
          </button>
        )}
        {choiceFields.length > 0 && (
          <button
            className={`chip ${Object.keys(filters).length ? 'chip-on' : ''}`}
            aria-expanded={showFilters}
            onClick={() => setShowFilters((s) => !s)}
          >
            {t('collection.filters')}
            {Object.keys(filters).length > 0 && ` (${Object.keys(filters).length})`}
          </button>
        )}
      </div>

      {showFilters && (
        <div className="filter-panel">
          {choiceFields.map((f) => (
            <div key={f.key} className="field">
              <span className="field-label">{l(f.label)}</span>
              <div className="chips">
                {f.options?.map((o) => {
                  const on = filters[f.key] === o.value;
                  return (
                    <button
                      key={o.value}
                      aria-pressed={on}
                      className={`chip ${on ? 'chip-on' : ''}`}
                      onClick={() =>
                        setFilters((cur) => {
                          const next = { ...cur };
                          if (on) delete next[f.key];
                          else next[f.key] = o.value;
                          return next;
                        })
                      }
                    >
                      {l(o.label)}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="sort-row">
        <label className="sort">
          <span className="muted small">{t('collection.sortBy')}</span>
          <select className="select-small" value={sortKey} onChange={(e) => setSortKey(e.target.value)}>
            <option value="">{l(c.fieldDefs.find((f) => f.key === c.titleKey)?.label ?? { 'pt-BR': '', en: '' })}</option>
            <option value="__added">{t('collection.recentlyAdded')}</option>
            {c.fieldDefs
              .filter((f) => f.key !== c.titleKey && f.type !== 'longtext')
              .map((f) => (
                <option key={f.key} value={f.key}>
                  {l(f.label)}
                </option>
              ))}
          </select>
        </label>
        <div className="view-toggle" role="group" aria-label={t('collection.view')}>
          {(['swatch', 'cover', 'list'] as ViewKind[])
            .filter((v) => v === 'list' || v === c.view)
            .map((v) => (
              <button key={v} aria-pressed={currentView === v} onClick={() => setView(v)}>
                {t(`collection.view_${v}`)}
              </button>
            ))}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="empty">
          <p>{t('collection.empty')}</p>
          <Link to={`/c/${c.id}/new`} className="btn btn-primary">
            {t('collection.addFirst')}
          </Link>
        </div>
      ) : shown.length === 0 ? (
        <p className="muted pad">{t('home.noResults')}</p>
      ) : currentView === 'swatch' ? (
        <div className="swatch-grid">
          {shown.map((i) => (
            <SwatchCard key={i.id} item={i} c={c} />
          ))}
        </div>
      ) : currentView === 'cover' ? (
        <div className="cover-grid">
          {shown.map((i) => (
            <CoverCard key={i.id} item={i} c={c} />
          ))}
        </div>
      ) : (
        <div className="list pad-x">
          {shown.map((i) => (
            <ItemRow key={i.id} item={i} c={c} />
          ))}
        </div>
      )}
      {checking && <ScanCheck c={c} onClose={() => setChecking(false)} />}
    </main>
  );
}
