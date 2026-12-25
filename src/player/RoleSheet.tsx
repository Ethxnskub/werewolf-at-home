import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import type { Language, PlayerView } from '../api';
import { pick, teamLabel } from '../i18n';
import { Icon, MoonMark } from '../components/ui';
import { prefersReducedMotion } from '../components/motion';

export const ROLE_CARD_KEYS = new Set([
  'villager',
  'seer',
  'apprentice_seer',
  'aura_seer',
  'bodyguard',
  'witch',
  'hunter',
  'mayor',
  'prince',
  'lycan',
  'cupid',
  'mason',
  'priest',
  'pi',
  'tough_guy',
  'diseased',
  'spellcaster',
  'old_hag',
  'troublemaker',
  'pacifist',
  'idiot',
  'ghost',
  'drunk',
  'doppelganger',
  'werewolf',
  'wolf_cub',
  'lone_wolf',
  'teenage_werewolf',
  'minion',
  'sorcerer',
  'cursed',
  'tanner',
  'hoodlum',
  'cult_leader',
  'vampire',
  'alpha_wolf',
  'huntress',
  'mad_bomber',
  'magician',
  'martyr',
  'mentalist',
  'mystic_seer',
  'old_man',
  'revealer'
]);

export function roleArt(key?: string | null): string | null {
  if (!key || !ROLE_CARD_KEYS.has(key)) return null;
  return `/cards/role-${key}.jpg`;
}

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
  send: (event: string, payload?: unknown) => Promise<boolean>;
  open: boolean;
  initialTab?: RoleSheetTab;
  onClose: () => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const [tab, setTab] = useState<RoleSheetTab>(initialTab);
  const readySent = useRef(false);
  const cardRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const you = view.you;
  const roleName =
    (lang === 'th' ? you.roleNameTh ?? you.roleNameEn : you.roleNameEn ?? you.roleNameTh) ??
    pick(lang, 'Unknown role', 'ไม่ทราบบทบาท');
  const description = lang === 'th' ? you.descriptionTh ?? you.descriptionEn : you.descriptionEn ?? you.descriptionTh;
  const art = roleArt(you.roleKey);
  const rolesInGame = view.gameRoles ?? [];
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
    if (open) {
      setTab(initialTab);
      document.documentElement.lang = lang;
    }
  }, [open, lang, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (flipped || tab === 'guide') onClose();
        else event.preventDefault();
        return;
      }
      if (event.key !== 'Tab') return;
      const root = dialogRef.current;
      if (!root) return;
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.getClientRects().length > 0);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, flipped, tab, onClose]);

  if (!open) return null;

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
    if (next) resetTilt();
    if (next && view.phase === 'DEALING' && !readySent.current) {
      readySent.current = true;
      void send('player.ready');
    }
  };

  return (
    <div className="role-sheet-backdrop">
      <div
        ref={dialogRef}
        className={`role-sheet ${view.phase === 'DEALING' ? 'is-dealing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={
          tab === 'guide'
            ? pick(lang, 'How to play and role glossary', 'วิธีเล่นและรายการบทบาท')
            : pick(lang, 'Your role card', 'การ์ดบทบาทของคุณ')
        }
      >
        <div className="role-sheet-top">
          <span className="eyebrow">
            {tab === 'guide'
              ? pick(lang, 'How to play', 'วิธีเล่น')
              : pick(lang, 'Your role card', 'การ์ดบทบาทของคุณ')}
          </span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose} autoFocus>
            <Icon name="close" size={16} />
            {pick(lang, 'Close', 'ปิด')}
          </button>
        </div>
        <div className="role-tabs" role="tablist" aria-label={pick(lang, 'Role sheet sections', 'ส่วนของการ์ดบทบาท')}>
          <button
            type="button"
            role="tab"
            id="role-tab-card"
            aria-selected={tab === 'card'}
            aria-controls="role-panel-card"
            className={`role-tab ${tab === 'card' ? 'is-active' : ''}`}
            onClick={() => setTab('card')}
          >
            {pick(lang, 'Your role', 'บทบาทของคุณ')}
          </button>
          <button
            type="button"
            role="tab"
            id="role-tab-guide"
            aria-selected={tab === 'guide'}
            aria-controls="role-panel-guide"
            className={`role-tab ${tab === 'guide' ? 'is-active' : ''}`}
            onClick={() => setTab('guide')}
          >
            {pick(lang, 'How to play', 'วิธีเล่น')}
          </button>
        </div>
        {tab === 'card' ? (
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
              <span className="role-reveal" aria-hidden="true">
                <span className="role-reveal-ring" />
                <span className="role-reveal-ring role-reveal-ring-2" />
                {Array.from({ length: 10 }, (_, i) => (
                  <span key={i} className="role-reveal-spark" style={{ '--i': i } as CSSProperties} />
                ))}
              </span>
              <span className="role-flip-inner">
                <span className="role-face role-back">
                  <MoonMark size={30} />
                  <span className="role-back-title">{pick(lang, 'Secret role', 'บทบาทลับ')}</span>
                  <span className="role-back-hint">
                    {pick(
                      lang,
                      'Tap the card to see your role. Keep it to yourself.',
                      'แตะการ์ดเพื่อดูบทบาทของคุณ เก็บเป็นความลับ'
                    )}
                  </span>
                </span>
                <span className="role-face role-front">
                  {art ? (
                    <img
                      className="role-front-art"
                      src={art}
                      alt={pick(lang, `${roleName} role card`, `การ์ดบทบาท ${roleName}`)}
                      width={300}
                      height={406}
                    />
                  ) : (
                    <span className="role-front-fallback" aria-hidden="true">
                      <span className="role-fallback-glyph">{roleName.slice(0, 1)}</span>
                      <span className="role-fallback-name">{roleName}</span>
                      <span className="role-fallback-team">{teamLabel(you.team, lang)}</span>
                    </span>
                  )}
                </span>
              </span>
            </button>
            {flipped ? (
              <div className="role-meta">
                <div className="role-meta-head">
                  <h2>{roleName}</h2>
                  <span className={`pill team-${you.team ?? 'village'}`}>{teamLabel(you.team, lang)}</span>
                </div>
                {description && <p className="role-desc">{description}</p>}
                {view.allies && view.allies.length > 0 && (
                  <p className="small muted">
                    {pick(lang, 'Allies', 'พันธมิตร')}:{' '}
                    {view.allies
                      .map((a) => `${a.name}${a.roleNameEn ? ` (${lang === 'th' ? a.roleNameTh ?? a.roleNameEn : a.roleNameEn})` : ''}`)
                      .join(', ')}
                  </p>
                )}
                <button type="button" className="btn btn-block" onClick={onClose}>
                  <Icon name="eye" size={16} />
                  {pick(lang, 'Hide and close', 'ซ่อนและปิด')}
                </button>
              </div>
            ) : null}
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
                  {rolesInGame.map((def, index) => (
                    <li key={`${def.en}-${index}`} className="role-guide-role">
                      <div className="role-guide-role-head">
                        <strong>{lang === 'th' ? def.th : def.en}</strong>
                        <span className={`pill team-${def.team}`}>{teamLabel(def.team, lang)}</span>
                        <span className="role-guide-count">×{def.count}</span>
                      </div>
                      <p>{lang === 'th' ? def.descriptionTh : def.descriptionEn}</p>
                    </li>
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
      </div>
    </div>
  );
}
