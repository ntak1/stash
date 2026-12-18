import { TopBar } from '../components/TopBar';
import { useLang } from '../i18n';

export default function Privacy() {
  const { t } = useLang();
  return (
    <main className="screen">
      <TopBar title={t('privacy.title')} back="/settings" />
      <article className="form prose">
        <p>{t('privacy.p1')}</p>
        <p>{t('privacy.p2')}</p>
        <p>{t('privacy.p3')}</p>
        <p>{t('privacy.p4')}</p>
      </article>
    </main>
  );
}
