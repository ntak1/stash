import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { FieldInput } from '../components/FieldInput';
import { Icon } from '../components/Icon';
import { PhotoImg } from '../components/Photo';
import { Scanner } from '../components/Scanner';
import { useToast } from '../components/Toast';
import { useLang } from '../i18n';
import { useCollection, useCollections, useItem } from '../hooks';
import { addPhoto, ensureBarcodeField, findByCode, itemTitle, removePhoto, saveItem, setCover } from '../db/repo';
import { db } from '../db';
import { fillFromDmc } from '../lib/floss';
import { cleanIsbn, isValidIsbn, lookupIsbn } from '../lib/isbn';
import { resizeImage } from '../lib/photo';
import { findCover, pickCover, type Cover } from '../lib/covers';
import { canLookUpBarcode, lookupBarcode } from '../lib/barcode';
import { NotFound } from './NotFound';
import { BARCODE_TEMPLATES } from '../templates';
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
  /** Set when the form was opened from a missing color on the DMC chart. */
  const fromChart = search.get('dmc');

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
      if (c.templateId === 'floss' && fromChart) {
        const { values: filled, hit } = fillFromDmc(init, fromChart, lang);
        setValues(filled);
        if (hit) setDmcHint(t('floss.filledFromChart'));
      } else setValues(init);
      setLoaded(true);
    }
  }, [existing, c, isEdit, loaded, fromChart, lang, t]);

  const set = (key: string, v: FieldValue) => {
    setValues((cur) => {
      if (c?.templateId === 'floss' && key === 'code') {
        const { values: next, hit } = fillFromDmc(cur, String(v ?? ''), lang);
        setDmcHint(hit ? t('floss.filledFromChart') : null);
        return next;
      }
      return { ...cur, [key]: v };
    });
  };

  /** Uses a cover found online, unless the user already added a photo. */
  const applyCover = useCallback(async (cover: Cover | null) => {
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
  }, []);

  /** Tells the user when a scanned code is already in the collection. */
  const warnIfOwned = useCallback(
    async (code: string) => {
      if (!c || isEdit) return false;
      const owned = await findByCode(c, code);
      if (owned) toast(t('barcode.alreadyHave', { title: itemTitle(owned, c) }));
      return !!owned;
    },
    [c, isEdit, t, toast]
  );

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
        // The exact edition first, then any edition with the same title and author.
        await applyCover(await findCover({ isbn }, info));
      } catch {
        toast(t('isbn.error'));
      } finally {
        setLooking(false);
      }
    },
    [t, toast, applyCover]
  );

  const barcodeKey = c?.fieldDefs.find((f) => f.type === 'barcode')?.key;

  const runBarcodeLookup = useCallback(
    async (code: string) => {
      if (!c || !canLookUpBarcode(c.templateId)) return;
      if (!navigator.onLine) return;
      setLooking(true);
      try {
        const info = await lookupBarcode(c.templateId, code);
        if (!info) {
          toast(t('barcode.notFound'));
          return;
        }
        setValues((cur) => {
          const next = { ...cur };
          for (const [k, v] of Object.entries(info.values))
            if (c.fieldDefs.some((f) => f.key === k) && (next[k] == null || next[k] === '')) next[k] = v;
          return next;
        });
        toast(t('barcode.found'));
        setLooking(false);
        await applyCover(await pickCover(info.coverUrls));
      } catch {
        toast(t('barcode.error'));
      } finally {
        setLooking(false);
      }
    },
    [c, t, toast, applyCover]
  );

  /** A product barcode: remember it on the item, then fill in what the online databases know. */
  const applyBarcode = useCallback(
    async (code: string) => {
      if (!c) return;
      // Collections made before barcodes existed get the field on their first scan.
      const key = barcodeKey ?? (await ensureBarcodeField(c)).fieldDefs.find((f) => f.type === 'barcode')!.key;
      setValues((cur) => ({ ...cur, [key]: code }));
      if (await warnIfOwned(code)) return;
      if (c?.templateId === 'floss') toast(t('barcode.flossNew'));
      else await runBarcodeLookup(code);
    },
    [barcodeKey, c, t, toast, warnIfOwned, runBarcodeLookup]
  );

  const hasIsbn = !!c?.fieldDefs.some((f) => f.type === 'isbn');
  const scanKind = hasIsbn ? 'isbn' : barcodeKey || (c && BARCODE_TEMPLATES.includes(c.templateId)) ? 'product' : null;

  const onScan = useCallback(
    (code: string) => {
      setScanning(false);
      if (scanKind === 'isbn') {
        void warnIfOwned(code);
        void runLookup(code);
      } else void applyBarcode(code);
    },
    [scanKind, runLookup, applyBarcode, warnIfOwned]
  );

  // Arriving from a scan on the collection screen with a code nobody has yet.
  const fromScan = search.get('code');
  const handledCode = useRef(false);
  useEffect(() => {
    if (!loaded || !fromScan || handledCode.current || isEdit) return;
    handledCode.current = true;
    if (scanKind === 'isbn') void runLookup(fromScan);
    else if (scanKind === 'product') void applyBarcode(fromScan);
  }, [loaded, fromScan, scanKind, isEdit, runLookup, applyBarcode]);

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
      if (fromChart && !isEdit) {
        toast(t('chart.added', { code: itemTitle(item, c) }));
        if (window.history.length > 1) nav(-1);
        else nav(`/c/${c.id}/chart`, { replace: true });
      } else nav(`/i/${item.id}`, { replace: true });
    } catch (err) {
      console.error('save failed', err);
      toast(t('item.saveError', { message: (err as Error)?.message ?? String(err) }));
      setSaving(false);
    }
  };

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
            {scanKind && (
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
                  f.type === 'isbn' || (f.type === 'barcode' && canLookUpBarcode(c.templateId)) ? (
                    <button
                      type="button"
                      className="btn btn-small"
                      disabled={looking || !values[f.key]}
                      onClick={() =>
                        f.type === 'isbn'
                          ? runLookup(String(values[f.key] ?? ''))
                          : runBarcodeLookup(String(values[f.key] ?? '').trim())
                      }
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
      {scanning && scanKind && <Scanner kind={scanKind} onResult={onScan} onClose={() => setScanning(false)} />}
    </main>
  );
}
