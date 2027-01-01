import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import type { Language, PlayerTargetView, PlayerView } from '../api';
import { pick } from '../i18n';
import { Icon, MoonMark } from '../components/ui';
import { Seat, SeatContent } from '../components/Avatar';
import { RadioCards } from '../components/RadioCards';
import { prefersReducedMotion } from '../components/motion';

type SkillCast = { tone: string; key: number };

function SkillCastLayer({ cast }: { cast: SkillCast }) {
  return (
    <div className="skill-cast-layer" data-skill={cast.tone} aria-hidden="true">
      <span className="skill-ring" />
      <span className="skill-ring skill-ring-2" />
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className="skill-spark" style={{ '--i': i } as CSSProperties} />
      ))}
    </div>
  );
}

function useSkillCast(): { cast: SkillCast | null; castSkill: (tone: string) => void } {
  const [cast, setCast] = useState<SkillCast | null>(null);
  useEffect(() => {
    if (!cast) return;
    const timer = window.setTimeout(() => setCast(null), 1050);
    return () => window.clearTimeout(timer);
  }, [cast]);
  const castSkill = useCallback((tone: string) => {
    if (prefersReducedMotion()) return;
    setCast({ tone, key: Date.now() });
  }, []);
  return { cast, castSkill };
}

export function NightPanel(props: { view: PlayerView; lang: Language; send: (event: string, payload?: unknown) => Promise<boolean> }) {
  const { cast, castSkill } = useSkillCast();
  return (
    <>
      <NightPanelBody {...props} onCast={castSkill} />
      {cast && <SkillCastLayer key={cast.key} cast={cast} />}
    </>
  );
}

function NightPanelBody({
  view,
  lang,
  send,
  onCast
}: {
  view: PlayerView;
  lang: Language;
  send: (event: string, payload?: unknown) => Promise<boolean>;
  onCast: (tone: string) => void;
}) {
  const prompt = view.nightPrompt;
  const seatIcon = (id: string) => {
    const player = view.players.find((entry) => entry.id === id);
    return <SeatContent seatNo={player?.seatNo ?? '?'} avatar={player?.avatar} />;
  };
  const [selected, setSelected] = useState<string[]>([]);
  const [convert, setConvert] = useState(false);
  const [sent, setSent] = useState(false);
  const [ghostText, setGhostText] = useState('');
  const [healOn, setHealOn] = useState(true);
  const [killTarget, setKillTarget] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    setSelected([]);
    setConvert(false);
    setSent(false);
    setGhostText('');
    setHealOn(true);
    setKillTarget(null);
    setSending(false);
    setActionError('');
  }, [prompt?.stepId]);

  const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name ?? id;
  const nameWithYou = ({ id, name }: { id: string; name: string }) =>
    id === view.you.id ? pick(lang, `${name} (you)`, `${name} (คุณ)`) : name;

  if (view.nightResult?.inspected && view.nightResult.inspected.length > 0) {
    const live = view.nightResult.live;
    return (
      <section
        className="pl-night-result"
        key={`result-${view.nightResult.round}-${view.nightResult.inspected.length}`}
        aria-live="polite"
      >
        <span className="eyebrow">
          {live ? pick(lang, 'Your night result', 'ผลกลางคืนของคุณ') : pick(lang, 'Night result', 'ผลกลางคืน')}
          {' · '}
          {pick(lang, 'Round', 'รอบ')} {view.nightResult.round}
        </span>
        {view.nightResult.inspected.map((r, i) => {
          const text = (lang === 'th' ? r.resultTh ?? r.resultEn : r.resultEn ?? r.resultTh) ?? '';
          const tone = r.tone ?? 'neutral';
          return (
            <div key={i} className="night-result-row">
              <span className="night-result-who">{r.targetName ?? nameOf(r.targetId)}</span>
              <span className={`night-verdict ${tone}`}>{text}</span>
            </div>
          );
        })}
        <p className="night-result-note">
          {live
            ? pick(
                lang,
                'Keep this to yourself. Close your eyes and wait for the moderator.',
                'เก็บผลนี้เป็นความลับ หลับตาลงและรอผู้ดำเนินเกม'
              )
            : pick(lang, 'Keep this to yourself.', 'เก็บผลนี้เป็นความลับ')}
        </p>
      </section>
    );
  }

  if (!prompt) {
    const wait = view.nightWait;
    return (
      <section
        className={`pl-card pl-night-wait ${view.you.alive ? 'pl-night-sleep' : ''}`}
        key={`wait-${view.round}-${wait?.labelEn ?? ''}`}
      >
        {view.you.alive && (
          <span className="sleep-moon" aria-hidden="true">
            <MoonMark size={56} />
          </span>
        )}
        {wait ? (
          <>
            <h2 className="pl-title">
              {pick(lang, 'The moderator is with the', 'ผู้ดำเนินเกมกำลังอยู่กับ')}{' '}
              {lang === 'th' ? wait.labelTh : wait.labelEn}
            </h2>
            <p className="pl-wait-line">
              <span className="wait-dot" aria-hidden="true" />
              {view.you.alive
                ? pick(lang, 'Stay quiet. You will be called when it is your turn.', 'เงียบไว้ คุณจะถูกเรียกเมื่อถึงตาคุณ')
                : pick(lang, 'Stay quiet, and keep what you know to yourself.', 'เงียบไว้ และเก็บสิ่งที่คุณรู้เป็นความลับ')}
            </p>
            <p className="pl-script">{lang === 'th' ? wait.scriptTh : wait.scriptEn}</p>
          </>
        ) : (
          <p className="pl-script">
            {pick(lang, 'Keep your eyes closed. Wait for the moderator to call you.', 'หลับตาลง รอผู้ดำเนินเกมเรียกคุณ')}
          </p>
        )}
      </section>
    );
  }

  const pickCount = prompt.pickCount ?? 1;
  const submitted = prompt.submitted || sent;
  const label = lang === 'th' ? prompt.labelTh : prompt.labelEn;
  const script = lang === 'th' ? prompt.scriptTh : prompt.scriptEn;
  const toggle = (id: string) => {
    setSelected((prev) => {
      if (pickCount <= 1) return prev.includes(id) ? [] : [id];
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= pickCount) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };
  const healTarget = prompt.packTargets && prompt.packTargets.length > 0 ? prompt.packTargets[0] : null;
  const canHealNow = Boolean(prompt.canHeal && healTarget);
  const canKillNow = Boolean(prompt.canKill);
  const potionReady = (healOn && canHealNow) || Boolean(killTarget);
  const canSubmit = !submitted && !sending && selected.length === pickCount;
  const selectedNames = selected.map((id) => prompt.legalTargets.find((t) => t.id === id)?.name ?? nameOf(id));
  const submitNight = async (payload: Record<string, unknown>): Promise<boolean> => {
    if (sending || submitted) return false;
    setSending(true);
    setActionError('');
    const ok = await send('night.action', payload);
    if (ok) {
      setSent(true);
      onCast(prompt.kind);
    } else {
      setActionError(pick(lang, 'That choice did not go through. Try again.', 'ส่งตัวเลือกไม่สำเร็จ ลองอีกครั้ง'));
    }
    setSending(false);
    return ok;
  };
  const confirmLabel =
    selected.length === pickCount && pickCount === 1 && selectedNames[0]
      ? pick(lang, `Confirm ${selectedNames[0]}`, `ยืนยัน ${selectedNames[0]}`)
      : selected.length === pickCount && pickCount > 1
        ? pick(lang, `Confirm ${pickCount} players`, `ยืนยัน ${pickCount} ผู้เล่น`)
        : pick(lang, 'Confirm choice', 'ยืนยันตัวเลือก');

  return (
    <section
      className="pl-card pl-night-turn"
      key={`turn-${prompt.stepId}`}
      data-skill={prompt.kind}
      aria-busy={sending}
    >
      <div className="pl-turn-head">
        <span className="eyebrow">{pick(lang, 'Your turn', 'ตาของคุณ')}</span>
        <h2 className="pl-title">{label}</h2>
      </div>
      <p className="pl-script">{script}</p>
      {prompt.packBlocked && (
        <p className="pl-banner warn">{pick(lang, 'The pack cannot kill tonight.', 'ฝูงหมาป่าไม่สามารถสังหารเหยื่อในคืนนี้ได้')}</p>
      )}
      {actionError && (
        <p className="pl-banner warn nw-inline-error" role="alert">
          {actionError}
        </p>
      )}
      {submitted ? (
        <div className="pl-submitted" role="status" aria-live="polite">
          <span className="check-badge" aria-hidden="true">
            <Icon name="check" size={30} />
          </span>
          <strong>{pick(lang, 'Choice sent', 'ส่งตัวเลือกแล้ว')}</strong>
          <p className="small muted">
            {pick(lang, 'Keep your eyes closed. The moderator will call the next role.', 'หลับตาลง ผู้ดำเนินเกมจะเรียกบทบาทถัดไป')}
          </p>
        </div>
      ) : prompt.kind === 'ghost' ? (
        <>
          <div className="pl-pick-head">
            <span className="pl-pick-label">
              {pick(lang, 'Whisper one message for the moderator', 'กระซิบข้อความหนึ่งครั้งถึงผู้ดำเนินเกม')}
            </span>
            <span className="pl-pick-count tabular">{ghostText.length}/120</span>
          </div>
          <textarea
            className="input pl-ghost-text"
            rows={3}
            maxLength={120}
            value={ghostText}
            disabled={sending}
            onChange={(e) => setGhostText(e.target.value)}
            placeholder={pick(lang, 'No names or initials', 'ห้ามใส่ชื่อหรืออักษรย่อ')}
          />
          <div className="pl-actions">
            <button
              type="button"
              className="btn btn-primary btn-lg grow"
              disabled={sending || ghostText.trim().length === 0}
              onClick={async () => {
                const ok = await submitNight({ text: ghostText.trim() });
                if (ok) setGhostText('');
              }}
            >
              <Icon name="check" size={18} />
              {sending ? pick(lang, 'Sending…', 'กำลังส่ง…') : pick(lang, 'Whisper it', 'กระซิบ')}
            </button>
          </div>
        </>
      ) : prompt.kind === 'witch' || prompt.kind === 'magician' ? (
        <>
          <div className="pl-pick-head">
            <span className="pl-pick-label">
              {healTarget
                ? pick(lang, `The pack attacked ${healTarget.name}.`, `ฝูงหมาป่าโจมตี ${healTarget.name}`)
                : pick(lang, 'The pack attacked no one tonight.', 'คืนนี้ฝูงหมาป่าไม่ได้โจมตีใคร')}
            </span>
          </div>
          {canHealNow && healTarget && (
            <RadioCards
              multiple
              label={pick(lang, 'Heal potion', 'ยารักษา')}
              options={[
                {
                  id: 'heal',
                  label: pick(lang, `Heal ${healTarget.name}`, `รักษา ${healTarget.name}`),
                  description: pick(
                    lang,
                    `Save ${healTarget.name} from the pack tonight`,
                    `ช่วย ${healTarget.name} ให้รอดจากฝูงหมาป่าคืนนี้`
                  ),
                  icon: '+'
                }
              ]}
              value={healOn ? ['heal'] : []}
              disabled={sending}
              onChange={() => setHealOn((v) => !v)}
            />
          )}
          {canKillNow && (
            <>
              <div className="pl-pick-head">
                <span className="pl-pick-label">
                  {pick(lang, 'Kill potion (optional)', 'ยาพิษ (ไม่บังคับ)')}
                </span>
              </div>
              <RadioCards
                label={pick(lang, 'Kill potion target', 'เป้าหมายยาพิษ')}
                options={prompt.legalTargets.map((t) => ({ id: t.id, label: nameWithYou(t), icon: seatIcon(t.id) }))}
                value={killTarget ? [killTarget] : []}
                disabled={sending}
                onChange={(id) => setKillTarget((prev) => (prev === id ? null : id))}
              />
            </>
          )}
          {!canHealNow && !canKillNow && (
            <p className="pl-script">
              {pick(lang, 'You have no potions left this game.', 'คุณใช้ยาไปหมดแล้วในเกมนี้')}
            </p>
          )}
          <div className="pl-actions">
            <button
              type="button"
              className="btn"
              disabled={sending}
              onClick={() => void submitNight({ choice: 'skip' })}
            >
              {pick(lang, 'Do nothing', 'ไม่ทำอะไร')}
            </button>
            {(canHealNow || canKillNow) && (
              <button
                type="button"
                className="btn btn-primary btn-lg grow"
                disabled={sending || !potionReady}
                onClick={() => {
                  const payload =
                    healOn && canHealNow && killTarget && healTarget
                      ? { choice: 'both', targetId: killTarget, healTargetId: healTarget.id }
                      : healOn && canHealNow && healTarget
                        ? { choice: 'heal', targetId: healTarget.id }
                        : { choice: 'kill', targetId: killTarget };
                  void submitNight(payload);
                }}
              >
                <Icon name="check" size={18} />
                {sending ? pick(lang, 'Sending…', 'กำลังส่ง…') : pick(lang, 'Use potions', 'ใช้ยา')}
              </button>
            )}
          </div>
        </>
      ) : prompt.identify ? (
        <>
          <div className="pl-pick-head">
            <span className="pl-pick-label">
              {pick(lang, 'Open your eyes and take note. You do not choose a target tonight.', 'ลืมตาและจำให้ดี คืนนี้ยังไม่ต้องเลือกเป้าหมาย')}
            </span>
          </div>
          {view.allies && view.allies.length > 0 ? (
            <div className="pl-targets">
              {view.allies.map((ally) => (
                <div key={ally.id} className="pl-target pl-ally">
                  <Seat player={view.players.find((p) => p.id === ally.id)} />
                  <span className="pl-target-name">{ally.name}</span>
                  <span className="small muted">{pick(lang, ally.roleNameEn ?? 'Ally', ally.roleNameTh ?? ally.roleNameEn ?? 'พวกพ้อง')}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="pl-script">
              {pick(lang, 'No one else is awake with you tonight.', 'คืนนี้ไม่มีใครตื่นพร้อมคุณ')}
            </p>
          )}
          <div className="pl-actions">
            <button
              type="button"
              className="btn btn-primary btn-lg grow"
              disabled={sending}
              onClick={() => void submitNight({ choice: 'identify' })}
            >
              <Icon name="check" size={18} />
              {sending ? pick(lang, 'Sending…', 'กำลังส่ง…') : pick(lang, 'Got it, close my eyes', 'เข้าใจแล้ว หลับตา')}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="pl-pick-head">
            <span className="pl-pick-label">
              {pickCount > 1
                ? pick(lang, `Pick ${pickCount} players`, `เลือก ${pickCount} ผู้เล่น`)
                : pick(lang, 'Pick one player', 'เลือกผู้เล่นหนึ่งคน')}
            </span>
            <span className="pl-pick-count tabular">
              {selected.length}/{pickCount}
            </span>
          </div>
          <RadioCards
            multiple={pickCount > 1}
            label={
              pickCount > 1
                ? pick(lang, `Pick ${pickCount} players`, `เลือก ${pickCount} ผู้เล่น`)
                : pick(lang, 'Pick one player', 'เลือกผู้เล่นหนึ่งคน')
            }
            options={prompt.legalTargets.map((t) => ({ id: t.id, label: nameWithYou(t), icon: seatIcon(t.id) }))}
            value={selected}
            disabled={sending}
            onChange={toggle}
          />
          {prompt.alphaCanConvert && (
            <label className="pl-check-row">
              <input type="checkbox" checked={convert} disabled={sending} onChange={(e) => setConvert(e.target.checked)} />
              <span>{pick(lang, 'Turn the target into a Werewolf instead of killing', 'เปลี่ยนเป้าหมายเป็นมนุษย์หมาป่าแทนการสังหาร')}</span>
            </label>
          )}
          <div className="pl-actions">
            {prompt.optional && (
              <button
                type="button"
                className="btn"
                disabled={sending}
                onClick={() => void submitNight({ targetId: null })}
              >
                {pick(lang, 'Skip', 'ข้าม')}
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-lg grow"
              disabled={!canSubmit}
              onClick={() =>
                void submitNight({
                  targetIds: selected,
                  targetId: selected[0] ?? null,
                  ...(prompt.alphaCanConvert && convert ? { choice: 'convert' } : {})
                })
              }
            >
              <Icon name="check" size={18} />
              {sending ? pick(lang, 'Sending…', 'กำลังส่ง…') : confirmLabel}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export function HunterPanel(props: {
  targets: Array<PlayerTargetView & { avatar?: string | null }>;
  lang: Language;
  send: (event: string, payload?: unknown) => Promise<boolean>;
}) {
  const { cast, castSkill } = useSkillCast();
  return (
    <>
      <HunterPanelBody {...props} onCast={castSkill} />
      {cast && <SkillCastLayer key={cast.key} cast={cast} />}
    </>
  );
}

function HunterPanelBody({
  targets,
  lang,
  send,
  onCast
}: {
  targets: Array<PlayerTargetView & { avatar?: string | null }>;
  lang: Language;
  send: (event: string, payload?: unknown) => Promise<boolean>;
  onCast: (tone: string) => void;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const shoot = async (targetId: string | null) => {
    if (sending) return;
    setSending(true);
    setError('');
    const ok = await send('hunter.shoot', { targetId });
    if (ok) onCast('hunter');
    if (!ok) setError(pick(lang, 'The shot did not go through. Try again.', 'ยิงไม่สำเร็จ ลองอีกครั้ง'));
    setSending(false);
  };
  return (
    <section className="pl-card" aria-busy={sending}>
      <div className="pl-title">{pick(lang, 'Hunter shot', 'การยิงของนายพราน')}</div>
      <p className="small muted">{pick(lang, 'Choose one player to shoot, or skip.', 'เลือกผู้เล่นหนึ่งคนที่จะยิง หรือข้าม')}</p>
      {error && (
        <p className="pl-banner warn nw-inline-error" role="alert">
          {error}
        </p>
      )}
      <div className="pl-targets">
        {targets.map((t) => (
          <button
            key={t.id}
            type="button"
            className="pl-target"
            disabled={sending}
            onClick={() => void shoot(t.id)}
          >
            <Seat player={t} />
            {t.name}
          </button>
        ))}
      </div>
      <button type="button" className="btn btn-block" disabled={sending} onClick={() => void shoot(null)}>
        {sending ? pick(lang, 'Shooting…', 'กำลังยิง…') : pick(lang, 'Skip the shot', 'ข้ามการยิง')}
      </button>
    </section>
  );
}

function outNote(view: PlayerView, lang: Language): string {
  if (view.players.some((player) => player.alive && player.roleKey)) {
    return pick(
      lang,
      'You can now see everyone’s role below. Keep it secret until the game ends.',
      'ตอนนี้คุณเห็นบทบาทของทุกคนด้านล่างแล้ว เก็บเป็นความลับจนกว่าเกมจะจบ'
    );
  }
  if (view.pendingHunterShot?.canShoot) {
    return pick(lang, 'You see everyone’s role after your shot.', 'คุณจะเห็นบทบาทของทุกคนหลังจากยิงแล้ว');
  }
  return pick(
    lang,
    'You still write to the living, so their roles stay hidden from you until the game ends.',
    'คุณยังเขียนจดหมายถึงผู้ที่มีชีวิตอยู่ บทบาทของพวกเขาจึงถูกซ่อนจากคุณจนจบเกม'
  );
}

export function OutPanel({ view, lang }: { view: PlayerView; lang: Language }) {
  const roleName =
    lang === 'th' ? view.you.roleNameTh ?? view.you.roleNameEn ?? '?' : view.you.roleNameEn ?? view.you.roleNameTh ?? '?';
  const alive = view.players.filter((p) => p.alive).sort((a, b) => a.seatNo - b.seatNo);
  const playerName = (id: string) => view.players.find((p) => p.id === id)?.name ?? pick(lang, 'Unknown', 'ไม่ทราบชื่อ');
  const publicRole = (player: PlayerView['players'][number]) =>
    lang === 'th' ? player.roleNameTh ?? player.roleNameEn : player.roleNameEn ?? player.roleNameTh;
  const dawn = view.dawn;
  const dawnLines: Array<{ key: string; label: string; names: string }> = [];
  if (dawn) {
    if (dawn.deaths.length > 0) {
      dawnLines.push({
        key: 'deaths',
        label: pick(lang, 'Died in the night', 'เสียชีวิตในคืนนี้'),
        names: dawn.deaths.map((p) => `${p.name}${publicRole(p as PlayerView['players'][number]) ? ` (${publicRole(p as PlayerView['players'][number])})` : ''}`).join(', ')
      });
    }
    if (dawn.silenced.length > 0) {
      dawnLines.push({
        key: 'silenced',
        label: pick(lang, 'Silenced today', 'ถูกปิดปากวันนี้'),
        names: dawn.silenced.map((p) => p.name).join(', ')
      });
    }
    if (dawn.sentAway.length > 0) {
      dawnLines.push({
        key: 'sentAway',
        label: pick(lang, 'Sent away today', 'ถูกส่งออกวันนี้'),
        names: dawn.sentAway.map((p) => p.name).join(', ')
      });
    }
    if (dawn.doubleElimination) {
      dawnLines.push({
        key: 'double',
        label: pick(lang, 'Troublemaker', 'ตัวป่วน'),
        names: pick(lang, 'An extra player was eliminated.', 'มีผู้เล่นถูกคัดออกเพิ่มอีกหนึ่งคน')
      });
    }
  }
  const lastVote = view.day?.lastVoteResult;
  const showDawn = dawnLines.length > 0 && view.phase !== 'DAWN_REVIEW';

  return (
    <section className="pl-card out-card" aria-label={pick(lang, 'You are out: village updates', 'คุณออกจากเกมแล้ว: ความเคลื่อนไหวหมู่บ้าน')}>
      <p className="eyebrow">{pick(lang, 'Watching the village', 'กำลังดูหมู่บ้าน')}</p>
      <div className="out-card-head">
        <div>
          <h2 className="pl-title">{pick(lang, 'You are out', 'คุณออกจากเกมแล้ว')}</h2>
        </div>
        <span className="pill pill-muted">
          {alive.length} {pick(lang, 'alive', 'คนที่มีชีวิต')}
        </span>
      </div>
      <p className="out-role-line">
        {pick(lang, 'Your role was', 'บทบาทของคุณคือ')} <strong>{roleName}</strong>
      </p>
      <p className="muted small">{outNote(view, lang)}</p>
      {showDawn && (
        <div className="out-section">
          <h3>{pick(lang, 'Last night', 'เมื่อคืน')}</h3>
          <ul className="out-public-list">
            {dawnLines.map((line) => (
              <li key={line.key}>
                <span className="out-list-label">{line.label}</span>
                <span>{line.names}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {lastVote && (
        <div className="out-section">
          <h3>{pick(lang, 'Latest vote', 'ผลโหวตล่าสุด')}</h3>
          <div className="out-vote-row">
            <strong>
              {lastVote.nomineeId
                ? playerName(lastVote.nomineeId)
                : pick(lang, 'No nominee recorded', 'ไม่มีการบันทึกผู้ถูกเสนอชื่อ')}
            </strong>
            <span className={`pill ${lastVote.eliminated ? 'out-vote-eliminated' : 'out-vote-kept'}`}>
              {lastVote.eliminated ? pick(lang, 'Voted out', 'ถูกโหวตออก') : pick(lang, 'Stayed', 'อยู่ต่อ')}
            </span>
          </div>
          <p className="muted small">
            {pick(lang, 'Live', 'อยู่')} {lastVote.live} · {pick(lang, 'Die', 'ออก')} {lastVote.die} ·{' '}
            {pick(lang, 'votes', 'โหวต')} {lastVote.totalVotes}
          </p>
        </div>
      )}
    </section>
  );
}
