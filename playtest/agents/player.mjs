import path from 'node:path';
import {
  OUT_DIR,
  PLAYERS_DIR,
  agentLog,
  api,
  connectRoom,
  emitAck,
  ensureDirs,
  logEvent,
  readJson,
  sleep,
  waitForFile,
  writeJson,
} from '../lib/common.mjs';
import {
  designatedFallbackNominator,
  designatedSeconder,
  nextAliveAfter,
  packTargetFor,
  seerTargetFor,
} from '../lib/rules.mjs';

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const INDEX = Number(arg('index', '0'));
const NAME = arg('name', `Player ${INDEX + 1}`);
const LANGUAGE = arg('lang', 'en');
const AGENT = `player-${INDEX + 1}-${NAME}`;

ensureDirs();

const PERSONAS = [
  'methodical note-taker',
  'blunt seat-order voter',
  'suspicious of quiet seats',
  'follows the strongest lead',
  'calm tie-breaker',
  'asks for evidence first',
  'trusts the seer',
  'keeps a tally in their head',
  'plays the long game',
];
const persona = PERSONAS[INDEX % PERSONAS.length];

let socket = null;
let view = null;
let myId = null;
let myRole = null;
let finished = false;
let witchHealUsed = false;

const inspectedIds = new Set();
const knownWolfIds = new Set();
const nightResults = new Map();
const handledSteps = new Set();
const handledNoms = new Set();
const handledVotes = new Set();
const handledSeconds = new Set();
const scheduled = new Map();
const packTaboo = new Set();
let packTargetSent = null;
let readyScheduled = false;

function schedule(key, delayMs, fn) {
  if (scheduled.has(key) || finished) return;
  const timer = setTimeout(async () => {
    scheduled.delete(key);
    if (finished) return;
    try {
      await fn();
    } catch (err) {
      logEvent(AGENT, 'agent.error', { error: String(err?.message || err), key });
      agentLog(AGENT, `error in ${key}: ${err?.message || err}`);
    }
  }, delayMs);
  scheduled.set(key, timer);
}

function roleName() {
  return myRole || 'unknown';
}

async function tryEmit(event, payload, meta = {}) {
  const res = await emitAck(socket, event, payload);
  if (res?.ok) {
    logEvent(AGENT, 'action.ok', { event, payload, ...meta });
  } else {
    logEvent(AGENT, 'action.rejected', { event, payload, error: res?.error ?? 'unknown', ...meta });
    agentLog(AGENT, `${event} rejected: ${res?.error ?? 'unknown'}`);
  }
  return res;
}

function recordInspection(result) {
  if (!result?.inspected?.length) return;
  for (const entry of result.inspected) {
    inspectedIds.add(entry.targetId);
    const previous = nightResults.get(entry.targetId);
    if (entry.tone === 'danger') {
      knownWolfIds.add(entry.targetId);
    } else if (entry.tone === 'safe') {
      knownWolfIds.delete(entry.targetId);
    }
    if (!previous || previous.tone !== entry.tone) {
      nightResults.set(entry.targetId, { name: entry.targetName, tone: entry.tone, resultEn: entry.resultEn, round: result.round });
      logEvent(AGENT, 'night.result', {
        targetId: entry.targetId,
        targetName: entry.targetName,
        tone: entry.tone,
        result: entry.resultEn,
        round: result.round,
      });
      agentLog(AGENT, `night ${result.round} read: ${entry.targetName} -> ${entry.resultEn} (${entry.tone})`);
    }
  }
}

function handleState(next) {
  view = next;
  if (!view || view.role !== 'player' || !view.you) return;
  myId = view.you.id;
  if (view.phase === 'DEALING' && view.you.roleKey && !myRole) {
    myRole = view.you.roleKey;
    logEvent(AGENT, 'role.dealt', { roleKey: myRole, team: view.you.team, seatNo: view.you.seatNo, allies: view.allies });
    agentLog(AGENT, `dealt ${myRole} (seat ${view.you.seatNo})${view.allies?.length ? `, allies: ${view.allies.map((a) => a.name).join(', ')}` : ''}`);
  }
  recordInspection(view.nightResult);

  if (view.phase === 'DEALING' && !readyScheduled) {
    readyScheduled = true;
    schedule(`ready:${INDEX}`, 2800 + INDEX * 240, async () => {
      if (view?.phase !== 'DEALING') return;
      const res = await tryEmit('player.ready', {}, { round: 0 });
      if (res?.ok) agentLog(AGENT, 'role card opened, marked ready');
    });
  }

  if (view.phase === 'NIGHT') handleNight();
  if (view.phase === 'DAY') handleDay();
  if (view.phase === 'VOTING') handleVoting();
  if (view.phase === 'ENDED') handleEnded();
}

function handleNight() {
  const prompt = view.nightPrompt;
  if (!prompt || prompt.submitted) return;
  const stepKey = `night:${prompt.stepId}`;
  if (handledSteps.has(stepKey) || scheduled.has(stepKey)) return;

  const delay = prompt.kind === 'pack' && prompt.identify ? 2400 : 3000;
  schedule(stepKey, delay, async () => {
    const current = view;
    const active = current?.nightPrompt;
    if (current?.phase !== 'NIGHT' || !active || active.stepId !== prompt.stepId || active.submitted) return;

    let payload;
    if (active.identify) {
      payload = { choice: 'identify' };
      agentLog(AGENT, `night ${current.round}: pack opens eyes and recognises the allies`);
    } else if (active.kind === 'pack') {
      const target = packTargetFor(current, packTaboo);
      if (!target) {
        payload = { choice: 'skip' };
      } else {
        payload = { targetId: target.id };
        packTargetSent = target;
        agentLog(AGENT, `night ${current.round}: pack chooses ${target.name} (seat ${target.seatNo})`);
      }
    } else if (active.kind === 'seer') {
      const target = seerTargetFor(current, inspectedIds);
      if (!target) {
        payload = { choice: 'skip' };
      } else {
        payload = { targetId: target.id };
        agentLog(AGENT, `night ${current.round}: seer inspects ${target.name} (seat ${target.seatNo})`);
      }
    } else if (active.kind === 'witch' || active.kind === 'magician') {
      const packTarget = active.packTargets?.[0] || null;
      if (active.canHeal && !witchHealUsed && packTarget) {
        payload = { choice: 'heal', targetId: packTarget.id };
        agentLog(AGENT, `night ${current.round}: witch uses the heal potion on ${packTarget.name}`);
      } else {
        payload = { choice: 'skip' };
        agentLog(AGENT, `night ${current.round}: witch holds her potions`);
      }
    } else if (active.legalTargets?.length) {
      payload = { targetId: active.legalTargets[0].id };
      agentLog(AGENT, `night ${current.round}: ${active.kind} targets ${active.legalTargets[0].name}`);
    } else {
      payload = { choice: 'skip' };
      agentLog(AGENT, `night ${current.round}: ${active.kind} passes`);
    }

    const res = await tryEmit('night.action', payload, { round: current.round, kind: active.kind, stepId: active.stepId });
    if (res?.ok) {
      handledSteps.add(stepKey);
      if (payload.choice === 'heal') witchHealUsed = true;
      if (active.kind === 'pack' && packTargetSent) {
        // Next night the pack moves to a different victim.
        packTaboo.add(packTargetSent.id);
        packTargetSent = null;
      }
    } else {
      // Let a later state sync schedule a retry if the prompt is still open.
      scheduled.delete(stepKey);
    }
  });
}

function handleDay() {
  const day = view.day;
  if (!day) return;

  if (!day.nomination) {
    const liveKnownWolf = [...knownWolfIds]
      .map((id) => view.players.find((p) => p.id === id))
      .filter((p) => p && p.alive !== false)
      .sort((a, b) => a.seatNo - b.seatNo)[0];
    if (myRole === 'seer' && liveKnownWolf) {
      schedule(`nom:r${view.round}:seer`, 1800, async () => {
        const current = view;
        if (current?.phase !== 'DAY' || !current.day || current.day.nomination || !current.day.canNominate) return;
        if (!current.you.alive) return;
        const target = current.players.find((p) => p.id === liveKnownWolf.id && p.alive !== false);
        if (!target) return;
        agentLog(AGENT, `day ${current.round}: seer nominates ${target.name} on a werewolf read`);
        const res = await tryEmit('nomination.make', { nomineeId: target.id }, { round: current.round, reason: 'seer_read' });
        if (res?.ok) handledNoms.add(`nominate:${current.round}`);
      });
    }
    const fallback = designatedFallbackNominator(view);
    if (fallback && fallback.id === myId && day.canNominate) {
      schedule(`nom:r${view.round}:fallback`, 3300, async () => {
        const current = view;
        if (current?.phase !== 'DAY' || !current.day || current.day.nomination || !current.day.canNominate) return;
        if (!current.you.alive) return;
        const nominee = nextAliveAfter(current, myId);
        if (!nominee) return;
        agentLog(AGENT, `day ${current.round}: town opens nominations, ${current.you.name} names ${nominee.name}`);
        await tryEmit('nomination.make', { nomineeId: nominee.id }, { round: current.round, reason: 'town_fallback' });
      });
    }
    return;
  }

  const nomination = day.nomination;
  if (nomination.status === 'nominated' && day.canSecond) {
    const seconder = designatedSeconder(view);
    const key = `second:${nomination.id}`;
    if (seconder && seconder.id === myId && !handledSeconds.has(key)) {
      schedule(key, 1400, async () => {
        const current = view;
        const nom = current?.day?.nomination;
        if (current?.phase !== 'DAY' || !nom || nom.id !== nomination.id || nom.status !== 'nominated' || !current.day.canSecond) return;
        agentLog(AGENT, `day ${current.round}: seconds the nomination of ${nom.nominee.name}`);
        const res = await tryEmit('nomination.second', {}, { round: current.round, nominationId: nom.id });
        if (res?.ok) handledSeconds.add(key);
      });
    }
  }
}

function handleVoting() {
  const day = view.day;
  const nomination = day?.nomination;
  if (!nomination || !day.canVote || nomination.myVote) return;
  const key = `vote:${nomination.id}`;
  if (handledVotes.has(key) || scheduled.has(key)) return;

  schedule(key, 3600, async () => {
    const current = view;
    const nom = current?.day?.nomination;
    if (current?.phase !== 'VOTING' || !current.day || !nom || nom.id !== nomination.id || !current.day.canVote || nom.myVote) return;

    const allied = (current.allies || []).some((a) => a.id === nom.nominee.id);
    let choice = 'die';
    if (myRole === 'werewolf' || (current.you.team === 'wolf' && current.allies?.length)) {
      choice = allied ? 'live' : 'die';
    }
    if (choice === 'die' && !current.day.canVoteDie) choice = 'live';
    if (choice === 'live' && !current.day.canVoteLive) choice = 'die';

    const why = choice === 'live'
      ? (allied ? 'saving a packmate' : 'voting to keep the nominee')
      : 'voting to banish the nominee';
    agentLog(AGENT, `day ${current.round}: votes ${choice.toUpperCase()} on ${nom.nominee.name} (${why})`);
    const res = await tryEmit('vote.cast', { choice }, { round: current.round, nominationId: nom.id, choice });
    if (res?.ok) {
      handledVotes.add(key);
    }
  });
}

function handleEnded() {
  if (finished) return;
  finished = true;
  const game = view.game;
  const result = {
    index: INDEX,
    name: NAME,
    persona,
    role: myRole,
    alive: view.you.alive,
    winner: game?.winner ?? null,
    winners: game?.winners ?? [],
    winnerPlayerIds: game?.winnerPlayerIds ?? [],
    endedReasonEn: game?.endedReasonEn ?? null,
    knownWolfIds: [...knownWolfIds],
    nightResults: [...nightResults.entries()].map(([id, value]) => ({ id, ...value })),
    allRoles: game?.allRoles ?? [],
  };
  writeJson(path.join(PLAYERS_DIR, `${INDEX}-result.json`), result);
  logEvent(AGENT, 'game.ended', {
    winner: result.winner,
    endedReasonEn: result.endedReasonEn,
    role: myRole,
    alive: result.alive,
  });
  const iWon = result.winnerPlayerIds.includes(myId);
  agentLog(AGENT, `game over: ${result.winner} wins (${result.endedReasonEn || 'no reason'}). I was ${roleName()} and ${iWon ? 'won' : 'lost'}.`);
  sleep(2800).then(() => {
    try {
      socket?.close();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
}

async function main() {
  const sessionFile = path.join(OUT_DIR, 'session.json');
  await waitForFile(sessionFile, 20000, 'session.json');
  const session = readJson(sessionFile);
  const code = session.roomCode;

  let joined = null;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      joined = await api(`/api/rooms/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        body: { name: NAME, language: LANGUAGE },
      });
      break;
    } catch (err) {
      if (attempt === 29) throw err;
      await sleep(300);
    }
  }

  writeJson(path.join(PLAYERS_DIR, `${INDEX}.json`), {
    index: INDEX,
    name: NAME,
    persona,
    language: LANGUAGE,
    playerId: joined.playerId,
    token: joined.token,
    seatNo: joined.seatNo,
    code,
  });
  logEvent(AGENT, 'joined', { playerId: joined.playerId, seatNo: joined.seatNo, name: NAME, persona });
  agentLog(AGENT, `joined room ${code} as ${NAME}, seat ${joined.seatNo} (${persona})`);

  const auth = { code, playerToken: joined.token };
  socket = await connectRoom(auth, handleState, {
    onAuthError: (error) => agentLog(AGENT, `socket auth error: ${error}`),
  });
  socket.on('disconnect', () => agentLog(AGENT, 'socket disconnected'));
}

main().catch((err) => {
  agentLog(AGENT, `fatal: ${err?.stack || err}`);
  logEvent(AGENT, 'agent.fatal', { error: String(err?.message || err) });
  process.exit(1);
});
