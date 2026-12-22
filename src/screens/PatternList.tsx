import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { TopBar } from '../components/TopBar';
import { Icon } from '../components/Icon';
import { Stepper } from '../components/Stepper';
import { useToast } from '../components/Toast';
import { useLang } from '../i18n';
import { useCollection, useItems } from '../hooks';
import { compareWithStash, parsePattern, type PatternRow } from '../lib/pattern';
import { shareOrCopyText } from '../lib/share';
import { NotFound } from './NotFound';

interface Draft {
  text: string;
  /** Skeins changed by hand, by color code. */
  needs: Record<string, number>;
}

const storageKey = (id: string | undefined) => `stash.pattern.${id}`;

/** The last pattern stays on the device, so the list is still there in the shop. */
function loadDraft(id: string | undefined): Draft {
  try {
    const d = JSON.parse(localStorage.getItem(storageKey(id)) ?? '') as Partial<Draft>;
    return { text: d.text ?? '', needs: d.needs ?? {} };
  } catch {
    return { text: '', needs: {} };
  }
}

export default function PatternList() {
  const { id } = useParams();
  const { t, l } = useLang();
  const toast = useToast();
  const c = useCollection(id);
  const items = useItems(id);
  const [draft, setDraft] = useState<Draft>(() => loadDraft(id));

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

  if (c === undefined || items === undefined) return <main className="screen" />;
  if (c === null || c.templateId !== 'floss') return <NotFound />;

  const line = (r: PatternRow) => `${r.code}${r.name ? ` ${l(r.name)}` : ''}`;

  const share = async () => {
    const parts = [
      `${t('pattern.shareTitle')}:`,
      ...list.buy.map((r) => `${line(r)}: ${t('floss.skeins', { count: r.buy })}`)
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

  return (
    <main className="screen">
      <TopBar title={t('pattern.title')} back={`/c/${c.id}`} />
      <div className="form">
        <p className="muted">{t('pattern.intro', { name: c.name })}</p>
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
              <button className="text-btn" onClick={() => setDraft({ text: '', needs: {} })}>
                {t('pattern.clear')}
              </button>
            </div>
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
            {list.buy.length === 0 && <p className="pill">{t('pattern.allSet')}</p>}
            {(list.buy.length > 0 || list.low.length > 0) && (
              <button className="btn btn-primary btn-block" onClick={share}>
                <Icon name="cart" size={18} /> {t('pattern.share')}
              </button>
            )}
            <p className="muted small">{t('pattern.needHint')}</p>
            {section(t('pattern.buy'), list.buy)}
            {section(t('pattern.low'), list.low)}
            {section(t('pattern.have'), list.have)}
          </>
        )}
      </div>
    </main>
  );
}
