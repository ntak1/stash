import { useEffect, useState } from 'react';
import { useLang } from '../i18n';
import { Icon } from './Icon';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

const DISMISS_KEY = 'stash.installHintDismissed';

function isStandalone() {
  return (
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

/** Android gets the browser's install prompt; iOS gets a one-time tip. */
export function InstallHint() {
  const { t } = useLang();
  const [evt, setEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS_KEY) === '1');

  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault();
      setEvt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', on);
    return () => window.removeEventListener('beforeinstallprompt', on);
  }, []);

  if (dismissed || isStandalone() || (!evt && !isIos())) return null;
  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, '1');
    setDismissed(true);
  };
  return (
    <div className="notice">
      <Icon name="download" size={20} />
      <span className="grow">{evt ? t('install.android') : t('install.ios')}</span>
      {evt && (
        <button className="btn btn-small btn-primary" onClick={() => evt.prompt().then(dismiss)}>
          {t('install.install')}
        </button>
      )}
      <button className="icon-btn" aria-label={t('common.close')} onClick={dismiss}>
        <Icon name="x" size={18} />
      </button>
    </div>
  );
}
