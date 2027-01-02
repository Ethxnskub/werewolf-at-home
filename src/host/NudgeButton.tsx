import { useEffect, useState } from 'react';
import { fullName } from '../../shared/accounts';
import type { Language } from '../api';
import { PlayerName } from '../components/PlayerName';
import { Icon } from '../components/ui';
import { pick } from '../i18n';
import type { Send } from '../room/useSend';

const PAUSE_MS = 5000;

/** Reminds a player on their phone that everyone is waiting for them. */
export function NudgeButton({
  player,
  lang,
  send,
  named = false
}: {
  player: { id: string; name: string; username?: string | null };
  lang: Language;
  send: Send;
  /** Says the name as well, where it is not next to it. Without it there is only the icon. */
  named?: boolean;
}) {
  const [told, setTold] = useState(false);
  useEffect(() => {
    if (!told) return;
    const timer = window.setTimeout(() => setTold(false), PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [told]);
  const name = fullName(player);
  const label = told ? pick(lang, `${name} was reminded`, `เตือน ${name} แล้ว`) : pick(lang, `Remind ${name}`, `เตือน ${name}`);
  return (
    <button
      type="button"
      className={`btn btn-sm nudge ${named ? '' : 'btn-icon'}`}
      disabled={told}
      aria-label={label}
      title={label}
      onClick={() => {
        setTold(true);
        void send('player.nudge', { playerId: player.id }).then((done) => done || setTold(false));
      }}
    >
      <Icon name={told ? 'check' : 'horn'} size={14} />
      {named && (
        <span>
          {told ? pick(lang, 'Reminded', 'เตือนแล้ว') : pick(lang, 'Remind', 'เตือน')} <PlayerName {...player} />
        </span>
      )}
    </button>
  );
}
