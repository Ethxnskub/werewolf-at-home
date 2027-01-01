import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ROOM_CODE_LENGTH } from '../../shared/constants';
import { ApiError, checkRoom, normalizeCode } from '../api';
import { ForbiddenPage, NotFoundPage } from '../components/StatusPage';
import { BrandMark } from '../components/ui';
import { useLanguage } from '../hooks';
import { pick } from '../i18n';
import { storage } from '../storage';
import { SpectatorRoom } from './SpectatorRoom';

/** Whether a room exists, for someone who opened a watch link that is not theirs. */
function useRoomExists(code: string, skip: boolean): 'checking' | 'yes' | 'no' {
  const possible = code.length === ROOM_CODE_LENGTH;
  const [exists, setExists] = useState<'checking' | 'yes' | 'no'>(possible ? 'checking' : 'no');
  useEffect(() => {
    if (skip) return;
    setExists(possible ? 'checking' : 'no');
    if (!possible) return;
    let cancelled = false;
    checkRoom(code)
      .then(() => 'yes' as const)
      // Without an answer there is no reason to say that the room is missing.
      .catch((error: unknown) => (error instanceof ApiError && error.refused ? 'no' : 'yes'))
      .then((answer) => !cancelled && setExists(answer));
    return () => {
      cancelled = true;
    };
  }, [code, possible, skip]);
  return exists;
}

/** The game on another screen, for those with a place to watch from. */
export default function SpectatorApp() {
  const navigate = useNavigate();
  const rawCode = (useParams().code ?? '').trim();
  const code = normalizeCode(rawCode);
  const [lang, setLang] = useLanguage();
  const session = storage.getSpectatorSession(code);
  const exists = useRoomExists(code, Boolean(session));
  const page = { lang, setLang, onHome: () => navigate('/') };

  if (session) return <SpectatorRoom key={session.token} code={code} token={session.token} {...page} />;
  if (exists === 'no') return <NotFoundPage {...page} code={rawCode} />;
  if (exists === 'yes') return <ForbiddenPage {...page} reason="spectator" />;
  return (
    <main className="kicked-screen status-screen">
      <section className="kicked-card status-card" aria-live="polite">
        <BrandMark />
        <p className="eyebrow status-eyebrow">
          {pick(lang, `Checking room ${code}`, `กำลังตรวจสอบห้อง ${code}`)}
        </p>
      </section>
    </main>
  );
}
