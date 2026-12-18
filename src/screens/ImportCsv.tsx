import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { TopBar } from '../components/TopBar';
import { useToast } from '../components/Toast';
import { useLang } from '../i18n';
import { useCollection } from '../hooks';
import { saveItem } from '../db/repo';
import { guessMapping, parseCell, parseCsv } from '../lib/csv';
import { NotFound } from './NotFound';
import type { FieldValue } from '../types';

export default function ImportCsv() {
  const { id } = useParams();
  const c = useCollection(id);
  const { t, l } = useLang();
  const nav = useNavigate();
  const toast = useToast();
  const [rows, setRows] = useState<string[][] | null>(null);
  const [mapping, setMapping] = useState<(string | null)[]>([]);
  const [busy, setBusy] = useState(false);

  if (c === undefined) return <main className="screen" />;
  if (c === null) return <NotFound />;

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const parsed = parseCsv(await f.text());
    if (parsed.length < 2) {
      toast(t('importCsv.empty'));
      return;
    }
    setRows(parsed);
    setMapping(guessMapping(parsed[0], c.fieldDefs));
  };

  const run = async () => {
    if (!rows) return;
    setBusy(true);
    let n = 0;
    for (const row of rows.slice(1)) {
      const values: Record<string, FieldValue> = {};
      mapping.forEach((key, col) => {
        const f = key ? c.fieldDefs.find((x) => x.key === key) : undefined;
        if (f) values[f.key] = parseCell(f, row[col] ?? '');
      });
      if (Object.values(values).every((v) => v == null)) continue;
      await saveItem(c, values);
      n++;
    }
    setBusy(false);
    toast(t('importCsv.done', { count: n }));
    nav(`/c/${c.id}`, { replace: true });
  };

  return (
    <main className="screen">
      <TopBar title={t('importCsv.title')} back={`/c/${c.id}/edit`} />
      <div className="form">
        <p className="muted">{t('importCsv.intro', { name: c.name })}</p>
        <label className="btn btn-block">
          {t('importCsv.pick')}
          <input type="file" accept=".csv,text/csv" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        {rows && (
          <>
            <h2 className="h3">{t('importCsv.mapping', { count: rows.length - 1 })}</h2>
            <div className="card">
              {rows[0].map((h, col) => (
                <label key={col} className="kv">
                  <span>
                    {h || `#${col + 1}`}
                    <span className="muted small ellipsis block">{rows[1]?.[col]}</span>
                  </span>
                  <select
                    className="select-small"
                    value={mapping[col] ?? ''}
                    onChange={(e) => setMapping((m) => m.map((x, i) => (i === col ? e.target.value || null : x)))}
                  >
                    <option value="">{t('importCsv.skip')}</option>
                    {c.fieldDefs.map((f) => (
                      <option key={f.key} value={f.key}>
                        {l(f.label)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <button className="btn btn-primary btn-block" disabled={busy || !mapping.some(Boolean)} onClick={run}>
              {t('importCsv.import', { count: rows.length - 1 })}
            </button>
          </>
        )}
      </div>
    </main>
  );
}
