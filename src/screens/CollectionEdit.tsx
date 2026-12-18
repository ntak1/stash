import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { TopBar } from '../components/TopBar';
import { Icon, collectionIcons } from '../components/Icon';
import { useToast } from '../components/Toast';
import { useLang } from '../i18n';
import { useCollection, useItems } from '../hooks';
import { deleteCollection, setCover, updateCollection } from '../db/repo';
import { findCover } from '../lib/covers';
import { hasCover } from '../components/Photo';
import { toCsv } from '../lib/csv';
import { shareOrDownload, today } from '../lib/share';
import { NotFound } from './NotFound';
import type { FieldDef, FieldType } from '../types';

export const COLORS = ['#2F5D50', '#C72B3B', '#8A4B2E', '#3A4FA0', '#5E8C4A', '#B4532A', '#7A3E8C', '#1C1B1A'];
const FIELD_TYPES: FieldType[] = ['text', 'longtext', 'number', 'quantity', 'date', 'choice', 'multichoice', 'rating', 'color', 'isbn', 'barcode', 'url'];

function slug(s: string): string {
  return (
    s
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'field'
  );
}

export default function CollectionEdit() {
  const { id } = useParams();
  const c = useCollection(id);
  const items = useItems(id);
  const { t, l, lang } = useLang();
  const nav = useNavigate();
  const toast = useToast();
  const [name, setName] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState<FieldType>('text');
  const [newOptions, setNewOptions] = useState('');
  const [coverProgress, setCoverProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    if (c) setName(c.name);
  }, [c?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (c === undefined) return <main className="screen" />;
  if (c === null) return <NotFound />;

  const saveName = () => name.trim() && name !== c.name && updateCollection(c.id, { name: name.trim() });

  const setFields = (fieldDefs: FieldDef[]) => updateCollection(c.id, { fieldDefs });

  const addField = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newLabel.trim();
    if (!label) return;
    let key = slug(label);
    while (c.fieldDefs.some((f) => f.key === key)) key += '_2';
    const options =
      newType === 'choice' || newType === 'multichoice'
        ? newOptions
            .split(',')
            .map((o) => o.trim())
            .filter(Boolean)
            .map((o) => ({ value: slug(o), label: { 'pt-BR': o, en: o } }))
        : undefined;
    await setFields([...c.fieldDefs, { key, label: { 'pt-BR': label, en: label }, type: newType, options }]);
    setNewLabel('');
    setNewOptions('');
  };

  const move = (i: number, d: -1 | 1) => {
    const next = [...c.fieldDefs];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    void setFields(next);
  };

  const removeField = (key: string) => {
    if (key === c.titleKey) {
      toast(t('editCollection.cantRemoveTitle'));
      return;
    }
    if (!confirm(t('editCollection.confirmRemoveField'))) return;
    void setFields(c.fieldDefs.filter((f) => f.key !== key));
  };

  const isBooks = c.fieldDefs.some((f) => f.type === 'isbn');

  const fetchCovers = async () => {
    if (!navigator.onLine) {
      toast(t('isbn.offline'));
      return;
    }
    const todo = (items ?? []).filter(
      (i) => !hasCover(i) && (i.values.isbn || i.values[c.titleKey])
    );
    if (!todo.length) {
      toast(t('covers.nothing'));
      return;
    }
    let found = 0;
    setCoverProgress({ done: 0, total: todo.length });
    for (const [n, item] of todo.entries()) {
      const cover = await findCover({
        isbn: item.values.isbn ? String(item.values.isbn) : undefined,
        title: String(item.values[c.titleKey] ?? ''),
        authors: item.values.authors ? String(item.values.authors) : undefined
      }).catch(() => null);
      if (cover) {
        await setCover(item, cover);
        found++;
      }
      setCoverProgress({ done: n + 1, total: todo.length });
    }
    setCoverProgress(null);
    toast(t('covers.done', { count: found, total: todo.length }));
  };

  const exportCsv = async () => {
    const blob = new Blob([toCsv(c, items ?? [], lang)], { type: 'text/csv;charset=utf-8' });
    await shareOrDownload(blob, `${slug(c.name)}-${today()}.csv`);
  };

  const remove = async () => {
    if (!confirm(t('editCollection.confirmDelete', { name: c.name, count: items?.length ?? 0 }))) return;
    await deleteCollection(c.id);
    nav('/', { replace: true });
  };

  return (
    <main className="screen">
      <TopBar title={t('editCollection.title')} back={`/c/${c.id}`} />
      <div className="form">
        <div className="field">
          <label className="field-label" htmlFor="cname">
            {t('newCollection.name')}
          </label>
          <input id="cname" className="input" value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName} />
        </div>

        <div className="field">
          <span className="field-label">{t('editCollection.color')}</span>
          <div className="chips">
            {COLORS.map((col) => (
              <button
                key={col}
                aria-label={col}
                aria-pressed={c.color === col}
                className={`color-choice ${c.color === col ? 'on' : ''}`}
                style={{ background: col }}
                onClick={() => updateCollection(c.id, { color: col })}
              />
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field-label">{t('editCollection.icon')}</span>
          <div className="chips">
            {collectionIcons.map((ic) => (
              <button
                key={ic}
                aria-label={ic}
                aria-pressed={c.icon === ic}
                className={`icon-choice ${c.icon === ic ? 'on' : ''}`}
                onClick={() => updateCollection(c.id, { icon: ic })}
              >
                <Icon name={ic} />
              </button>
            ))}
          </div>
        </div>

        <h2 className="h3">{t('editCollection.fields')}</h2>
        <ul className="card field-list">
          {c.fieldDefs.map((f, i) => (
            <li key={f.key}>
              <span className="grow">
                {l(f.label)} <span className="muted small">· {t(`fieldType.${f.type}`)}</span>
              </span>
              <button className="icon-btn" aria-label={t('editCollection.moveUp')} onClick={() => move(i, -1)} disabled={i === 0}>
                ↑
              </button>
              <button
                className="icon-btn"
                aria-label={t('editCollection.moveDown')}
                onClick={() => move(i, 1)}
                disabled={i === c.fieldDefs.length - 1}
              >
                ↓
              </button>
              <button className="icon-btn" aria-label={t('editCollection.removeField')} onClick={() => removeField(f.key)}>
                <Icon name="trash" size={18} />
              </button>
            </li>
          ))}
        </ul>
        <form className="card pad-card add-field" onSubmit={addField}>
          <span className="field-label">{t('editCollection.addField')}</span>
          <input
            className="input"
            placeholder={t('editCollection.fieldName')}
            aria-label={t('editCollection.fieldName')}
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
          />
          <select
            className="input"
            aria-label={t('editCollection.fieldType')}
            value={newType}
            onChange={(e) => setNewType(e.target.value as FieldType)}
          >
            {FIELD_TYPES.map((ft) => (
              <option key={ft} value={ft}>
                {t(`fieldType.${ft}`)}
              </option>
            ))}
          </select>
          {(newType === 'choice' || newType === 'multichoice') && (
            <input
              className="input"
              placeholder={t('editCollection.options')}
              aria-label={t('editCollection.options')}
              value={newOptions}
              onChange={(e) => setNewOptions(e.target.value)}
            />
          )}
          <button className="btn btn-primary" type="submit" disabled={!newLabel.trim()}>
            {t('editCollection.add')}
          </button>
        </form>

        <h2 className="h3">{t('editCollection.data')}</h2>
        <div className="stack">
          {isBooks && (
            <button className="btn btn-block" onClick={fetchCovers} disabled={coverProgress !== null}>
              <Icon name="book" size={18} />{' '}
              {coverProgress
                ? t('covers.progress', { done: coverProgress.done, total: coverProgress.total })
                : t('covers.fetch')}
            </button>
          )}
          <button className="btn btn-block" onClick={exportCsv}>
            <Icon name="download" size={18} /> {t('editCollection.exportCsv')}
          </button>
          <Link className="btn btn-block" to={`/c/${c.id}/import`}>
            <Icon name="upload" size={18} /> {t('editCollection.importCsv')}
          </Link>
          <button className="btn btn-block" onClick={() => updateCollection(c.id, { archived: !c.archived })}>
            {c.archived ? t('editCollection.unarchive') : t('editCollection.archive')}
          </button>
          <button className="btn btn-block btn-danger" onClick={remove}>
            <Icon name="trash" size={18} /> {t('editCollection.delete')}
          </button>
        </div>
      </div>
    </main>
  );
}
