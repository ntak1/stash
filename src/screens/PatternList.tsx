import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { TopBar } from '../components/TopBar';
import { Icon } from '../components/Icon';
import { Stepper } from '../components/Stepper';
import { useToast } from '../components/Toast';
import { useLang } from '../i18n';
import { useCollection, useItems } from '../hooks';
import { isDmcBrand } from '../lib/floss';
import { suggestSwaps } from '../lib/colorMatch';
import { compareWithStash, parsePattern, type PatternRow } from '../lib/pattern';
import { readPhotos } from '../lib/readPhoto';
import { shareOrCopyText } from '../lib/share';
import { NotFound } from './NotFound';

interface Draft {
  text: string;
  /** Skeins changed by hand, by color code. */
  needs: Record<string, number>;
  /** Pattern colors to replace with the suggested color from the collection. */
  swapped: string[];
}

const emptyDraft: Draft = { text: '', needs: {}, swapped: [] };

const storageKey = (id: string | undefined) => `stash.pattern.${id}`;

/** The last pattern stays on the device, so the list is still there in the shop. */
function loadDraft(id: string | undefined): Draft {
  try {
    const d = JSON.parse(localStorage.getItem(storageKey(id)) ?? '') as Partial<Draft>;
    return { text: d.text ?? '', needs: d.needs ?? {}, swapped: d.swapped ?? [] };
  } catch {
    return emptyDraft;
  }
}

export default function PatternList() {
  const { id } = useParams();
  const { t, l } = useLang();
  const toast = useToast();
  const c = useCollection(id);
  const items = useItems(id);
  const [draft, setDraft] = useState<Draft>(() => loadDraft(id));

  const [reading, setReading] = useState(false);
  const [fromPhoto, setFromPhoto] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      if (draft.text) localStorage.setItem(storageKey(id), JSON.stringify(draft));
      else localStorage.removeItem(storageKey(id));
    } catch {
      // Storage is full or blocked: the list still works until the screen is closed.
    }
  }, [id, draft]);

  const parsed = useMemo(() => parsePattern(draft.text), [draft.text]);
  const list = useMemo(() => compareWithStash(parsed.colors, items ?? [], draft.needs), [parsed, items, draft.needs]);

  const all = useMemo(() => [...list.buy, ...list.low, ...list.have], [list]);
  const swaps = useMemo(() => suggestSwaps(all, items ?? []), [all, items]);

  if (c === undefined || items === undefined) return <main className="screen" />;
  if (c === null || c.templateId !== 'floss') return <NotFound />;

  const onPhotos = async (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    input.value = '';
    if (!files.length) return;
    setReading(true);
    try {
      const text = await readPhotos(files);
      if (!parsePattern(text).colors.length) {
        toast(t('pattern.photoNone'));
        return;
      }
      setDraft((d) => ({ ...d, text: [d.text.trimEnd(), text].filter(Boolean).join('\n') }));
      setFromPhoto(true);
    } catch (e) {
      console.warn('photo reading failed', e);
      toast(t(navigator.onLine ? 'pattern.photoError' : 'pattern.photoOffline'));
    } finally {
      setReading(false);
    }
  };

  const line = (r: PatternRow) => `${r.code}${r.name ? ` ${l(r.name)}` : ''}`;

  const isSwapped = (r: PatternRow) => r.have === 0 && swaps.has(r.code) && draft.swapped.includes(r.code);
  const toBuy = list.buy.filter((r) => !isSwapped(r));
  const swappable = list.buy.filter((r) => r.have === 0 && r.hex);
  const setSwapped = (codes: string[]) => setDraft((d) => ({ ...d, swapped: codes }));
  const swapCodes = swappable.filter((r) => swaps.has(r.code)).map((r) => r.code);

  const share = async () => {
    const parts = [
      `${t('pattern.shareTitle')}:`,
      ...toBuy.map((r) => `${line(r)}: ${t('floss.skeins', { count: r.buy })}`)
    ];
    if (list.low.length) parts.push('', `${t('pattern.low')}:`, ...list.low.map(line));
    if ((await shareOrCopyText(parts.join('\n'), t('pattern.shareTitle'))) === 'copied') toast(t('pattern.copied'));
  };

  const section = (title: string, rows: PatternRow[]) =>
    rows.length > 0 && (
      <section className="stack">
        <h2 className="h3">
          {title} ({rows.length})
        </h2>
        <div className="card">
          {rows.map((r) => (
            <div key={r.code} className="pattern-row">
              <span className="pattern-swatch" style={r.hex ? { background: r.hex } : undefined} />
              <span className="row-text">
                <span className="row-title">{line(r)}</span>
                <span className="muted small pattern-counts">
                  {r.buy > 0 && <strong className="warn">{t('pattern.buySkeins', { count: r.buy })}</strong>}
                  <span>{r.have > 0 ? t('pattern.haveSkeins', { count: r.have }) : t('pattern.haveNone')}</span>
                </span>
                {!r.inChart && <span className="warn small">{t('pattern.notInChart')}</span>}
              </span>
              <Stepper
                label={t('pattern.need', { code: r.code })}
                value={r.need}
                onChange={(n) => setDraft((d) => ({ ...d, needs: { ...d.needs, [r.code]: Math.max(1, n) } }))}
              />
            </div>
          ))}
        </div>
      </section>
    );

  const palette = swapCodes.length > 0 && (
    <section className="stack">
      <h2 className="h3">{t('pattern.palette')}</h2>
      <p className="muted small flush">{t('pattern.paletteHint')}</p>
      <div className="palette card" aria-hidden="true">
        {all.map((r) => {
          const mine = r.have > 0 ? r.hex : swaps.get(r.code)?.hex;
          return (
            <span key={r.code} className="palette-pair">
              <span style={{ background: r.hex || undefined }} />
              <span className={mine ? '' : 'palette-gap'} style={{ background: mine || undefined }} />
            </span>
          );
        })}
      </div>
      <div className="field-row muted small">
        <span>{t('pattern.paletteKey')}</span>
        <button
          className="text-btn text-btn-primary"
          onClick={() => setSwapped(swapCodes.every((x) => draft.swapped.includes(x)) ? [] : swapCodes)}
        >
          {t(swapCodes.every((x) => draft.swapped.includes(x)) ? 'pattern.useNone' : 'pattern.useAll')}
        </button>
      </div>
      <div className="card">
        {swappable.map((r) => {
          const s = swaps.get(r.code);
          const on = isSwapped(r);
          return (
            <div key={r.code} className="pattern-row">
              <span className="swap-swatches">
                <span style={{ background: r.hex }} />
                <span className={s ? '' : 'palette-gap'} style={{ background: s?.hex }} />
              </span>
              <span className="row-text">
                <span className="muted small">{line(r)}</span>
                {s ? (
                  <>
                    <span className="row-title">
                      {[isDmcBrand(s.item.values.brand) ? '' : s.item.values.brand, s.item.values.code, s.item.values.colorName]
                        .filter(Boolean)
                        .join(' ')}
                    </span>
                    <span className="muted small">{t(`pattern.closeness_${s.closeness}`)}</span>
                  </>
                ) : (
                  <span className="row-title">{t('pattern.noSwap')}</span>
                )}
              </span>
              {s && (
                <button
                  className={`chip ${on ? 'chip-on' : ''}`}
                  aria-pressed={on}
                  aria-label={t('pattern.useFor', { code: r.code })}
                  onClick={() => setSwapped(on ? draft.swapped.filter((x) => x !== r.code) : [...draft.swapped, r.code])}
                >
                  {on && <Icon name="check" size={16} />} {t('pattern.use')}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );

  return (
    <main className="screen">
      <TopBar title={t('pattern.title')} back={`/c/${c.id}`} />
      <div className="form">
        <p className="muted">{t('pattern.intro', { name: c.name })}</p>
        <div className="action-row">
          <button className="big-btn big-btn-primary" disabled={reading} onClick={() => camera.current?.click()}>
            <Icon name="camera" /> {t('pattern.takePhoto')}
          </button>
          <button className="big-btn" disabled={reading} onClick={() => gallery.current?.click()}>
            <Icon name="upload" /> {t('pattern.pickPhoto')}
          </button>
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void onPhotos(e.target)} />
          <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => void onPhotos(e.target)} />
        </div>
        <p className="muted small" role="status">
          {t(reading ? 'pattern.reading' : 'pattern.photoHint')}
        </p>
        <label className="field">
          <span className="field-label">{t('pattern.label')}</span>
          <textarea
            className="input textarea"
            rows={6}
            placeholder={t('pattern.placeholder')}
            value={draft.text}
            onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))}
          />
        </label>
        {draft.text.trim() !== '' && (
          <>
            <div className="field-row">
              <strong>
                {parsed.colors.length ? t('pattern.summary', { count: parsed.colors.length }) : t('pattern.none')}
              </strong>
              <button className="text-btn" 
                onClick={() => {
                  setDraft(emptyDraft);
                  setFromPhoto(false);
                }}
              >
                {t('pattern.clear')}
              </button>
            </div>
            {fromPhoto && <p className="warn small">{t('pattern.photoCheck')}</p>}
            {parsed.ignored.length > 0 && (
              <details className="pattern-ignored muted small">
                <summary>{t('pattern.ignored', { count: parsed.ignored.length })}</summary>
                <ul>
                  {parsed.ignored.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
        {parsed.colors.length > 0 && (
          <>
            {toBuy.length === 0 && <p className="pill">{t(list.buy.length ? 'pattern.allSwapped' : 'pattern.allSet')}</p>}
            {(toBuy.length > 0 || list.low.length > 0) && (
              <button className="btn btn-primary btn-block" onClick={share}>
                <Icon name="cart" size={18} /> {t('pattern.share')}
              </button>
            )}
            <p className="muted small">{t('pattern.needHint')}</p>
            {section(t('pattern.buy'), toBuy)}
            {palette}
            {section(t('pattern.low'), list.low)}
            {section(t('pattern.have'), list.have)}
          </>
        )}
      </div>
    </main>
  );
}
