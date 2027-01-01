import { useEffect, useState } from 'react';
import type { Language, ModeratorView } from '../api';
import { Seat } from '../components/Avatar';
import { GhostChat } from '../components/GhostChat';
import { phaseWord, pick } from '../i18n';
import { Icon, MoonMark } from '../components/ui';
import { ActionMenu } from '../components/ActionMenu';
import { Kbd, useShortcut } from '../components/Kbd';
import { StepProgress } from '../components/StepProgress';
import { TabBar } from '../components/TabBar';
import { kickNotice } from './helpers';
import { LastSeen } from './LastSeen';
import { roleDefinition } from '../../shared/roles';
import { nightActionText } from './nightText';
import { DayPanel } from './DayPanel';
import { EventLog } from './EventLog';
import { ReconnectRequests } from './ReconnectRequests';
import { RoleSeenPanel, showsRoleSeen } from './RoleSeenPanel';
import { SpectatorsPanel, spectatorsWaiting } from './SpectatorsPanel';
import { DeathSummaries } from './DeathSummaries';
import { TalkRing } from '../voice/speaking';

export function ConsolePanel({
  view,
  lang,
  send,
  deathIds,
  setDeathIds
}: {
  view: ModeratorView;
  lang: Language;
  send: (event: string, payload?: unknown) => Promise<void>;
  deathIds: string[];
  setDeathIds: (ids: string[]) => void;
}) {
  const nameOf = (id: string | undefined | null) => view.players.find((p) => p.id === id)?.name ?? id ?? '?';
  const players = [...view.players].sort((a, b) => a.seatNo - b.seatNo);
  const night = view.night;
  const day = view.day;
  // Waiting for a decision goes to the top; otherwise it stays below the players.
  const askSpectators = spectatorsWaiting(view.spectators);
  const inNight = view.phase === 'NIGHT' || view.phase === 'DAWN_REVIEW';
  const resolved = night?.resolved;
  const currentStep = night?.steps.find((step) => step.id === night.currentStepId) ?? null;
  const currentSubmitted = new Set((currentStep?.actions ?? []).map((a) => a.actorId));
  const savedDeaths = resolved?.deaths ?? [];
  const deathsChanged = deathIds.length !== savedDeaths.length || deathIds.some((id) => !savedDeaths.includes(id));
  const statusLabel = (status: string) =>
    status === 'done'
      ? pick(lang, 'Done', 'เสร็จแล้ว')
      : status === 'skipped'
        ? pick(lang, 'Skipped', 'ข้ามแล้ว')
        : pick(lang, 'Waiting', 'รออยู่');

  const teen = players.find((p) => p.alive && p.role === 'teenage_werewolf');
  const [tab, setTab] = useState<'game' | 'players' | 'log'>('game');
  useEffect(() => setTab('game'), [view.phase, view.round]);
  const requests =
    view.reconnectRequests.length + view.spectators.filter((s) => s.connected && s.access === 'pending').length;
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [confirmBegin, setConfirmBegin] = useState(false);
  const [confirmTeen, setConfirmTeen] = useState<'said' | 'not_said' | null>(null);
  const pendingActorIds = currentStep ? currentStep.actorIds.filter((id) => !currentSubmitted.has(id)) : [];
  const pendingNames = currentStep
    ? currentStep.actorNames.filter((_, i) => !currentSubmitted.has(currentStep.actorIds[i]))
    : [];

  useEffect(() => {
    setConfirmSkip(false);
  }, [currentStep?.id]);

  useEffect(() => {
    setConfirmTeen(null);
  }, [view.phase]);

  const advanceNight = () => {
    if (!currentStep) return;
    if (pendingActorIds.length > 0 && !confirmSkip) {
      setConfirmSkip(true);
      window.setTimeout(() => setConfirmSkip(false), 3500);
      return;
    }
    setConfirmSkip(false);
    void send('night.next', { stepId: currentStep.id });
  };

  const openDawn = () => void send('night.next', { stepId: null });
  useShortcut('N', currentStep ? advanceNight : openDawn, view.phase === 'NIGHT');

  const beginNight = () => {
    if (!confirmBegin) {
      setConfirmBegin(true);
      window.setTimeout(() => setConfirmBegin(false), 3500);
      return;
    }
    setConfirmBegin(false);
    void send('game.beginNight');
  };

  const toggleDeath = (id: string) => {
    setDeathIds(deathIds.includes(id) ? deathIds.filter((x) => x !== id) : [...deathIds, id]);
  };

  const dawn = view.dawn;

  return (
    <>
      <div className="host-grid" data-tab={tab}>
        <div className="col">
          {view.phase === 'DEALING' && (
            <RoleSeenPanel players={players} lang={lang}>
              <div className="role-seen-actions">
                <p className="small muted">
                  {pick(
                    lang,
                    'The night starts by itself once everyone has seen their card. You can also start it now.',
                    'กลางคืนจะเริ่มเองเมื่อทุกคนดูการ์ดแล้ว หรือคุณจะเริ่มตอนนี้เลยก็ได้'
                  )}
                </p>
                <button type="button" className="btn btn-primary" onClick={beginNight}>
                  {confirmBegin
                    ? pick(lang, 'Start without them?', 'เริ่มโดยไม่รอ?')
                    : pick(lang, 'Start the night now', 'เริ่มกลางคืนเลย')}
                  <Icon name="arrow-right" size={16} className="arrow" />
                </button>
              </div>
            </RoleSeenPanel>
          )}

          {inNight && resolved && (
            <section className="panel">
              <div className="panel-head">
                <h2>{pick(lang, 'Night review', 'ตรวจสอบกลางคืน')}</h2>
                <span className="pill pill-accent">{pick(lang, 'Ready', 'พร้อม')}</span>
              </div>
              <div className="dawn-ready" role="status" aria-live="polite">
                <span className="dawn-icon" aria-hidden="true">
                  <Icon name="sun" size={18} />
                </span>
                <div className="grow">
                  <strong>{pick(lang, 'Night complete. Dawn review', 'จบกลางคืนแล้ว ตรวจสอบรุ่งอรุณ')}</strong>
                  <p className="small muted">
                    {night?.confirmed
                      ? pick(lang, 'Dawn confirmed. Day phase is open.', 'ยืนยันรุ่งอรุณแล้ว เข้าสู่ช่วงกลางวัน')
                      : pick(lang, 'Check the deaths, adjust if needed, then confirm to open the day.', 'ตรวจรายชื่อผู้เสียชีวิต ปรับแก้หากจำเป็น แล้วกดยืนยันเพื่อเริ่มกลางวัน')}
                  </p>
                </div>
              </div>
              <div className="stack">
                {dawn && (
                  <dl className="kv">
                    <dt>{pick(lang, 'Deaths', 'ผู้เสียชีวิต')}</dt>
                    <dd>
                      {dawn.deaths.length
                        ? dawn.deaths
                            .map((player) => {
                              const role = lang === 'th' ? player.roleNameTh : player.roleNameEn;
                              return role ? `${player.name} (${role})` : player.name;
                            })
                            .join(', ')
                        : pick(lang, 'None', 'ไม่มี')}
                    </dd>
                    {dawn.silenced.length > 0 && (
                      <>
                        <dt>{pick(lang, 'Silenced today', 'ถูกปิดปากวันนี้')}</dt>
                        <dd>{dawn.silenced.map((player) => player.name).join(', ')}</dd>
                      </>
                    )}
                    {dawn.sentAway.length > 0 && (
                      <>
                        <dt>{pick(lang, 'Sent away today', 'ถูกส่งตัวออกไปวันนี้')}</dt>
                        <dd>{dawn.sentAway.map((player) => player.name).join(', ')}</dd>
                      </>
                    )}
                    {dawn.doubleElimination && (
                      <>
                        <dt>{pick(lang, 'Today', 'วันนี้')}</dt>
                        <dd>{pick(lang, 'Two players can be eliminated today.', 'วันนี้สามารถคัดออกได้สองคน')}</dd>
                      </>
                    )}
                  </dl>
                )}
                {!night?.confirmed && (
                  <>
                    <div>
                      <p className="small muted" style={{ marginBottom: '4px' }}>
                        {pick(lang, 'Adjust deaths (tap players):', 'ปรับรายชื่อผู้เสียชีวิต (แตะผู้เล่น):')}
                      </p>
                      <div className="row">
                        {players
                          .filter((p) => p.alive)
                          .map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              className={`btn btn-sm ${deathIds.includes(p.id) ? 'btn-danger' : ''}`}
                              aria-pressed={deathIds.includes(p.id)}
                              onClick={() => toggleDeath(p.id)}
                            >
                              {p.name}
                            </button>
                          ))}
                      </div>
                    </div>
                    {deathsChanged && (
                      <p className="small" role="status">
                        {pick(lang, 'Save your changes to the deaths before you open the day.', 'บันทึกรายชื่อที่แก้ไขก่อนเริ่มกลางวัน')}
                      </p>
                    )}
                    <div className="row">
                      {deathsChanged && (
                        <button
                          type="button"
                          className="btn btn-primary btn-lg"
                          onClick={() => send('night.setDeaths', { deathIds })}
                        >
                          {pick(lang, 'Save deaths', 'บันทึกผู้เสียชีวิต')}
                        </button>
                      )}
                      <button
                        type="button"
                        className={deathsChanged ? 'btn btn-lg' : 'btn btn-primary btn-lg'}
                        disabled={deathsChanged}
                        onClick={() => send('night.confirm')}
                      >
                        {pick(lang, 'Confirm and open day', 'ยืนยันและเริ่มกลางวัน')}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </section>
          )}

          <DeathSummaries view={view} lang={lang} />

          {inNight && night && (
            <section className="panel">
              <div className="panel-head">
                <h2>
                  {pick(lang, 'Night', 'กลางคืน')} {view.round}
                </h2>
                {night.confirmed ? (
                  <span className="pill pill-ok">{pick(lang, 'Confirmed', 'ยืนยันแล้ว')}</span>
                ) : view.phase === 'DAWN_REVIEW' ? (
                  <span className="pill pill-accent">{pick(lang, 'Awaiting review', 'รอตรวจสอบ')}</span>
                ) : (
                  <span className="pill pill-accent">{pick(lang, 'In progress', 'กำลังดำเนินการ')}</span>
                )}
              </div>
              {view.phase === 'NIGHT' && currentStep && (
                <div
                  className="night-control"
                  role="group"
                  aria-label={pick(lang, 'Current night step', 'ขั้นตอนกลางคืนปัจจุบัน')}
                >
                  <div className="night-control-info">
                    <StepProgress
                      current={currentStep.index + 1}
                      total={night.steps.length}
                      label={pick(lang, 'Current step', 'ขั้นตอนปัจจุบัน')}
                    />
                    <div className="night-control-step" key={currentStep.id}>
                      <strong className="night-control-title">
                        {lang === 'th' ? currentStep.labelTh : currentStep.labelEn}
                      </strong>
                      <p className="small muted night-control-script">
                        {lang === 'th' ? currentStep.scriptTh : currentStep.scriptEn}
                      </p>
                      <p className="small night-control-status" role="status" aria-live="polite">
                        <span>
                          {currentStep.actorCount === 0
                            ? pick(lang, 'No one wakes for this step. Press Next to continue.', 'ไม่มีผู้เล่นตื่นในขั้นตอนนี้ กดถัดไปเพื่อดำเนินต่อ')
                            : pendingNames.length === 0
                              ? pick(lang, 'Everyone has chosen on their phone. Press Next to continue.', 'ผู้เล่นเลือกครบแล้วบนมือถือ กดถัดไปเพื่อดำเนินต่อ')
                              : `${pick(lang, 'Waiting for', 'รอ')} ${pendingNames.join(', ')} ${pick(lang, 'to choose on their phone', 'เลือกบนมือถือ')}`}
                        </span>
                        {currentStep.actorCount > 0 && (
                          <span className="night-control-count">
                            {currentStep.submittedCount}/{currentStep.actorCount}
                          </span>
                        )}
                      </p>
                      {(currentStep.actorCount ?? currentStep.actorIds.length) > 0 && pendingNames.length > 0 && (
                        <p className="small muted night-control-hint">
                          {pick(
                            lang,
                            'Players send their own secret choices from their phones. You just cue the step.',
                            'ผู้เล่นส่งตัวเลือกของตัวเองจากมือถือ ผู้ดำเนินเกมเพียงเรียกขั้นตอน'
                          )}
                        </p>
                      )}
                      {confirmSkip && (
                        <p className="small night-control-skip" role="alert">
                          {pick(
                            lang,
                            'Still waiting for a choice. Tap Skip and continue to move on without it.',
                            'ยังรอตัวเลือกอยู่ กดข้ามและทำต่อหากต้องการดำเนินการต่อ'
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="night-control-buttons">
                    <button
                      type="button"
                      className="btn btn-primary night-control-next"
                      aria-keyshortcuts="N"
                      onClick={advanceNight}
                    >
                      {confirmSkip
                        ? pick(lang, 'Skip and continue', 'ข้ามและทำต่อ')
                        : currentStep.index === night.steps.length - 1
                          ? pick(lang, 'Finish night and open Dawn', 'จบกลางคืนและเปิดรุ่งอรุณ')
                          : pick(lang, 'Next', 'ถัดไป')}
                      <Icon name="arrow-right" size={16} className="arrow" />
                      <Kbd>N</Kbd>
                    </button>
                  </div>
                </div>
              )}
              <div className="stack">
                {night.steps
                  .filter((step) => !(view.phase === 'NIGHT' && currentStep && step.id === night.currentStepId))
                  .map((step) => (
                  <div
                    key={step.id}
                    className={`step ${step.id === night.currentStepId ? 'current' : ''} ${step.status === 'done' ? 'done' : ''}`}
                  >
                    <span className="step-index" aria-hidden="true">
                      {step.status === 'done' ? <Icon name="check" size={14} /> : step.index + 1}
                    </span>
                    <div className="step-body">
                      <div className="row between">
                        <strong>{lang === 'th' ? step.labelTh : step.labelEn}</strong>
                        <span
                          className={`pill ${
                            step.status === 'done' ? 'pill-ok' : step.id === night.currentStepId ? 'pill-accent' : ''
                          }`}
                        >
                          {statusLabel(step.status)}
                        </span>
                      </div>
                      <div className="small">
                        {step.actorNames.length > 0
                          ? `${pick(lang, 'Actors', 'ผู้ทำแอ็กชัน')}: ${step.actorNames.join(', ')}`
                          : pick(lang, 'No actors wake', 'ไม่มีผู้เล่นตื่น')}
                        {step.actorCount
                          ? ` · ${step.submittedCount ?? 0}/${step.actorCount} ${pick(lang, 'submitted', 'ส่งแล้ว')}`
                          : ''}
                      </div>
                      {step.actions && step.actions.length > 0 && (
                        <ul className="stack" style={{ gap: '4px', marginTop: '4px' }}>
                          {step.actions.map((a, i) => (
                            <li key={i} className="small">
                              {nightActionText(a, nameOf, lang)}
                            </li>
                          ))}
                        </ul>
                      )}
                      <details className="step-details">
                        <summary>{pick(lang, 'Script and targets', 'บทพูดและเป้าหมาย')}</summary>
                        <p>{lang === 'th' ? step.scriptTh : step.scriptEn}</p>
                        {step.legalTargetNames.length > 0 && (
                          <p>
                            {pick(lang, 'Targets', 'เป้าหมาย')}: {step.legalTargetNames.join(', ')}
                          </p>
                        )}
                      </details>
                    </div>
                  </div>
                ))}
              </div>
              {view.phase === 'NIGHT' && !currentStep && (
                <div className="night-next dawn-ready" role="status" aria-live="polite">
                  <MoonMark size={22} />
                  <div className="grow">
                    <strong>{pick(lang, 'Night complete', 'จบกลางคืนแล้ว')}</strong>
                    <p className="small muted">
                      {pick(lang, 'Every night role has acted. Open the Dawn review to check tonight’s deaths.', 'ทุกบทบาทกลางคืนดำเนินการครบแล้ว เปิดสรุปรุ่งอรุณเพื่อตรวจผู้เสียชีวิตคืนนี้')}
                    </p>
                  </div>
                  <button type="button" className="btn btn-primary" aria-keyshortcuts="N" onClick={openDawn}>
                    {pick(lang, 'Open Dawn review', 'เปิดสรุปรุ่งอรุณ')}
                    <Icon name="arrow-right" size={16} className="arrow" />
                    <Kbd>N</Kbd>
                  </button>
                </div>
              )}
            </section>
          )}

          {day && (
            <DayPanel view={view} day={day} lang={lang} send={send} />
          )}

          {view.pendingHunterShot && (
            <section className="panel">
              <div className="panel-head">
                <h2>{pick(lang, 'Hunter shot', 'การยิงของนายพราน')}</h2>
                <span className="pill pill-danger">{pick(lang, 'Action needed', 'ต้องดำเนินการ')}</span>
              </div>
              <p style={{ marginBottom: '12px' }}>
                {view.pendingHunterShot.hunterName} {pick(lang, 'may shoot one player.', 'สามารถยิงผู้เล่นหนึ่งคน')}
              </p>
              <div className="row">
                {players
                  .filter((p) => p.alive && p.id !== view.pendingHunterShot?.hunterId)
                  .map((p) => (
                    <button key={p.id} type="button" className="btn btn-sm btn-danger" onClick={() => send('hunter.shoot', { targetId: p.id })}>
                      {p.name}
                    </button>
                  ))}
                <button type="button" className="btn btn-sm" onClick={() => send('hunter.shoot', { targetId: null })}>
                  {pick(lang, 'Skip', 'ข้าม')}
                </button>
              </div>
            </section>
          )}

          {view.pendingVampireKill && (
            <section className="panel">
              <div className="panel-head">
                <h2>{pick(lang, 'Pending vampire kill', 'การสังหารของแวมไพร์')}</h2>
                <span className="pill pill-danger">{pick(lang, 'Pending', 'รอดำเนินการ')}</span>
              </div>
              <p>{view.pendingVampireKill.targetName ?? nameOf(view.pendingVampireKill.targetId)}</p>
            </section>
          )}

          <EventLog view={view} lang={lang} send={send} defaultOpen shown={tab === 'log'} />
          <GhostChat chat={view.ghostChat} lang={lang} shown={tab === 'log'} />
        </div>

        <div className="col">
          <ReconnectRequests requests={view.reconnectRequests} lang={lang} send={send} />
          {askSpectators && <SpectatorsPanel spectators={view.spectators} lang={lang} send={send} />}

          {/* Once everyone has seen their card there is nothing left to watch. */}
          {view.phase !== 'DEALING' && showsRoleSeen(view) && players.some((p) => !p.ready) && (
            <RoleSeenPanel players={players} lang={lang} />
          )}

          <section className="panel">
            <div className="panel-head">
              <h2>{pick(lang, 'Players', 'ผู้เล่น')}</h2>
              <span className="pill">
                {players.filter((p) => p.alive).length}/{players.length} {pick(lang, 'alive', 'มีชีวิต')}
              </span>
            </div>
            <ul className="list player-list">
              {players.map((p) => (
                <li key={p.id} className={`list-item one-line ${p.alive ? '' : 'dead'}`}>
                  <TalkRing id={p.id} />
                  <Seat player={p} />
                  <span className={`dot ${p.connected ? 'dot-on' : ''}`} aria-hidden="true" />
                  <span className="grow name" title={p.name}>
                    {p.name}
                    {!p.connected && (
                      <span className="small muted block">
                        {pick(lang, 'Offline', 'ออฟไลน์')}
                        {p.lastSeenAt ? (
                          <>
                            {' · '}
                            <LastSeen at={p.lastSeenAt} lang={lang} />
                          </>
                        ) : null}
                      </span>
                    )}
                  </span>
                  <span className="player-meta">
                    {!p.alive && <span className="pill pill-danger">{pick(lang, 'Dead', 'เสียชีวิต')}</span>}
                    {p.isBanished && <span className="pill">{pick(lang, 'Banished', 'ถูกเนรเทศ')}</span>}
                    {p.roleNameEn && (
                      <span className={`pill role-pill team-${roleDefinition(p.role ?? '')?.team ?? 'village'}`}>
                        {lang === 'th' ? p.roleNameTh ?? p.roleNameEn : p.roleNameEn}
                      </span>
                    )}
                    <ActionMenu
                      label={pick(lang, `Actions for ${p.name}`, `จัดการ ${p.name}`)}
                      items={[
                        p.alive
                          ? {
                              key: 'kill',
                              label: pick(lang, 'Mark as dead', 'ให้เสียชีวิต'),
                              confirmLabel: pick(lang, `Confirm: ${p.name} dies`, `ยืนยัน ${p.name} เสียชีวิต`),
                              icon: 'close',
                              danger: true,
                              onSelect: () => void send('moderator.override', { action: 'kill', playerId: p.id })
                            }
                          : {
                              key: 'revive',
                              label: pick(lang, 'Bring back to life', 'ชุบชีวิต'),
                              icon: 'shield',
                              onSelect: () => void send('moderator.override', { action: 'revive', playerId: p.id })
                            },
                        {
                          key: 'kick',
                          label: pick(lang, 'Remove from the room', 'เตะออกจากห้อง'),
                          confirmLabel: kickNotice(lang, true, p.name),
                          icon: 'kick',
                          danger: true,
                          onSelect: () => void send('player.kick', { playerId: p.id })
                        }
                      ]}
                    />
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {!askSpectators && <SpectatorsPanel spectators={view.spectators} lang={lang} send={send} />}

          {teen && (
            <section className="panel">
              <div className="panel-head">
                <h2>{pick(lang, `Teenage Werewolf: ${teen.name}`, `วัยรุ่นมนุษย์หมาป่า: ${teen.name}`)}</h2>
              </div>
              <p className="small muted">
                {pick(lang, 'Has to say "werewolf" out loud every day.', 'ต้องพูดคำว่า "มนุษย์หมาป่า" ทุกวัน')}
              </p>
              <div className="row">
                <button
                  type="button"
                  className={`btn btn-sm ${confirmTeen === 'said' ? 'kick-confirm' : ''}`}
                  onClick={() => {
                    if (confirmTeen === 'said') {
                      setConfirmTeen(null);
                      void send('moderator.override', { action: 'teenage', playerId: teen.id, said: true });
                      return;
                    }
                    setConfirmTeen('said');
                    window.setTimeout(() => setConfirmTeen((cur) => (cur === 'said' ? null : cur)), 3500);
                  }}
                >
                  {confirmTeen === 'said'
                    ? pick(lang, 'Confirm: said it?', 'ยืนยัน: พูดแล้ว?')
                    : pick(lang, 'Said "werewolf"', 'พูดว่า "มนุษย์หมาป่า"')}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm btn-danger ${confirmTeen === 'not_said' ? 'kick-confirm' : ''}`}
                  onClick={() => {
                    if (confirmTeen === 'not_said') {
                      setConfirmTeen(null);
                      void send('moderator.override', { action: 'teenage', playerId: teen.id, said: false });
                      return;
                    }
                    setConfirmTeen('not_said');
                    window.setTimeout(() => setConfirmTeen((cur) => (cur === 'not_said' ? null : cur)), 3500);
                  }}
                >
                  {confirmTeen === 'not_said'
                    ? pick(lang, 'Confirm: dies?', 'ยืนยัน: เสียชีวิต?')
                    : pick(lang, 'Did not say it: dies', 'ไม่ได้พูด: เสียชีวิต')}
                </button>
              </div>
            </section>
          )}
        </div>
      </div>
      <TabBar
        label={pick(lang, 'Console sections', 'ส่วนของคอนโซล')}
        value={tab}
        onChange={setTab}
        items={[
          { value: 'game', label: phaseWord(view.phase, lang), icon: view.phase === 'VOTING' ? 'vote' : view.phase === 'DAY' ? 'sun' : 'moon' },
          {
            value: 'players',
            label: pick(lang, 'Players', 'ผู้เล่น'),
            icon: 'users',
            badge: requests,
            badgeLabel: pick(lang, 'waiting for you', 'รอคุณตัดสินใจ')
          },
          { value: 'log', label: pick(lang, 'Log', 'บันทึก'), icon: 'list' }
        ]}
      />
    </>
  );
}
