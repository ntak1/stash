import { Link } from 'react-router-dom';
import { PhotoImg } from './Photo';
import { useLang } from '../i18n';
import { itemTitle } from '../db/repo';
import { formatValue } from '../lib/csv';
import type { Collection, Item } from '../types';

export function isLow(item: Item): boolean {
  return item.values.status === 'low' || item.values.status === 'out';
}

function subtitle(item: Item, c: Collection, lang: 'pt-BR' | 'en') {
  const f = c.fieldDefs.find((x) => x.key === c.subtitleKey);
  return f ? formatValue(f, item.values[f.key], lang) : '';
}

export function SwatchCard({ item, c }: { item: Item; c: Collection }) {
  const { t, lang } = useLang();
  const hex = String(item.values.hex ?? '') || '#E4E2DC';
  const qty = item.values.skeins;
  return (
    <Link to={`/i/${item.id}`} className="swatch-card">
      <span className="swatch" style={{ background: hex }}>
        {isLow(item) && (
          <span className="badge-low">{item.values.status === 'out' ? t('floss.out') : t('floss.low')}</span>
        )}
      </span>
      <span className="swatch-meta">
        <span className="swatch-top">
          <span className="swatch-code">{itemTitle(item, c)}</span>
          {qty != null && qty !== '' && <span className="muted small">{qty}×</span>}
        </span>
        <span className="muted small ellipsis">{subtitle(item, c, lang) || '\u00a0'}</span>
      </span>
    </Link>
  );
}

export function CoverCard({ item, c }: { item: Item; c: Collection }) {
  const { lang } = useLang();
  const title = itemTitle(item, c);
  return (
    <Link to={`/i/${item.id}`} className="cover-card">
      <span className="cover" style={{ background: c.color }}>
        {item.photoIds[0] ? <PhotoImg id={item.photoIds[0]} alt="" /> : <span className="cover-text">{title}</span>}
      </span>
      <span className="cover-title ellipsis">{title}</span>
      <span className="muted small ellipsis">{subtitle(item, c, lang) || '\u00a0'}</span>
    </Link>
  );
}

export function ItemRow({ item, c, right }: { item: Item; c: Collection; right?: React.ReactNode }) {
  const { lang } = useLang();
  const hex = c.templateId === 'floss' ? String(item.values.hex ?? '') : '';
  return (
    <Link to={`/i/${item.id}`} className="item-row">
      <span className="row-thumb" style={{ background: hex || c.color }}>
        {item.photoIds[0] && <PhotoImg id={item.photoIds[0]} alt="" />}
      </span>
      <span className="row-text">
        <span className="row-title ellipsis">{itemTitle(item, c)}</span>
        <span className="muted small ellipsis">{[c.name, subtitle(item, c, lang)].filter(Boolean).join(' · ')}</span>
      </span>
      {right && <span className="muted small">{right}</span>}
    </Link>
  );
}
