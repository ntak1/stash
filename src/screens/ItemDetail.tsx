import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { TopBar } from '../components/TopBar';
import { Icon } from '../components/Icon';
import { CoverImg, PhotoImg, hasCover } from '../components/Photo';
import { Stepper } from '../components/Stepper';
import { useToast } from '../components/Toast';
import { useLang } from '../i18n';
import { useCollection, useItem } from '../hooks';
import { deleteItem, duplicateItem, itemTitle, restoreItem, setItemValue } from '../db/repo';
import { formatValue } from '../lib/csv';
import { formatDate } from '../lib/format';
import { NotFound } from './NotFound';

export default function ItemDetail() {
  const { itemId } = useParams();
  const item = useItem(itemId);
  const c = useCollection(item?.collectionId);
  const { t, l, lang } = useLang();
  const nav = useNavigate();
  const fromChart = !!(useLocation().state as { fromChart?: boolean } | null)?.fromChart;
  const toast = useToast();

  if (item === undefined || (item && c === undefined)) return <main className="screen" />;
  if (!item || !c) return <NotFound />;

  const title = itemTitle(item, c);
  const isFloss = c.templateId === 'floss';
  const qtyField = c.fieldDefs.find((f) => f.type === 'quantity');
  const choice = c.fieldDefs.find((f) => f.key === 'readStatus' || f.key === 'status');
  const subtitleField = c.fieldDefs.find((f) => f.key === c.subtitleKey);
  const shownFields = c.fieldDefs.filter(
    (f) => f.key !== c.titleKey && f.key !== c.subtitleKey && f.type !== 'longtext' && f !== qtyField && f.type !== 'color'
  );
  const notes = c.fieldDefs.filter((f) => f.type === 'longtext' && item.values[f.key]);

  const remove = async () => {
    await deleteItem(item.id);
    nav(`/c/${c.id}`, { replace: true });
    toast(t('item.deleted', { name: title }), () => void restoreItem(item.id));
  };

  const dup = async () => {
    const copy = await duplicateItem(item);
    nav(`/i/${copy.id}/edit`);
  };

  return (
    <main className="screen">
      <TopBar
        title={c.name}
        back={fromChart ? undefined : `/c/${c.id}`}
        right={
          <Link to={`/i/${item.id}/edit`} className="text-btn text-btn-primary">
            {t('common.edit')}
          </Link>
        }
      />
      <div className="detail-head">
        {isFloss ? (
          <span className="detail-swatch" style={{ background: String(item.values.hex ?? '#E4E2DC') }} />
        ) : (
          <span className="detail-cover" style={{ background: c.color }}>
            {hasCover(item) ? <CoverImg item={item} alt={title} /> : <Icon name={c.icon} size={32} />}
          </span>
        )}
        <div className="detail-text">
          <h1 className="h1">{title}</h1>
          {subtitleField && item.values[subtitleField.key] && (
            <span className="muted">{formatValue(subtitleField, item.values[subtitleField.key], lang)}</span>
          )}
          {isFloss && item.values.hex && <span className="muted small">{String(item.values.hex)}</span>}
          {choice && item.values[choice.key] && (
            <span className="pill">{formatValue(choice, item.values[choice.key], lang)}</span>
          )}
        </div>
      </div>

      {qtyField && (
        <div className="card field-row pad-card">
          <span className="field-row-label">{l(qtyField.label)}</span>
          <Stepper
            label={l(qtyField.label)}
            value={Number(item.values[qtyField.key] ?? 0)}
            onChange={(n) => void setItemValue(item, c, qtyField.key, n)}
          />
        </div>
      )}

      <div className="action-row pad-x">
        <button className="btn grow" onClick={dup}>
          <Icon name="copy" size={18} /> {t('item.duplicate')}
        </button>
        <button className="btn grow btn-danger" onClick={remove}>
          <Icon name="trash" size={18} /> {t('common.delete')}
        </button>
      </div>

      <dl className="card fields">
        {shownFields
          .filter((f) => f !== choice || !item.values[f.key])
          .map((f) => (
            <div key={f.key} className="kv">
              <dt>{l(f.label)}</dt>
              <dd>
                {f.type === 'date' && item.values[f.key]
                  ? formatDate(String(item.values[f.key]), lang)
                  : f.type === 'rating' && item.values[f.key]
                    ? '★'.repeat(Number(item.values[f.key])) + '☆'.repeat(5 - Number(item.values[f.key]))
                    : f.type === 'url' && item.values[f.key]
                      ? <a href={String(item.values[f.key])} target="_blank" rel="noreferrer">{String(item.values[f.key])}</a>
                      : formatValue(f, item.values[f.key], lang) || '—'}
              </dd>
            </div>
          ))}
      </dl>

      {notes.map((f) => (
        <section key={f.key} className="section">
          <h2 className="eyebrow">{l(f.label)}</h2>
          <p className="notes">{String(item.values[f.key])}</p>
        </section>
      ))}

      {item.photoIds.length > (isFloss ? 0 : 1) && (
        <section className="section">
          <h2 className="eyebrow">{t('item.photos')}</h2>
          <div className="photo-strip">
            {item.photoIds.slice(isFloss ? 0 : 1).map((id) => (
              <div key={id} className="photo-thumb large">
                <PhotoImg id={id} alt="" />
              </div>
            ))}
          </div>
        </section>
      )}
      <p className="muted small pad">
        {t('item.addedOn', { date: formatDate(item.createdAt, lang) })}
      </p>
    </main>
  );
}
