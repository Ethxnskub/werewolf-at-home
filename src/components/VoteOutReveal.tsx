import { useEffect, useRef, useState } from 'react';
import type { DawnPlayerView, Language, VoteOutView } from '../../shared/views';
import { roleDefinition } from '../../shared/roles';
import { pick, teamLabel } from '../i18n';
import { Modal } from './Modal';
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

/** Shows each announcement once per device, also after a refresh or an undo. */
export function useVoteOut(voteOut: VoteOutView | null | undefined): {
  current: VoteOutView | null;
  dismiss: () => void;
} {
  const [seen, setSeen] = useState(readSeen);
  const current = voteOut && !seen.includes(voteOut.id) ? voteOut : null;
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

function roleNameOf(player: DawnPlayerView, lang: Language): string | null {
  return (lang === 'th' ? player.roleNameTh : player.roleNameEn) ?? null;
}

/** Everything about one vote-out: who, the count, and the role card if the room reveals roles. */
export function VoteOutCard({
  voteOut,
  lang,
  youId,
  revealed
}: {
  voteOut: VoteOutView;
  lang: Language;
  youId?: string;
  revealed: boolean;
}) {
  const { player, savedName, alsoDied } = voteOut;
  const roleName = roleNameOf(player, lang);
  const isYou = player.id === youId;
  return (
    <div className="vote-out" aria-live="polite">
      <p className="vote-out-name">{player.name}</p>
      <p className="vote-out-line">
        {savedName
          ? pick(lang, `died in place of ${savedName}`, `ยอมตายแทน ${savedName}`)
          : isYou
            ? pick(lang, 'The village voted you out', 'หมู่บ้านโหวตให้คุณออก')
            : pick(lang, 'was voted out by the village', 'ถูกหมู่บ้านโหวตให้ออก')}
      </p>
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
      <p className="small muted">
        {pick(
          lang,
          `${voteOut.die} to banish · ${voteOut.live} to keep`,
          `${voteOut.die} เสียงให้ออก · ${voteOut.live} เสียงให้อยู่`
        )}
      </p>
      {alsoDied.length > 0 && (
        <p className="small vote-out-also">
          {pick(lang, 'Also died', 'เสียชีวิตด้วย')}:{' '}
          {alsoDied
            .map((entry) => {
              const role = revealed ? roleNameOf(entry, lang) : null;
              return role ? `${entry.name} (${role})` : entry.name;
            })
            .join(', ')}
        </p>
      )}
    </div>
  );
}

export function VoteOutReveal({
  voteOut,
  lang,
  youId,
  onClose
}: {
  voteOut: VoteOutView | null;
  lang: Language;
  youId?: string;
  onClose: () => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const continueRef = useRef<HTMLButtonElement>(null);
  const id = voteOut?.id;
  const roleKey = voteOut?.player.roleKey;
  useEffect(() => {
    setRevealed(false);
    if (!id) return;
    let over = false;
    const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
    // Turn the card once its picture is ready, but never keep anyone waiting for a slow download.
    void Promise.all([Promise.race([preloadRole(roleKey), wait(ART_WAIT_MS)]), wait(prefersReducedMotion() ? 0 : FLIP_DELAY_MS)]).then(
      () => !over && setRevealed(true)
    );
    return () => {
      over = true;
    };
  }, [id, roleKey]);

  // Keeps the content in place while the dialog fades out.
  const lastRef = useRef(voteOut);
  if (voteOut) lastRef.current = voteOut;
  const shown = voteOut ?? lastRef.current;
  if (!shown) return null;
  return (
    <Modal
      open={Boolean(voteOut)}
      onClose={onClose}
      title={pick(lang, `Day ${shown.round} vote`, `ผลโหวตวันที่ ${shown.round}`)}
      closeLabel={pick(lang, 'Close', 'ปิด')}
      closeOnBackdrop={false}
      initialFocusRef={continueRef}
      className="role-sheet vote-out-sheet"
      maxWidth={420}
      maxHeight="calc(100dvh - 32px)"
    >
      <VoteOutCard voteOut={shown} lang={lang} youId={youId} revealed={revealed || !voteOut} />
      <div className="vote-out-actions">
        <button ref={continueRef} type="button" className="btn btn-primary btn-lg btn-block" onClick={onClose}>
          {pick(lang, 'Continue', 'ดำเนินต่อ')}
        </button>
      </div>
    </Modal>
  );
}
