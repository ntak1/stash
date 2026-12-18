import { Link } from 'react-router-dom';
import { useLang } from '../i18n';

export function NotFound() {
  const { t } = useLang();
  return (
    <main className="screen">
      <div className="empty">
        <p>{t('common.notFound')}</p>
        <Link to="/" className="btn btn-primary">
          {t('common.goHome')}
        </Link>
      </div>
    </main>
  );
}
