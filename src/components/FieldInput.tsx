import { useLang } from '../i18n';
import { Icon } from './Icon';
import { Stepper } from './Stepper';
import type { FieldDef, FieldValue } from '../types';

interface Props {
  field: FieldDef;
  value: FieldValue | undefined;
  onChange: (v: FieldValue) => void;
  extra?: React.ReactNode;
}

export function FieldInput({ field, value, onChange, extra }: Props) {
  const { l, t } = useLang();
  const label = l(field.label);
  const id = `f-${field.key}`;
  const str = value == null ? '' : Array.isArray(value) ? value.join(', ') : String(value);

  switch (field.type) {
    case 'quantity':
      return (
        <div className="field-row">
          <span className="field-row-label">{label}</span>
          <Stepper label={label} value={Number(value ?? 0)} onChange={onChange} />
        </div>
      );
    case 'rating': {
      const n = Number(value ?? 0);
      return (
        <div className="field">
          <span className="field-label" id={`${id}-l`}>
            {label}
          </span>
          <div className="rating" role="radiogroup" aria-labelledby={`${id}-l`}>
            {[1, 2, 3, 4, 5].map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={n === s}
                aria-label={t('field.stars', { count: s })}
                className={s <= n ? 'on' : ''}
                onClick={() => onChange(n === s ? null : s)}
              >
                <Icon name="star" size={26} filled={s <= n} />
              </button>
            ))}
          </div>
        </div>
      );
    }
    case 'choice':
      return (
        <div className="field">
          <span className="field-label" id={`${id}-l`}>
            {label}
          </span>
          <div className="chips" role="radiogroup" aria-labelledby={`${id}-l`}>
            {field.options?.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={value === o.value}
                className={`chip ${value === o.value ? 'chip-on' : ''}`}
                onClick={() => onChange(value === o.value ? null : o.value)}
              >
                {l(o.label)}
              </button>
            ))}
          </div>
        </div>
      );
    case 'multichoice': {
      const arr = Array.isArray(value) ? value : [];
      return (
        <div className="field">
          <span className="field-label">{label}</span>
          <div className="chips">
            {field.options?.map((o) => {
              const on = arr.includes(o.value);
              return (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={on}
                  className={`chip ${on ? 'chip-on' : ''}`}
                  onClick={() => onChange(on ? arr.filter((x) => x !== o.value) : [...arr, o.value])}
                >
                  {l(o.label)}
                </button>
              );
            })}
          </div>
        </div>
      );
    }
    case 'color':
      return (
        <div className="field">
          <label className="field-label" htmlFor={id}>
            {label}
          </label>
          <div className="color-input">
            <input
              id={id}
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(str) ? str : '#ffffff'}
              onChange={(e) => onChange(e.target.value.toUpperCase())}
            />
            <input
              className="input"
              aria-label={`${label} (hex)`}
              value={str}
              placeholder="#RRGGBB"
              onChange={(e) => onChange(e.target.value)}
            />
          </div>
        </div>
      );
    case 'longtext':
      return (
        <div className="field">
          <label className="field-label" htmlFor={id}>
            {label}
          </label>
          <textarea id={id} className="input textarea" value={str} onChange={(e) => onChange(e.target.value)} rows={3} />
        </div>
      );
    default: {
      const type =
        field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.type === 'url' ? 'url' : 'text';
      return (
        <div className="field">
          <label className="field-label" htmlFor={id}>
            {label}
            {field.required && <span aria-hidden="true"> *</span>}
          </label>
          <div className="input-with-extra">
            <input
              id={id}
              className="input"
              type={type}
              inputMode={field.type === 'isbn' || field.type === 'barcode' ? 'numeric' : field.type === 'number' ? 'decimal' : undefined}
              required={field.required}
              value={str}
              onChange={(e) =>
                onChange(field.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)
              }
            />
            {extra}
          </div>
        </div>
      );
    }
  }
}
