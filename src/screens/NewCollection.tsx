import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { TopBar } from '../components/TopBar';
import { Icon } from '../components/Icon';
import { useLang } from '../i18n';
import { templates } from '../templates';
import { createCollection } from '../db/repo';

export default function NewCollection() {
  const { t, l } = useLang();
  const nav = useNavigate();
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [name, setName] = useState('');

  const pick = (id: string) => {
    setTemplateId(id);
    const tpl = templates.find((x) => x.id === id)!;
    setName(id === 'custom' ? '' : l(tpl.name));
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!templateId || !name.trim()) return;
    const c = await createCollection(templateId, name);
    nav(templateId === 'custom' ? `/c/${c.id}/edit` : `/c/${c.id}`, { replace: true });
  };

  return (
    <main className="screen">
      <TopBar title={t('newCollection.title')} back="/" />
      <form className="form" onSubmit={create}>
        <p className="muted">{t('newCollection.pickTemplate')}</p>
        <div className="template-grid" role="radiogroup" aria-label={t('newCollection.template')}>
          {templates.map((tpl) => (
            <button
              type="button"
              role="radio"
              aria-checked={templateId === tpl.id}
              key={tpl.id}
              className={`template-card ${templateId === tpl.id ? 'selected' : ''}`}
              onClick={() => pick(tpl.id)}
            >
              <span className="collection-icon" style={{ background: tpl.color }}>
                <Icon name={tpl.icon} size={18} />
              </span>
              <span className="template-name">{l(tpl.name)}</span>
              <span className="muted small">{t(`templates.${tpl.id}`)}</span>
            </button>
          ))}
        </div>
        {templateId && (
          <>
            <div className="field">
              <label className="field-label" htmlFor="cname">
                {t('newCollection.name')}
              </label>
              <input id="cname" className="input" value={name} required autoFocus onChange={(e) => setName(e.target.value)} />
            </div>
            <button className="btn btn-primary btn-block" type="submit" disabled={!name.trim()}>
              {t('newCollection.create')}
            </button>
          </>
        )}
      </form>
    </main>
  );
}
