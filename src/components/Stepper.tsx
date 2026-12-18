import { useLang } from '../i18n';

export function Stepper({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  const { t } = useLang();
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={t('common.decrease', { label })} onClick={() => onChange(Math.max(0, value - 1))}>
        −
      </button>
      <span aria-live="polite">{value}</span>
      <button type="button" aria-label={t('common.increase', { label })} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}
