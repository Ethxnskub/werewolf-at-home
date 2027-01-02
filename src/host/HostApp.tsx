import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError, fetchModeratorSession } from '../api';
import { ModeratorPasswordForm } from '../components/ModeratorAccess';
import { SoundToggle } from '../components/SoundToggle';
import { ForbiddenPage } from '../components/StatusPage';
import { StatusAction, StatusPanel } from '../components/StatusPanel';
import { BrandMark, LangToggle } from '../components/ui';
import { useLanguage } from '../hooks';
import { pick } from '../i18n';
import { storage } from '../storage';
import { HostHome } from './HostHome';
import { HostRoom } from './HostRoom';

/** The moderator's side of the app. Opens only with the moderator password. */
export default function HostApp() {
  const navigate = useNavigate();
  const { code } = useParams();
  const [lang, setLang] = useLanguage();
  const [access, setAccess] = useState<'checking' | 'denied' | 'error' | 'granted'>(() =>
    storage.getModeratorToken() ? 'checking' : 'denied'
  );
  const [checkNonce, setCheckNonce] = useState(0);

  useEffect(() => {
    const token = storage.getModeratorToken();
    if (!token) {
      setAccess('denied');
      return;
    }
    let cancelled = false;
    setAccess('checking');
    fetchModeratorSession(token)
      .then(() => {
        if (!cancelled) setAccess('granted');
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.refused) {
          storage.lockModerator();
          setAccess('denied');
        } else {
          setAccess('error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [checkNonce]);

  const lockConsole = () => {
    storage.lockModerator();
    setAccess('denied');
  };

  if (access !== 'granted' && access !== 'checking') {
    return (
      <ForbiddenPage
        lang={lang}
        setLang={setLang}
        reason="host"
        onHome={() => navigate('/')}
        action={
          <>
            <ModeratorPasswordForm lang={lang} inputId="moderator-password-host" onUnlocked={() => setAccess('granted')} />
            {access === 'error' && (
              <StatusAction quiet onClick={() => setCheckNonce((n) => n + 1)}>
                {pick(lang, 'Try again', 'ลองอีกครั้ง')}
              </StatusAction>
            )}
          </>
        }
      />
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <h1 className="sr-only">{pick(lang, 'Moderator console', 'คอนโซลผู้ดำเนินเกม')}</h1>
        <BrandMark sub={pick(lang, 'Moderator console', 'คอนโซลผู้ดำเนินเกม')} />
        <div className="topbar-actions">
          <SoundToggle lang={lang} />
          <LangToggle lang={lang} onChange={setLang} />
        </div>
      </header>
      {access === 'checking' && !code ? (
        <StatusPanel lang={lang} icon="shield" isBusy title={pick(lang, 'Opening the console', 'กำลังเปิดคอนโซล')}>
          {pick(lang, 'One moment while we check your session with the server.', 'รอสักครู่ กำลังตรวจสอบเซสชันกับเซิร์ฟเวอร์')}
        </StatusPanel>
      ) : code ? (
        <HostRoom code={code} lang={lang} />
      ) : (
        <HostHome lang={lang} onForbidden={lockConsole} />
      )}
    </div>
  );
}
