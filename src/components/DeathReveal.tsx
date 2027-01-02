import { useEffect, useRef, useState } from 'react';
import type { DawnPlayerView, DayDeathView, Language, VoteOutView } from '../../shared/views';
import { fullName } from '../../shared/accounts';
import { roleDefinition } from '../../shared/roles';
import { pick, teamLabel } from '../i18n';
import { Modal } from './Modal';
import { PlayerName } from './PlayerName';
import { preloadRole } from '../preload';
import { prefersReducedMotion } from './motion';
import { RoleCardFaces } from './RoleCard';

const SEEN_KEY = 'moonlit.voteOutSeen';
const FLIP_DELAY_MS = 1000;
const ART_WAIT_MS = 2500;

function readSeen(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(SEEN_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** A death that everyone is told about: by vote, or by someone's hand in daylight. */
export type Announcement = VoteOutView | DayDeathView;

/** Shows each announcement once per device, also after a refresh or an undo, in the order they happened. */
export function useAnnouncements(view: { voteOut: VoteOutView | null; dayDeaths: DayDeathView[] } | null): {
  current: Announcement | null;
  dismiss: () => void;
} {
  const [seen, setSeen] = useState(readSeen);
  const all: Announcement[] = [...(view?.dayDeaths ?? []), ...(view?.voteOut ? [view.voteOut] : [])];
  const current = all.sort((a, b) => a.at - b.at).find((entry) => !seen.includes(entry.id)) ?? null;
  const dismiss = () => {
    if (!current) return;
    const next = [...seen, current.id].slice(-20);
    setSeen(next);
    try {
      window.sessionStorage.setItem(SEEN_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
  };
  return { current, dismiss };
}

/** What happened: after the player's name, to the player themself, or on its own. */
export function deathLine(death: Announcement, lang: Language, reads: 'after-name' | 'to-you' | 'alone' = 'after-name'): string {
  const line = (afterName: string, toYou: string, alone: string, th: string, thToYou: string) =>
    reads === 'to-you' ? pick(lang, toYou, thToYou) : pick(lang, reads === 'alone' ? alone : afterName, th);
  if ('die' in death) {
    if (death.savedName) {
      const name = death.savedName;
      return line(
        `died in place of ${name}`,
        `You died in place of ${name}`,
        `Died in place of ${name}`,
        `ยอมตายแทน ${name}`,
        `คุณยอมตายแทน ${name}`
      );
    }
    return line(
      'was voted out by the village',
      'The village voted you out',
      'Voted out by the village',
      'ถูกหมู่บ้านโหวตให้ออก',
      'หมู่บ้านโหวตให้คุณออก'
    );
  }
  if (death.cause === 'hunter') {
    const en = `shot by the Hunter${death.byName ? `, ${death.byName}` : ''}`;
    const th = `ถูกนายพราน${death.byName ? ` ${death.byName} ` : ''}ยิง`;
    return line(`was ${en}`, `You were ${en}`, `S${en.slice(1)}`, th, `คุณ${th}`);
  }
  return line(
    'was killed during the day',
    'You were killed during the day',
    'Killed during the day',
    'ถูกสังหารในตอนกลางวัน',
    'คุณถูกสังหารในตอนกลางวัน'
  );
}

function roleNameOf(player: DawnPlayerView, lang: Language): string | null {
  return (lang === 'th' ? player.roleNameTh : player.roleNameEn) ?? null;
}

/** Everything about one death: who, how, and the role card if the room reveals roles. */
export function DeathCard({
  death,
  lang,
  youId,
  revealed
}: {
  death: Announcement;
  lang: Language;
  youId?: string;
  revealed: boolean;
}) {
  const { player, alsoDied } = death;
  const roleName = roleNameOf(player, lang);
  return (
    <div className="vote-out" aria-live="polite">
      <p className="vote-out-name"><PlayerName {...player} /></p>
      <p>{deathLine(death, lang, player.id === youId ? 'to-you' : 'after-name')}</p>
      <div className={`role-flip vote-out-card ${revealed && roleName ? 'flipped' : ''}`}>
        <RoleCardFaces
          lang={lang}
          roleKey={player.roleKey}
          roleName={roleName ?? pick(lang, 'Unknown role', 'ไม่ทราบบทบาท')}
          hint={
            roleName
              ? pick(lang, 'Turning the card…', 'กำลังเปิดการ์ด…')
              : pick(lang, 'This room keeps roles secret until the game ends.', 'ห้องนี้เก็บบทบาทเป็นความลับจนจบเกม')
          }
        />
      </div>
      {roleName && (
        <div className={`role-meta-head vote-out-role ${revealed ? 'is-open' : ''}`} aria-hidden={!revealed}>
          <h3>{roleName}</h3>
          <span className={`pill team-${roleDefinition(player.roleKey ?? '')?.team ?? 'village'}`}>
            {teamLabel(roleDefinition(player.roleKey ?? '')?.team, lang)}
          </span>
        </div>
      )}
      {'die' in death && (
        <p className="small muted">
          {pick(lang, `${death.die} to banish · ${death.live} to keep`, `${death.die} เสียงให้ออก · ${death.live} เสียงให้อยู่`)}
        </p>
      )}
      {alsoDied.length > 0 && (
        <p className="small">
          {pick(lang, 'Also died', 'เสียชีวิตด้วย')}:{' '}
          {alsoDied
            .map((entry) => {
              const role = revealed ? roleNameOf(entry, lang) : null;
              return role ? `${fullName(entry)} · ${role}` : fullName(entry);
            })
            .join(', ')}
        </p>
      )}
    </div>
  );
}

/** Starts face down and turns the card once its picture is ready. */
function TurningCard({ death, lang, youId }: { death: Announcement; lang: Language; youId?: string }) {
  const [revealed, setRevealed] = useState(false);
  const { roleKey } = death.player;
  useEffect(() => {
    let over = false;
    const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
    // Never keep anyone waiting for a slow download.
    void Promise.all([Promise.race([preloadRole(roleKey), wait(ART_WAIT_MS)]), wait(prefersReducedMotion() ? 0 : FLIP_DELAY_MS)]).then(
      () => !over && setRevealed(true)
    );
    return () => {
      over = true;
    };
  }, [roleKey]);
  return <DeathCard death={death} lang={lang} youId={youId} revealed={revealed} />;
}

export function DeathReveal({
  death,
  lang,
  youId,
  onClose
}: {
  death: Announcement | null;
  lang: Language;
  youId?: string;
  onClose: () => void;
}) {
  const continueRef = useRef<HTMLButtonElement>(null);
  // Keeps the content in place while the dialog fades out.
  const lastRef = useRef(death);
  if (death) lastRef.current = death;
  const shown = death ?? lastRef.current;
  if (!shown) return null;
  return (
    <Modal
      open={Boolean(death)}
      onClose={onClose}
      title={
        'die' in shown
          ? pick(lang, `Day ${shown.round} vote`, `ผลโหวตวันที่ ${shown.round}`)
          : pick(lang, 'A death in the village', 'มีผู้เสียชีวิตในหมู่บ้าน')
      }
      closeLabel={pick(lang, 'Close', 'ปิด')}
      closeOnBackdrop={false}
      initialFocusRef={continueRef}
      className="role-sheet"
      centered
      maxWidth={420}
      maxHeight="calc(100dvh - 32px)"
    >
      {/* A new card for each death, so the next one never shows before it turns. */}
      <TurningCard key={shown.id} death={shown} lang={lang} youId={youId} />
      <div className="vote-out-actions">
        <button ref={continueRef} type="button" className="btn btn-primary btn-lg btn-block" onClick={onClose}>
          {pick(lang, 'Continue', 'ดำเนินต่อ')}
        </button>
      </div>
    </Modal>
  );
}
