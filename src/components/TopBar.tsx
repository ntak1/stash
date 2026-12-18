import { useNavigate } from 'react-router-dom';
import { Icon } from './Icon';
import { useLang } from '../i18n';

export function TopBar({ title, right, back }: { title?: string; right?: React.ReactNode; back?: string }) {
  const nav = useNavigate();
  const { t } = useLang();
  return (
    <header className="topbar">
      <button
        className="icon-btn"
        aria-label={t('common.back')}
        onClick={() => (back ? nav(back) : window.history.length > 1 ? nav(-1) : nav('/'))}
      >
        <Icon name="back" size={24} />
      </button>
      {title && <span className="topbar-title">{title}</span>}
      <div className="topbar-right">{right}</div>
    </header>
  );
}
