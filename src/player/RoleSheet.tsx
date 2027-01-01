import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Language, PlayerRoleEntry, PlayerView } from '../api';
import { useLatest } from '../hooks';
import { pick, teamLabel } from '../i18n';
import { nameWithRole, ownRoleName } from '../players';
import { Icon } from '../components/ui';
import { Modal } from '../components/Modal';
import { roleArt, RoleCardFaces } from '../components/RoleCard';
import { SegmentedTabs, type SegmentedTabItem } from '../components/SegmentedTabs';
import { prefersReducedMotion } from '../components/motion';
import { roleKeyByName } from '../preload';
import type { Send } from '../room/useSend';
import { RoleLineup } from './RoleLineup';

export type RoleSheetTab = 'card' | 'guide';

export function RoleSheet({
  view,
  lang,
  send,
  open,
  initialTab = 'card',
  onClose
}: {
  view: PlayerView;
  lang: Language;
  send: Send;
  open: boolean;
  initialTab?: RoleSheetTab;
  onClose: () => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const [tab, setTab] = useState<RoleSheetTab>(initialTab);
  const [revealed, setRevealed] = useState(false);
  const [lineupSeen, setLineupSeen] = useState(false);
  const [readyAttempt, setReadyAttempt] = useState(0);
  const latestSend = useLatest(send);
  const cardRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const you = view.you;
  const roleName = ownRoleName(you, lang);
  const description = lang === 'th' ? you.descriptionTh : you.descriptionEn;
  const rolesInGame = view.gameRoles;
  // Before their own card, everyone learns what they may be up against. Once the night has begun there is no time for it.
  const showLineup = tab === 'card' && view.phase === 'DEALING' && !lineupSeen && !you.ready && rolesInGame.length > 0;
  const guideSteps = [
    {
      title: pick(lang, 'Talk and nominate', 'พูดคุยและเสนอชื่อ'),
      body: pick(
        lang,
        'During the day, choose someone to put to a vote. Another player must second the nomination.',
        'ในช่วงกลางวัน เลือกผู้เล่นที่จะถูกโหวต และต้องมีผู้เล่นอีกคนสนับสนุนการเสนอชื่อ'
      )
    },
    {
      title: pick(lang, 'Vote live or die', 'โหวตให้อยู่หรือออก'),
      body: pick(
        lang,
        'When the vote opens, pick Live to keep the nominee or Die to send them out of the village.',
        'เมื่อเปิดโหวต เลือกอยู่ เพื่อให้ผู้ถูกเสนอชื่ออยู่ต่อ หรือออก เพื่อให้ออกจากหมู่บ้าน'
      )
    },
    {
      title: pick(lang, 'Follow your night cue', 'ทำตามสัญญาณยามค่ำคืน'),
      body: pick(
        lang,
        'When the moderator calls your role, act on your phone and keep what you learn secret.',
        'เมื่อผู้ดำเนินเกมเรียกบทบาทของคุณ ให้ทำบนโทรศัพท์และเก็บสิ่งที่คุณรู้เป็นความลับ'
      )
    }
  ];

  useEffect(() => {
    if (!open) setFlipped(false);
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  // The host sees who has looked and the night waits for it, so keep sending
  // until the view confirms it was recorded.
  const firstNight = view.phase === 'NIGHT' && view.round === 1;
  const needsReady = revealed && !you.ready && (view.phase === 'DEALING' || firstNight);
  useEffect(() => {
    if (!needsReady) return;
    let cancelled = false;
    let timer: number | undefined;
    void latestSend.current('player.ready').then(() => {
      if (!cancelled) timer = window.setTimeout(() => setReadyAttempt((n) => n + 1), 2000);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [needsReady, readyAttempt, latestSend]);

  const showCard = () => {
    setLineupSeen(true);
    // The button that had the focus is gone with the list.
    window.requestAnimationFrame(() => cardRef.current?.focus());
  };

  const resetTilt = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--tilt-x', '0deg');
    el.style.setProperty('--tilt-y', '0deg');
  };

  const onCardTilt = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (flipped || prefersReducedMotion()) return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const rx = ((event.clientY - rect.top) / rect.height - 0.5) * -10;
    const ry = ((event.clientX - rect.left) / rect.width - 0.5) * 12;
    el.style.setProperty('--tilt-x', `${rx.toFixed(2)}deg`);
    el.style.setProperty('--tilt-y', `${ry.toFixed(2)}deg`);
  };

  const reveal = () => {
    const next = !flipped;
    setFlipped(next);
    if (next) {
      resetTilt();
      setRevealed(true);
    }
  };

  const tabItems: ReadonlyArray<SegmentedTabItem<RoleSheetTab>> = [
    { value: 'card', label: pick(lang, 'Your role', 'บทบาทของคุณ') },
    { value: 'guide', label: pick(lang, 'How to play', 'วิธีเล่น') }
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        showLineup
          ? pick(lang, 'Roles in this game', 'บทบาทในเกมนี้')
          : tab === 'guide'
            ? pick(lang, 'How to play', 'วิธีเล่น')
            : pick(lang, 'Your role card', 'การ์ดบทบาทของคุณ')
      }
      description={
        showLineup &&
        pick(lang, 'Everyone sees this list. Who has which role stays secret.', 'ทุกคนเห็นรายการนี้ แต่ใครได้บทบาทใดเป็นความลับ')
      }
      footer={
        showLineup && (
          <button ref={nextRef} type="button" className="btn btn-primary btn-lg btn-block" onClick={showCard}>
            {pick(lang, 'See my role card', 'ดูการ์ดบทบาทของฉัน')}
            <Icon name="arrow-right" size={18} className="arrow" />
          </button>
        )
      }
      closeLabel={pick(lang, 'Close', 'ปิด')}
      closeOnEscape={flipped || tab === 'guide'}
      closeOnBackdrop={false}
      initialFocusRef={showLineup ? nextRef : cardRef}
      className={`role-sheet ${view.phase === 'DEALING' ? 'is-dealing' : ''} ${showLineup ? 'shows-lineup' : ''}`}
      maxWidth={showLineup ? 600 : 420}
      maxHeight="calc(100dvh - 32px)"
    >
      {showLineup ? (
        <RoleLineup roles={rolesInGame} lang={lang} />
      ) : (
        <SegmentedTabs
          items={tabItems}
          value={tab}
          onChange={setTab}
          label={pick(lang, 'Role sheet sections', 'ส่วนของการ์ดบทบาท')}
          idPrefix="role"
        />
      )}
      {showLineup ? null : tab === 'card' ? (
        <div id="role-panel-card" role="tabpanel" aria-labelledby="role-tab-card" className="role-tab-panel">
          <button
            ref={cardRef}
            type="button"
            className={`role-flip ${flipped ? 'flipped' : ''}`}
            aria-pressed={flipped}
            aria-label={
              flipped
                ? pick(lang, 'Hide your role', 'ซ่อนบทบาทของคุณ')
                : pick(lang, 'Tap to reveal your role', 'แตะเพื่อดูบทบาทของคุณ')
            }
            onClick={reveal}
            onPointerMove={onCardTilt}
            onPointerLeave={resetTilt}
            onPointerCancel={resetTilt}
          >
            <span className="deal-under deal-under-1" aria-hidden="true" />
            <span className="deal-under deal-under-2" aria-hidden="true" />
            <RoleCardFaces
              lang={lang}
              roleKey={you.roleKey}
              roleName={roleName}
              hint={pick(
                lang,
                'Tap the card to see your role. Keep it to yourself.',
                'แตะการ์ดเพื่อดูบทบาทของคุณ เก็บเป็นความลับ'
              )}
            />
          </button>
          {/* The text keeps its room while the card is face down, so the sheet does not jump when it turns */}
          <div className={`role-reading ${flipped ? 'is-open' : ''}`}>
            <p className="role-privacy small muted" aria-hidden={flipped}>
              {pick(lang, 'Make sure nobody else can see your screen.', 'ระวังอย่าให้คนอื่นเห็นหน้าจอของคุณ')}
            </p>
            <div className="role-meta" aria-hidden={!flipped}>
              <div className="role-meta-head">
                <h2>{roleName}</h2>
                <span className={`pill team-${you.team ?? 'village'}`}>{teamLabel(you.team, lang)}</span>
              </div>
              {description && <p className="role-desc">{description}</p>}
              {view.allies.length > 0 && (
                <p className="small muted">
                  {pick(lang, 'Allies', 'พันธมิตร')}:{' '}
                  {view.allies.map((ally) => nameWithRole(ally, lang)).join(', ')}
                </p>
              )}
              <button type="button" className="btn btn-block" onClick={onClose}>
                <Icon name="eye" size={16} />
                {pick(lang, 'Hide and close', 'ซ่อนและปิด')}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div id="role-panel-guide" role="tabpanel" aria-labelledby="role-tab-guide" className="role-tab-panel role-guide">
          <section className="role-guide-block">
            <h2 className="role-guide-title">{pick(lang, 'Three steps to play', 'เล่นในสามขั้นตอน')}</h2>
            <ol className="role-guide-steps">
              {guideSteps.map((step, index) => (
                <li key={step.title}>
                  <span className="role-guide-num" aria-hidden="true">{index + 1}</span>
                  <div>
                    <strong>{step.title}</strong>
                    <p>{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
          <section className="role-guide-block">
            <h2 className="role-guide-title">{pick(lang, 'Roles in this game', 'บทบาทในเกมนี้')}</h2>
            {rolesInGame.length > 0 ? (
              <ul className="role-guide-roles">
                {rolesInGame.map((role) => (
                  <GuideRole key={role.en} role={role} lang={lang} />
                ))}
              </ul>
            ) : (
              <p className="muted">
                {pick(lang, 'The role list will appear once roles are dealt.', 'รายการบทบาทจะแสดงเมื่อแจกบทบาทแล้ว')}
              </p>
            )}
          </section>
          <button type="button" className="btn btn-block" onClick={onClose}>
            {pick(lang, 'Close guide', 'ปิดคู่มือ')}
          </button>
        </div>
      )}
    </Modal>
  );
}

/** One role with its card, which a tap makes big enough to read. After 21st.dev "Expandable Card" by @kuratlielia (id 35717). */
function GuideRole({ role, lang }: { role: PlayerRoleEntry; lang: Language }) {
  const [open, setOpen] = useState(false);
  const key = roleKeyByName(role.en);
  const art = roleArt(key);
  const name = lang === 'th' ? role.th : role.en;
  return (
    <li className="role-guide-role" data-open={open || undefined}>
      <button type="button" aria-expanded={open} disabled={!art} onClick={() => setOpen(!open)}>
        {art ? <img className="role-guide-thumb" src={roleArt(key, 'small')!} alt="" loading="lazy" decoding="async" /> : <span className="role-guide-thumb" />}
        <span className="role-guide-about">
          <span className="role-guide-role-head">
            <strong>{name}</strong>
            <span className={`pill team-${role.team}`}>{teamLabel(role.team, lang)}</span>
            <span className="role-guide-count">×{role.count}</span>
          </span>
          <span className="role-guide-text">{lang === 'th' ? role.descriptionTh : role.descriptionEn}</span>
        </span>
        <Icon name="chevron-down" size={16} />
      </button>
      {open && art && <img className="role-guide-art" src={art} alt={pick(lang, `The card of the ${name}`, `การ์ด${name}`)} decoding="async" />}
    </li>
  );
}
