import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { FieldInput } from '../components/FieldInput';
import { Icon } from '../components/Icon';
import { PhotoImg } from '../components/Photo';
import { Scanner } from '../components/Scanner';
import { useToast } from '../components/Toast';
import { useLang } from '../i18n';
import { useCollection, useCollections, useItem } from '../hooks';
import { addPhoto, removePhoto, saveItem, setCover } from '../db/repo';
import { db } from '../db';
import { lookupDmc } from '../data/dmc';
import { cleanIsbn, isValidIsbn, lookupIsbn } from '../lib/isbn';
import { resizeImage } from '../lib/photo';
import { openLibraryCoverUrls, pickCover } from '../lib/covers';
import { NotFound } from './NotFound';
import type { FieldValue } from '../types';

export function AddPicker() {
  const { t } = useLang();
  const nav = useNavigate();
  const collections = useCollections();
  if (!collections) return <main className="screen" />;
  if (collections.length === 0) return <Navigate to="/new-collection" replace />;
  if (collections.length === 1) return <Navigate to={`/c/${collections[0].id}/new`} replace />;
  return (
    <main className="screen">
      <header className="topbar">
        <button className="text-btn" onClick={() => nav(-1)}>
          {t('common.cancel')}
        </button>
        <span className="topbar-title">{t('item.addTo')}</span>
        <span />
      </header>
      <div className="list pad-x">
        {collections.map((c) => (
          <button key={c.id} className="item-row" onClick={() => nav(`/c/${c.id}/new`, { replace: true })}>
            <span className="row-thumb collection-icon" style={{ background: c.color }}>
              <Icon name={c.icon} size={18} />
            </span>
            <span className="row-title">{c.name}</span>
          </button>
        ))}
      </div>
    </main>
  );
}

export default function ItemForm() {
  const params = useParams();
  const [search] = useSearchParams();
  const existing = useItem(params.itemId);
  const c = useCollection(params.id ?? existing?.collectionId);
  const { t, l, lang } = useLang();
  const nav = useNavigate();
  const toast = useToast();
  const [values, setValues] = useState<Record<string, FieldValue>>({});
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savedItem = useRef<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [scanning, setScanning] = useState(search.get('scan') === '1');
  const [looking, setLooking] = useState(false);
  const [dmcHint, setDmcHint] = useState<string | null>(null);
  const added = useRef<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const isEdit = !!params.itemId;

  useEffect(() => {
    if (loaded) return;
    if (isEdit && existing) {
      setValues(existing.values);
      setPhotoIds(existing.photoIds);
      setCoverUrl(existing.coverUrl ?? null);
      setLoaded(true);
    } else if (!isEdit && c) {
      const init: Record<string, FieldValue> = {};
      if (c.templateId === 'floss') {
        init.brand = 'DMC';
        init.skeins = 1;
        init.status = 'full';
      }
      setValues(init);
      setLoaded(true);
    }
  }, [existing, c, isEdit, loaded]);

  const set = (key: string, v: FieldValue) => {
    setValues((cur) => {
      const next = { ...cur, [key]: v };
      if (c?.templateId === 'floss' && key === 'code') {
        const brand = String(next.brand ?? '').trim().toUpperCase();
        const hit = brand === '' || brand === 'DMC' ? lookupDmc(String(v ?? '')) : undefined;
        if (hit) {
          next.colorName = hit.name[lang];
          next.hex = hit.hex;
          setDmcHint(t('floss.filledFromChart'));
        } else setDmcHint(null);
      }
      return next;
    });
  };

  const runLookup = useCallback(
    async (isbnRaw: string) => {
      const isbn = cleanIsbn(isbnRaw);
      setValues((cur) => ({ ...cur, isbn }));
      if (!isValidIsbn(isbn)) {
        toast(t('isbn.invalid'));
        return;
      }
      if (!navigator.onLine) {
        toast(t('isbn.offline'));
        return;
      }
      setLooking(true);
      try {
        const info = await lookupIsbn(isbn);
        if (!info) {
          toast(t('isbn.notFound'));
          return;
        }
        setValues((cur) => ({
          ...cur,
          title: cur.title || info.title || null,
          authors: cur.authors || info.authors || null,
          publisher: cur.publisher || info.publisher || null,
          year: cur.year || info.year || null
        }));
        toast(t('isbn.found'));
        setLooking(false);
        // The cover can take a few seconds; the book can be saved meanwhile.
        const cover = await pickCover(info.coverUrls ?? [], openLibraryCoverUrls(isbn));
        if (!cover) return;
        if (savedItem.current) {
          const item = await db.items.get(savedItem.current);
          if (item && !item.photoIds.length && !item.coverUrl) await setCover(item, cover);
        } else if ('url' in cover) setCoverUrl((cur) => cur ?? cover.url);
        else {
          const id = await addPhoto('pending', cover.blob, cover.width, cover.height);
          added.current.push(id);
          setPhotoIds((cur) => (cur.length ? cur : [id]));
        }
      } catch {
        toast(t('isbn.error'));
      } finally {
        setLooking(false);
      }
    },
    [t, toast]
  );

  const onScan = useCallback(
    (code: string) => {
      setScanning(false);
      void runLookup(code);
    },
    [runLookup]
  );

  if (c === undefined || (isEdit && existing === undefined)) return <main className="screen" />;
  if (c === null || (isEdit && existing === null)) return <NotFound />;

  const onPhotos = async (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) {
      try {
        const img = await resizeImage(f);
        const id = await addPhoto(existing?.id ?? 'pending', img.blob, img.width, img.height);
        added.current.push(id);
        setPhotoIds((cur) => [...cur, id]);
      } catch {
        toast(t('item.photoError'));
      }
    }
  };

  const cancel = async () => {
    for (const id of added.current) await removePhoto(id);
    nav(-1);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const missing = c.fieldDefs.find(
      (f) => f.required && (values[f.key] == null || String(values[f.key]).trim() === '')
    );
    if (missing) {
      toast(t('item.required', { field: l(missing.label) }));
      const el = document.getElementById(`f-${missing.key}`);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.focus({ preventScroll: true });
      return;
    }
    setSaving(true);
    try {
      const item = await saveItem(c, values, existing ?? undefined, photoIds, coverUrl);
      // Attach new photos to the item and drop the ones the user removed.
      if (photoIds.length) await db.photos.bulkUpdate(photoIds.map((id) => ({ key: id, changes: { itemId: item.id } })));
      for (const old of existing?.photoIds ?? []) if (!photoIds.includes(old)) await removePhoto(old);
      savedItem.current = item.id;
      nav(`/i/${item.id}`, { replace: true });
    } catch (err) {
      console.error('save failed', err);
      toast(t('item.saveError', { message: (err as Error)?.message ?? String(err) }));
      setSaving(false);
    }
  };

  const hasIsbn = c.fieldDefs.some((f) => f.type === 'isbn');

  return (
    <main className="screen">
      <form onSubmit={save} noValidate>
        <header className="topbar">
          <button type="button" className="text-btn" onClick={cancel}>
            {t('common.cancel')}
          </button>
          <span className="topbar-title">{isEdit ? t('item.edit') : t('item.new')}</span>
          <button type="submit" className="text-btn text-btn-primary" disabled={saving}>
            {saving ? t('item.saving') : t('common.save')}
          </button>
        </header>
        <div className="form">
          <p className="muted small">{c.name}</p>
          <div className="action-row">
            {hasIsbn && (
              <button type="button" className="big-btn big-btn-primary" onClick={() => setScanning(true)}>
                <Icon name="scan" />
                {t('item.scan')}
              </button>
            )}
            <button type="button" className="big-btn" onClick={() => fileInput.current?.click()}>
              <Icon name="camera" />
              {t('item.photo')}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              multiple
              onChange={(e) => {
                void onPhotos(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
          {(photoIds.length > 0 || coverUrl) && (
            <div className="photo-strip">
              {coverUrl && photoIds.length === 0 && (
                <div className="photo-thumb">
                  <img src={coverUrl} alt="" referrerPolicy="no-referrer" />
                  <button
                    type="button"
                    className="photo-remove"
                    aria-label={t('item.removePhoto')}
                    onClick={() => setCoverUrl(null)}
                  >
                    <Icon name="x" size={14} />
                  </button>
                </div>
              )}
              {photoIds.map((id) => (
                <div key={id} className="photo-thumb">
                  <PhotoImg id={id} alt="" />
                  <button
                    type="button"
                    className="photo-remove"
                    aria-label={t('item.removePhoto')}
                    onClick={() => setPhotoIds((cur) => cur.filter((x) => x !== id))}
                  >
                    <Icon name="x" size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {c.fieldDefs.map((f) => (
            <div key={f.key}>
              <FieldInput
                field={f}
                value={values[f.key]}
                onChange={(v) => set(f.key, v)}
                extra={
                  f.type === 'isbn' ? (
                    <button
                      type="button"
                      className="btn btn-small"
                      disabled={looking || !values[f.key]}
                      onClick={() => runLookup(String(values[f.key] ?? ''))}
                    >
                      {looking ? t('isbn.looking') : t('isbn.lookup')}
                    </button>
                  ) : undefined
                }
              />
              {f.key === 'colorName' && dmcHint && (
                <div className="swatch-preview">
                  <span className="swatch-dot" style={{ background: String(values.hex ?? '') }} />
                  <span className="muted small">{dmcHint}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </form>
      {scanning && <Scanner onResult={onScan} onClose={() => setScanning(false)} />}
    </main>
  );
}
