import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigationType, useParams } from 'react-router-dom';
import { TopBar } from '../components/TopBar';
import { Icon } from '../components/Icon';
import { useLang } from '../i18n';
import { useCollection, useItems } from '../hooks';
import { dmcColors, dmcKey } from '../data/dmc';
import { dmcItems, hasThread, searchDmc } from '../lib/floss';
import { NotFound } from './NotFound';

type Show = 'all' | 'missing' | 'have';
type Sort = 'number' | 'family';

interface ChartState {
  q: string;
  show: Show;
  sort: Sort;
  scroll: number;
}

const fresh: ChartState = { q: '', show: 'all', sort: 'number', scroll: 0 };
/** Where the user was on each collection's chart, for coming back after adding or opening a color. */
const lastState = new Map<string, ChartState>();

const byNumber = new Intl.Collator('en', { numeric: true });

export default function DmcChart() {
  const { id = '' } = useParams();
  const { t, lang } = useLang();
  const c = useCollection(id);
  const items = useItems(id);
  const cameBack = useNavigationType() === 'POP';
  const [initial] = useState(() => (cameBack && lastState.get(id)) || fresh);
  const [q, setQ] = useState(initial.q);
  const [show, setShow] = useState<Show>(initial.show);
  const [sort, setSort] = useState<Sort>(initial.sort);

  const ready = !!c && !!items;
  const restored = useRef(false);
  useEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    if (initial.scroll) window.scrollTo(0, initial.scroll);
  }, [ready, initial]);

  const remember = () => lastState.set(id, { q, show, sort, scroll: window.scrollY });

  const owned = useMemo(() => dmcItems(items ?? []), [items]);
  const haveCount = useMemo(() => [...owned.values()].filter(hasThread).length, [owned]);
  const shown = useMemo(() => {
    const found = searchDmc(q).filter((color) => {
      if (show === 'all') return true;
      const item = owned.get(dmcKey(color.code));
      return (!!item && hasThread(item)) === (show === 'have');
    });
    // A search keeps its own order, with the exact number first.
    return sort === 'number' && !q.trim() ? [...found].sort((a, b) => byNumber.compare(a.code, b.code)) : found;
  }, [q, show, sort, owned]);

  if (c === undefined || items === undefined) return <main className="screen" />;
  if (c === null || c.templateId !== 'floss') return <NotFound />;

  const counts: Record<Show, number> = {
    all: dmcColors.length,
    missing: dmcColors.length - haveCount,
    have: haveCount
  };

  return (
    <main className="screen">
      <TopBar back={`/c/${c.id}`} />
      <div className="page-head">
        <h1 className="h1">{t('chart.title')}</h1>
        <p className="muted">{t('chart.progress', { have: haveCount, total: dmcColors.length })}</p>
      </div>
      <label className="search">
        <Icon name="search" size={18} />
        <input
          type="search"
          placeholder={t('chart.search')}
          aria-label={t('chart.search')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      <div className="chips toolbar">
        {(['all', 'missing', 'have'] as Show[]).map((s) => (
          <button key={s} aria-pressed={show === s} className={`chip ${show === s ? 'chip-on' : ''}`} onClick={() => setShow(s)}>
            {t(`chart.${s}`)} ({counts[s]})
          </button>
        ))}
      </div>
      <div className="sort-row">
        <label className="sort">
          <span className="muted small">{t('collection.sortBy')}</span>
          <select className="select-small" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="number">{t('chart.byNumber')}</option>
            <option value="family">{t('chart.byFamily')}</option>
          </select>
        </label>
      </div>
      {shown.length === 0 ? (
        <p className="muted pad">{t(show === 'have' && !q.trim() ? 'chart.noneYet' : 'home.noResults')}</p>
      ) : (
        <div className="swatch-grid">
          {shown.map((color) => {
            const item = owned.get(dmcKey(color.code));
            const have = !!item && hasThread(item);
            const name = color.name[lang];
            const status = t(have ? 'chart.haveIt' : item ? 'floss.out' : 'chart.missingIt');
            return (
              <Link
                key={color.code}
                to={item ? `/i/${item.id}` : `/c/${c.id}/new?dmc=${encodeURIComponent(color.code)}`}
                state={{ fromChart: true }}
                onClick={remember}
                className={`swatch-card ${have ? '' : 'swatch-missing'}`}
                aria-label={`${color.code}, ${name}, ${status}`}
              >
                <span className="swatch" style={{ background: color.hex }}>
                  {have && (
                    <span className="badge-have">
                      <Icon name="check" size={14} />
                    </span>
                  )}
                  {item && !have && <span className="badge-low">{t('floss.out')}</span>}
                </span>
                <span className="swatch-meta">
                  <span className="swatch-code">{color.code}</span>
                  <span className="muted small swatch-name">{name}</span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
      <p className="muted small pad chart-note">
        {t('chart.note')}{' '}
        <a href="https://makebead.com/" target="_blank" rel="noreferrer">
          MakeBead
        </a>{' '}
        (
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
          CC BY 4.0
        </a>
        ).
      </p>
    </main>
  );
}
