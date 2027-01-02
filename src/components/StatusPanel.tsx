import { useState, type ReactNode } from 'react';
import type { Language } from '../api';
import { pick } from '../i18n';
import { BrandMark, Icon, LangToggle, type IconName } from './ui';

/**
 * The one panel for a page that has nothing else to show: something is missing, locked, over
 * or not there yet. It says what happened and what to do next.
 */
export function StatusPanel({
  lang,
  setLang,
  icon,
  isBad = false,
  isBusy = false,
  error,
  room,
  title,
  children,
  actions
}: {
  lang: Language;
  /** Missing where the page around it already has the name of the game and the languages. */
  setLang?: (lang: Language) => void;
  icon: IconName;
  /** Something was taken from this person, and not merely not found. */
  isBad?: boolean;
  /** The answer is on its way. */
  isBusy?: boolean;
  /** The number people know such a page by. */
  error?: 403 | 404;
  room?: string;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const [artLoaded, setArtLoaded] = useState(false);
  const label = [error, room && `${pick(lang, 'Room', 'ห้อง')} ${room}`].filter(Boolean).join(' · ');
  return (
    <main className="status-screen">
      <section className="status-panel" role={isBusy ? 'status' : 'alert'}>
        {setLang && (
          <header className="status-head">
            {/* Only to look at: without a connection the panel is as good without it. */}
            <img
              className="status-art"
              src="/generated/dusk-village.webp"
              alt=""
              decoding="async"
              data-loaded={artLoaded || undefined}
              onLoad={() => setArtLoaded(true)}
            />
            <BrandMark />
            <LangToggle lang={lang} onChange={setLang} />
          </header>
        )}
        <div className="status-body">
          <p className="status-mark" data-bad={isBad || undefined} data-busy={isBusy || undefined}>
            <span className="status-icon" aria-hidden="true">
              <Icon name={icon} size={22} />
            </span>
            {label && <span className="tabular">{label}</span>}
          </p>
          <h1>{title}</h1>
          {children && <p className="muted">{children}</p>}
        </div>
        {actions && <div className="status-actions">{actions}</div>}
      </section>
    </main>
  );
}

/** The way on. Every one of these pages has one. */
export function StatusAction({ children, onClick, quiet = false }: { children: ReactNode; onClick: () => void; /** Next to something more likely. */ quiet?: boolean }) {
  return (
    <button type="button" className={`btn btn-lg ${quiet ? 'btn-ghost' : 'btn-primary'}`} onClick={onClick}>
      {children}
      {!quiet && <Icon name="arrow-right" size={18} className="arrow" />}
    </button>
  );
}
