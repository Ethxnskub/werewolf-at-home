import path from 'node:path';
import {
  OUT_DIR,
  agentLog,
  api,
  connectRoom,
  emitAck,
  ensureDirs,
  logEvent,
  sleep,
  writeJson,
} from '../lib/common.mjs';

const AGENT = 'moderator';
const PASSWORD = process.env.PLAYTEST_MODERATOR_PASSWORD || 'moonlit';
const ROLE_COUNTS = JSON.parse(
  process.env.PLAYTEST_ROLE_COUNTS || JSON.stringify({ werewolf: 2, seer: 1, witch: 1, villager: 5 }),
);
const EXPECTED_PLAYERS = Number(process.env.PLAYTEST_PLAYERS || '9');
const SETTINGS = { revealOnDeath: true, amuletOn: false };

ensureDirs();

let socket = null;
let view = null;
let started = false;
let finished = false;
let joinSeenAt = null;
let dawnSeenAt = null;
let daySeenAt = null;
let votingSeenAt = null;
let nightCompleteAt = null;
let lastStepKey = null;
let lastStepAt = 0;
let lastPhaseKey = null;
let nextActionTimer = null;

function notePhase() {
  if (!view) return;
  const key = `${view.phase}:${view.round}`;
  if (key === lastPhaseKey) return;
  lastPhaseKey = key;
  logEvent(AGENT, 'phase.change', {
    phase: view.phase,
    round: view.round,
    players: view.players?.filter((p) => p.alive !== false).length ?? null,
    winner: view.winner ?? null,
  });
  agentLog(AGENT, `phase -> ${view.phase} (round ${view.round})`);
  if (view.phase === 'DAWN_REVIEW') dawnSeenAt = Date.now();
  if (view.phase === 'DAY') daySeenAt = Date.now();
  if (view.phase === 'VOTING') votingSeenAt = Date.now();
  if (view.phase === 'NIGHT') {
    nightCompleteAt = null;
  }
}

function noteNightStep() {
  if (!view || view.phase !== 'NIGHT' || !view.night) return;
  const step = view.night.steps[view.night.currentIndex] || null;
  const stepId = view.night.currentStepId || null;
  if (!stepId) {
    if (nightCompleteAt === null) {
      nightCompleteAt = Date.now();
      logEvent(AGENT, 'night.complete', { round: view.round });
      agentLog(AGENT, `night ${view.round} complete, all steps resolved`);
    }
    return;
  }
  nightCompleteAt = null;
  const stepKey = `${view.round}:${stepId}:${step?.status}:${step?.submittedCount ?? 0}/${step?.actorCount ?? 0}`;
  if (stepKey === lastStepKey) return;
  const stepChanged = !lastStepKey || !lastStepKey.startsWith(`${view.round}:${stepId}:`);
  lastStepKey = stepKey;
  if (stepChanged) lastStepAt = Date.now();
  logEvent(AGENT, 'night.step', {
    round: view.round,
    stepId,
    kind: step?.kind ?? null,
    roleKey: step?.roleKey ?? null,
    label: step?.labelEn ?? null,
    status: step?.status ?? null,
    submittedCount: step?.submittedCount ?? 0,
    actorCount: step?.actorCount ?? 0,
  });
  if (stepChanged) {
    agentLog(
      AGENT,
      `night ${view.round} step ${view.night.currentIndex + 1}/${view.night.steps.length}: ${step?.labelEn || stepId} [${step?.kind}]`,
    );
  }
}

function scheduleAdvance(delayMs, fn) {
  if (nextActionTimer) return;
  nextActionTimer = setTimeout(async () => {
    nextActionTimer = null;
    try {
      await fn();
    } catch (err) {
      agentLog(AGENT, `action error: ${err?.message || err}`);
      logEvent(AGENT, 'moderator.error', { error: String(err?.message || err) });
    }
  }, delayMs);
}

async function send(event, payload = {}, meta = {}) {
  const res = await emitAck(socket, event, payload);
  if (res?.ok) {
    logEvent(AGENT, 'moderator.action', { event, payload, ...meta });
  } else {
    logEvent(AGENT, 'moderator.rejected', { event, payload, error: res?.error ?? 'unknown', ...meta });
    agentLog(AGENT, `${event} rejected: ${res?.error ?? 'unknown'}`);
  }
  return res;
}

let starting = false;

function handleState(next) {
  view = next;
  if (!view || view.role !== 'moderator') return;
  notePhase();
  noteNightStep();
  evaluate();
}

function evaluate() {
  if (!view || finished) return;

  // 1. Lobby: start once all nine players have joined and the recorder has had a beat.
  if (!started && view.phase === 'LOBBY' && view.players.length >= EXPECTED_PLAYERS) {
    if (joinSeenAt === null) {
      joinSeenAt = Date.now();
      logEvent(AGENT, 'lobby.full', { players: view.players.length });
      agentLog(AGENT, `lobby full: ${view.players.length} players seated`);
    }
    if (!starting && Date.now() - joinSeenAt >= 9000) {
      starting = true;
      started = true;
      void (async () => {
        agentLog(AGENT, `starting game with ${JSON.stringify(ROLE_COUNTS)}`);
        const res = await send('game.start', { roleCounts: ROLE_COUNTS, settings: SETTINGS }, { roleCounts: ROLE_COUNTS });
        starting = false;
        if (!res?.ok) {
          started = false;
          joinSeenAt = Date.now();
        }
      })();
    }
    return;
  }

  if (view.phase === 'ENDED') {
    handleEnded();
    return;
  }

  // 2. Night: advance a step once everyone awake for it has acted.
  if (view.phase === 'NIGHT' && view.night) {
    const step = view.night.steps[view.night.currentIndex] || null;
    if (!view.night.currentStepId) {
      if (nightCompleteAt !== null) {
        scheduleAdvance(1500, async () => {
          if (view?.phase !== 'NIGHT' || view.night?.currentStepId) return;
          agentLog(AGENT, `night ${view.round}: closing the night, opening dawn review`);
          await send('night.next', {}, { round: view.round, reason: 'finish_night' });
        });
      }
      return;
    }
    const stepDone = step && (step.status === 'done' || step.status === 'skipped');
    const stepIdNow = view.night.currentStepId;
    const roundNow = view.round;
    if (stepDone) {
      scheduleAdvance(2000, async () => {
        if (view?.phase !== 'NIGHT' || view.night?.currentStepId !== stepIdNow) return;
        agentLog(AGENT, `night ${roundNow}: moving past ${step?.labelEn || step?.id}`);
        await send('night.next', {}, { round: roundNow, stepId: stepIdNow, kind: step?.kind });
      });
    } else if (Date.now() - lastStepAt > 10000) {
      scheduleAdvance(200, async () => {
        if (view?.phase !== 'NIGHT' || !view.night?.currentStepId) return;
        agentLog(AGENT, `night ${view.round}: step stalled, moderating it forward`);
        await send('night.next', {}, { round: view.round, reason: 'stall_guard' });
      });
    }
    return;
  }

  // 3. Dawn review: pause for the recorder, then confirm.
  if (view.phase === 'DAWN_REVIEW' && view.night?.resolved) {
    if (dawnSeenAt !== null && Date.now() - dawnSeenAt >= 3000) {
      scheduleAdvance(50, async () => {
        if (view?.phase !== 'DAWN_REVIEW') return;
        agentLog(AGENT, `dawn ${view.round}: confirming the night's outcome`);
        await send('night.confirm', {}, { round: view.round });
      });
    }
    return;
  }

  // 4. Day / voting: players drive it; only step in if a phase stalls.
  if (view.phase === 'DAY' && daySeenAt !== null) {
    if (!view.day?.nomination && Date.now() - daySeenAt > 13000) {
      scheduleAdvance(50, async () => {
        if (view?.phase !== 'DAY' || view.day?.nomination) return;
        agentLog(AGENT, `day ${view.round}: no nomination arrived, ending the day`);
        await send('day.end', {}, { round: view.round, reason: 'stall_guard' });
      });
    } else if (view.day?.nomination && view.day.nomination.status === 'voting' && votingSeenAt === null) {
      votingSeenAt = Date.now();
    }
    return;
  }
  if (view.phase === 'VOTING' && votingSeenAt !== null) {
    if (Date.now() - votingSeenAt > 12000) {
      scheduleAdvance(50, async () => {
        if (view?.phase !== 'VOTING') return;
        agentLog(AGENT, `day ${view.round}: vote stalled, resolving it`);
        await send('vote.resolve', {}, { round: view.round, reason: 'stall_guard' });
      });
    }
  }
}

function handleEnded() {
  if (finished) return;
  finished = true;
  const result = {
    roomCode: view.roomCode,
    winner: view.winner,
    winners: view.winners,
    winnerPlayerIds: view.winnerPlayerIds,
    endedReason: view.endedReason,
    endedReasonEn: view.endedReasonEn,
    endedReasonTh: view.endedReasonTh,
    rounds: view.round,
    players: view.players.map((p) => ({
      id: p.id,
      name: p.name,
      seatNo: p.seatNo,
      role: p.role,
      roleNameEn: p.roleNameEn,
      alive: p.alive,
    })),
    log: view.log,
    endedAt: new Date().toISOString(),
  };
  writeJson(path.join(OUT_DIR, 'result.json'), result);
  logEvent(AGENT, 'game.ended', {
    winner: result.winner,
    endedReasonEn: result.endedReasonEn,
    rounds: result.rounds,
  });
  agentLog(AGENT, `GAME OVER: ${result.winner} wins after ${result.rounds} round(s) - ${result.endedReasonEn}`);
  sleep(4000).then(() => {
    try {
      socket?.close();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
}

async function main() {
  const auth = await api('/api/moderator/auth', { method: 'POST', body: { password: PASSWORD } });
  const token = auth.token;
  const room = await api('/api/rooms', {
    method: 'POST',
    headers: { 'x-moderator-session': token },
    body: SETTINGS,
  });
  const roomCode = room.roomCode || room.code;
  writeJson(path.join(OUT_DIR, 'session.json'), {
    roomCode,
    moderatorToken: token,
    createdAt: Date.now(),
    roleCounts: ROLE_COUNTS,
    settings: SETTINGS,
  });
  logEvent(AGENT, 'room.created', { roomCode });
  agentLog(AGENT, `signed in and created room ${roomCode}`);

  socket = await connectRoom({ code: roomCode, moderatorSession: token }, handleState, {
    onAuthError: (error) => agentLog(AGENT, `socket auth error: ${error}`),
  });
  socket.on('disconnect', () => agentLog(AGENT, 'socket disconnected'));
}

const guard = setTimeout(() => {
  agentLog(AGENT, 'timeout guard fired, exiting');
  logEvent(AGENT, 'moderator.timeout', { phase: view?.phase ?? null });
  process.exit(2);
}, 175000);
guard.unref();

setInterval(evaluate, 150);

main().catch((err) => {
  agentLog(AGENT, `fatal: ${err?.stack || err}`);
  logEvent(AGENT, 'moderator.fatal', { error: String(err?.message || err) });
  process.exit(1);
});
