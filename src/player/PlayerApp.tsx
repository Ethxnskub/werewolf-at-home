import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { joinRoom, normalizeCode, spectateRoom, type StoredSession } from '../api';
import { toast } from '../components/Toast';
import { NotFoundPage } from '../components/StatusPage';
import { useLanguage } from '../hooks';
import { pick } from '../i18n';
import { GoneScreen } from '../room/RoomStatus';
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

  const [lost, setLost] = useState<{ code: string; name?: string } | null>(null);
  const comingBack = useRef('');
  /** The key to a seat they were given again. Told once its page is there, as the last one takes its messages along. */
  const [newSeat, setNewSeat] = useState('');
  useEffect(() => {
    if (newSeat) toast.info(pick(lang, 'You were away, so you have a new seat now.', 'คุณหายไปสักพัก จึงได้ที่นั่งใหม่แล้ว'));
    // Only when it happens, and not again in another language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newSeat]);

  /** In the lobby there is room for them again, so they just sit down. A game has gone on without them. */
  const sitDown = async (code: string, name?: string): Promise<boolean> => {
    const seat = name ? await joinRoom(code, name, lang).catch(() => null) : null;
    if (!seat) return false;
    const { playerId, token } = seat;
    storage.savePlayerSession(code, { playerId, token, name });
    setLost(null);
    setNewSeat(token);
    setSession({ code, playerId, token, name });
    return true;
  };
  const comeBack = async (code: string, token: string) => {
    if (comingBack.current === token) return;
    comingBack.current = token;
    const name = storage.getPlayerSession(code)?.name;
    storage.clearPlayerSession(code);
    if (await sitDown(code, name)) return;
    setSession(null);
    setLost({ code, name });
  };
  /** By now there may be a lobby again. If neither works, the join page tells why. */
  const watch = async ({ code, name }: { code: string; name?: string }) => {
    if (await sitDown(code, name)) return;
    const place = name ? await spectateRoom(code, name, lang).catch(() => null) : null;
    setLost(null);
    if (!place) return;
    storage.saveSpectatorSession(code, { playerId: place.spectatorId, token: place.token });
    navigate(`/watch/${code}`);
  };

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
        onLost={() => void comeBack(session.code, session.token)}
      />
    );
  }
  if (lost) {
    return (
      <GoneScreen
        lang={lang}
        setLang={setLang}
        code={lost.code}
        icon="clock"
        title={pick(lang, 'You were away too long', 'คุณหายไปนานเกินไป')}
        action={pick(lang, 'Watch the game', 'รับชมเกม')}
        onLeave={() => void watch(lost)}
      >
        {pick(
          lang,
          'This phone lost the connection, so your seat was given up and the game went on. You can watch, and the moderator can add you to the next game.',
          'มือถือเครื่องนี้หลุดการเชื่อมต่อ ที่นั่งของคุณจึงถูกยกเลิกและเกมดำเนินต่อ คุณรับชมได้ และผู้ดำเนินเกมเพิ่มคุณในเกมถัดไปได้'
        )}
      </GoneScreen>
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
