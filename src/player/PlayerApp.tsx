import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { normalizeCode, type StoredSession } from '../api';
import { NotFoundPage } from '../components/StatusPage';
import { useLanguage } from '../hooks';
import { storage } from '../storage';
import { JoinScreen } from './JoinScreen';
import { PlayerRoom } from './PlayerRoom';

/** The join page, and the room once this device has a seat in one. */
export default function PlayerApp() {
  const params = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [lang, setLang] = useLanguage();
  const initialCode = normalizeCode(params.code?.trim() || new URLSearchParams(location.search).get('code') || '');
  const [missingCode, setMissingCode] = useState('');
  const [session, setSession] = useState<(StoredSession & { code: string }) | null>(() => {
    const saved = storage.getPlayerSession(initialCode);
    return saved && { code: initialCode, ...saved };
  });

  const sessionCode = session?.code;
  useEffect(() => {
    if (!sessionCode) return;
    const target = `/join/${sessionCode}`;
    if (location.pathname !== target) navigate(target, { replace: true });
  }, [sessionCode, location.pathname, navigate]);

  if (session) {
    return (
      <PlayerRoom
        key={session.code + session.token}
        code={session.code}
        token={session.token}
        lang={lang}
        setLang={setLang}
        onLeave={() => {
          storage.clearPlayerSession(session.code);
          setSession(null);
          navigate('/join', { replace: true });
        }}
      />
    );
  }
  if (missingCode) {
    return (
      <NotFoundPage
        code={missingCode}
        lang={lang}
        setLang={setLang}
        onHome={() => {
          setMissingCode('');
          navigate('/join', { replace: true });
        }}
      />
    );
  }
  return <JoinScreen lang={lang} setLang={setLang} initialCode={initialCode} onJoined={setSession} onRoomMissing={setMissingCode} />;
}
