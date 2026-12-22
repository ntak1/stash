import { useEffect, useState } from 'react';
import { useLang } from '../i18n';
import { backupDue, backupToDrive } from '../lib/backupFlow';
import { connect, driveErrorKey, hasValidToken, loadGis } from '../lib/drive';
import type { Settings } from '../types';
import { Icon } from './Icon';
import { useToast } from './Toast';

/**
 * One-tap daily backup. Google sign-in lasts about an hour and can only be
 * renewed from a tap, so a new day's backup needs this button.
 */
export function DriveBackupNotice({ settings }: { settings: Settings }) {
  const { t } = useLang();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  // While signed in, the automatic backup takes care of it.
  const show = busy || (backupDue(settings) && !hasValidToken());

  useEffect(() => {
    if (show) loadGis().catch(() => {});
  }, [show]);

  if (!show) return null;

  const backup = async () => {
    setBusy(true);
    try {
      await connect();
      await backupToDrive();
      toast(t('drive.backedUp'));
    } catch (e) {
      console.error(e);
      const known = driveErrorKey(e);
      toast(known ? t(known) : t('settings.error', { message: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="notice">
      <Icon name="cloud" size={20} />
      <span className="grow">{t('home.driveDue')}</span>
      <button className="btn btn-small btn-primary" onClick={backup} disabled={busy}>
        {busy ? t('drive.backingUp') : t('home.driveDueAction')}
      </button>
    </div>
  );
}
