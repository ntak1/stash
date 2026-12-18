import { NavLink, useMatch } from 'react-router-dom';
import { Icon } from './Icon';
import { useLang } from '../i18n';

export function BottomNav() {
  const { t } = useLang();
  const inCollection = useMatch('/c/:id');
  const addHref = inCollection ? `/c/${inCollection.params.id}/new` : '/add';
  return (
    <nav className="bottom-nav" aria-label={t('nav.label')}>
      <NavLink to="/" end className="nav-link">
        <Icon name="grid" size={24} />
        {t('nav.collections')}
      </NavLink>
      <NavLink to={addHref} className="nav-add" aria-label={t('nav.addItem')}>
        <Icon name="plus" size={26} />
      </NavLink>
      <NavLink to="/settings" className="nav-link">
        <Icon name="settings" size={24} />
        {t('nav.settings')}
      </NavLink>
    </nav>
  );
}
