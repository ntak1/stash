import { useEffect } from 'react';
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ToastProvider } from './components/Toast';
import { BottomNav } from './components/BottomNav';
import { applyLanguage, detectLanguage } from './i18n';
import { useSettings } from './hooks';
import { maybeAutoBackup } from './lib/backupFlow';
import Home from './screens/Home';
import NewCollection from './screens/NewCollection';
import CollectionView from './screens/CollectionView';
import DmcChart from './screens/DmcChart';
import CollectionEdit from './screens/CollectionEdit';
import ImportCsv from './screens/ImportCsv';
import ItemDetail from './screens/ItemDetail';
import ItemForm, { AddPicker } from './screens/ItemForm';
import PatternList from './screens/PatternList';
import Settings from './screens/Settings';
import Privacy from './screens/Privacy';
import { NotFound } from './screens/NotFound';

function useAppearance() {
  const settings = useSettings();
  useEffect(() => {
    applyLanguage(settings.language ?? detectLanguage());
  }, [settings.language]);
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);
}

function useAutoBackup() {
  useEffect(() => {
    void navigator.storage?.persist?.().catch(() => {});
    const tick = () => void maybeAutoBackup().catch((e) => console.warn('auto backup failed', e));
    tick();
    const id = window.setInterval(tick, 15 * 60 * 1000);
    window.addEventListener('online', tick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', tick);
    };
  }, []);
}

function Shell() {
  const loc = useLocation();
  const showNav = loc.pathname === '/' || loc.pathname === '/settings' || /^\/c\/[^/]+$/.test(loc.pathname);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  return (
    <>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/new-collection" element={<NewCollection />} />
        <Route path="/add" element={<AddPicker />} />
        <Route path="/c/:id" element={<CollectionView />} />
        <Route path="/c/:id/chart" element={<DmcChart />} />
        <Route path="/c/:id/new" element={<ItemForm />} />
        <Route path="/c/:id/edit" element={<CollectionEdit />} />
        <Route path="/c/:id/import" element={<ImportCsv />} />
        <Route path="/c/:id/pattern" element={<PatternList />} />
        <Route path="/i/:itemId" element={<ItemDetail />} />
        <Route path="/i/:itemId/edit" element={<ItemForm />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      {showNav && <BottomNav />}
    </>
  );
}

export default function App() {
  useAppearance();
  useAutoBackup();
  return (
    <ToastProvider>
      <HashRouter>
        <Shell />
      </HashRouter>
    </ToastProvider>
  );
}
