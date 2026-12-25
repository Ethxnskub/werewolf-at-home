import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import {
  BASE_URL,
  FLOW_DIR,
  OUT_DIR,
  PLAYERS_DIR,
  agentLog,
  connectRoom,
  ensureDirs,
  logEvent,
  readJson,
  sleep,
  waitForFile,
  writeJson,
} from './lib/common.mjs';

const AGENT = 'recorder';
const SESSION_FILE = path.join(OUT_DIR, 'session.json');
const SHOTS_FILE = path.join(OUT_DIR, 'screenshots.json');
const TIMELINE_FILE = path.join(OUT_DIR, 'timeline.json');

ensureDirs();

let seq = 0;
const shots = [];
const timeline = [];
const pageErrors = [];
let view = null;
let armed = false;
let finished = false;
let seerId = null;
let seerAlive = true;
let lastPhaseKey = null;
let lastStepKey = null;
let lastStepSubKey = null;
let lastNomKey = null;
let lastTimelineKey = null;
let queue = Promise.resolve();

function enqueue(label, fn) {
  queue = queue.then(async () => {
    try {
      await fn();
    } catch (err) {
      logEvent(AGENT, 'capture.error', { label, error: String(err?.message || err) });
      agentLog(AGENT, `capture step "${label}" failed: ${err?.message || err}`);
    }
  });
  return queue;
}

async function settle(page, extraMs = 220) {
  try {
    await page.evaluate(() => document.fonts?.ready);
  } catch {
    /* page may be navigating */
  }
  await sleep(extraMs);
}

async function shot(slug, page, caption, meta = {}) {
  seq += 1;
  const file = `${String(seq).padStart(2, '0')}-${slug}.png`;
  const full = path.join(FLOW_DIR, file);
  await settle(page);
  await page.screenshot({ path: full, fullPage: false, animations: 'disabled' });
  const entry = {
    n: seq,
    file: `out/flow/${file}`,
    slug,
    caption,
    at: new Date().toISOString(),
    phase: view?.phase ?? null,
    round: view?.round ?? null,
    ...meta,
  };
  shots.push(entry);
  writeJson(SHOTS_FILE, shots);
  logEvent(AGENT, 'screenshot', { file: entry.file, slug, caption });
  agentLog(AGENT, `saved ${file} — ${caption}`);
  return entry;
}

function pushTimeline(entry) {
  timeline.push({ at: new Date().toISOString(), ...entry });
  writeJson(TIMELINE_FILE, timeline);
}

function describeNomination(day) {
  const nom = day?.nomination;
  if (!nom) return null;
  return {
    id: nom.id,
    status: nom.status,
    nominee: nom.nomineeName ?? nom.nominee?.name ?? null,
    nominator: nom.nominatorName ?? nom.nominator?.name ?? null,
    seconder: nom.seconderName ?? nom.seconder?.name ?? null,
    votesCast: nom.votes ? Object.keys(nom.votes).length : nom.votesCast ?? 0,
  };
}

function recordView(next) {
  const key = JSON.stringify({
    phase: next.phase,
    round: next.round,
    step: next.night?.currentStepId ?? null,
    stepStatus: next.night?.steps?.[next.night?.currentIndex]?.status ?? null,
    submitted: next.night?.steps?.[next.night?.currentIndex]?.submittedCount ?? null,
    nom: describeNomination(next.day),
    alive: next.players?.filter((p) => p.alive !== false).length ?? null,
  });
  if (key !== lastTimelineKey) {
    lastTimelineKey = key;
    const step = next.night?.steps?.[next.night?.currentIndex] ?? null;
    pushTimeline({
      phase: next.phase,
      round: next.round,
      alive: next.players?.filter((p) => p.alive !== false).length ?? null,
      step: step ? { id: step.id, kind: step.kind, label: step.labelEn, status: step.status, submitted: step.submittedCount, actors: step.actorCount } : null,
      nomination: describeNomination(next.day),
      winner: next.winner ?? null,
    });
  }
}

function handleState(next) {
  if (!next || next.role !== 'moderator') return;
  view = next;
  recordView(next);
  if (!armed || finished) return;
  if (finished) return;

  const phase = next.phase;
  const round = next.round ?? 1;
  const phaseKey = `${phase}:${round}`;

  // Phase transitions
  if (phaseKey !== lastPhaseKey) {
    lastPhaseKey = phaseKey;

    if (phase === 'NIGHT') {
      lastStepKey = null;
      lastStepSubKey = null;
    }

    if (phase === 'DAWN_REVIEW') {
      const dead = next.players.filter((p) => p.alive === false).map((p) => p.name);
      enqueue(`host-dawn-r${round}`, async () => {
        await sleep(450);
        await shot(`host-dawn-review-r${round}`, hostPage, `Dawn review, round ${round}: the night resolves${dead.length ? ` (${dead.join(', ')} died)` : ' (nobody died)'}`, { round });
      });
      enqueue(`player-dawn-r${round}`, async () => {
        await sleep(150);
        await shot(`player-dawn-r${round}`, phonePage, `Player phone at dawn, round ${round}`, { round });
      });
      return;
    }

    if (phase === 'DAY') {
      lastNomKey = null;
      enqueue(`host-day-r${round}`, async () => {
        await sleep(550);
        await shot(`host-day-r${round}`, hostPage, `Day ${round} opens on the moderator console with nominations closed`, { round });
      });
      enqueue(`player-day-r${round}`, async () => {
        await sleep(150);
        await shot(`player-day-r${round}`, phonePage, `Player phone during day ${round}`, { round });
      });
      return;
    }

    if (phase === 'VOTING') {
      enqueue(`host-voting-r${round}`, async () => {
        await sleep(450);
        await shot(`host-voting-r${round}`, hostPage, `Voting opens in round ${round} — the live vote ledger starts filling`, { round });
      });
      enqueue(`player-voting-r${round}`, async () => {
        await sleep(120);
        await shot(`player-voting-r${round}`, phonePage, `Player phone at voting time in round ${round}`, { round });
      });
      enqueue(`host-tally-r${round}`, async () => {
        await sleep(900);
        await shot(`host-vote-tally-r${round}`, hostPage, `Vote ledger filling up, round ${round}`, { round });
      });
      return;
    }

    if (phase === 'ENDED') {
      enqueue('host-results', async () => {
        await sleep(1500);
        await shot('host-results', hostPage, `Game over on the moderator console — ${next.winner} wins (${next.endedReasonEn || 'game ended'})`, { winner: next.winner });
      });
      enqueue('player-results', async () => {
        await sleep(400);
        await shot('player-results', phonePage, `Player phone showing the final result — ${next.winner} wins`, { winner: next.winner });
      });
      enqueue('finish', async () => {
        await finalize();
      });
      return;
    }
    return;
  }

  // Night step changes and submissions
  if (phase === 'NIGHT' && next.night) {
    const step = next.night.steps[next.night.currentIndex] ?? null;
    const stepId = next.night.currentStepId ?? null;

    if (!stepId) {
      const completeKey = `complete:${round}`;
      if (lastStepKey !== completeKey) {
        lastStepKey = completeKey;
        enqueue(`host-night-complete-r${round}`, async () => {
          await sleep(450);
          await shot(`host-night-complete-r${round}`, hostPage, `Night ${round} finished — every night role has acted`, { round });
        });
      }
      return;
    }

    const stepKey = `${round}:${stepId}`;
    if (stepKey !== lastStepKey) {
      lastStepKey = stepKey;
      lastStepSubKey = null;
      const kind = step?.kind || 'step';
      const slugExtra = round > 1 ? `-r${round}` : '';
      const captionLabel = step?.labelEn || kind;

      enqueue(`host-step-${kind}-r${round}`, async () => {
        await sleep(550);
        await shot(`host-night-${kind}${slugExtra}`, hostPage, `Moderator console during the ${captionLabel} step, round ${round}`, { round, kind });
      });

      if (kind === 'pack' && round > 1 && seerAlive) {
        enqueue(`player-sleep-r${round}`, async () => {
          await sleep(120);
          await shot(`player-night-wait-r${round}`, phonePage, `Player phone while the village sleeps, round ${round}`, { round });
        });
      }

      if (kind === 'seer' && seerAlive) {
        enqueue(`player-seer-prompt-r${round}`, async () => {
          await sleep(120);
          await shot(`player-seer-prompt${slugExtra}`, phonePage, `Seer's phone: choosing someone to inspect, round ${round}`, { round });
        });
      }
    }

    const subKey = `${round}:${stepId}:${step?.status}:${step?.submittedCount ?? 0}`;
    if (subKey !== lastStepSubKey) {
      lastStepSubKey = subKey;
      const submitted = (step?.submittedCount ?? 0) > 0 || step?.status === 'done';
      if (step?.kind === 'seer' && submitted && seerAlive) {
        const slugExtra = round > 1 ? `-r${round}` : '';
        enqueue(`host-seer-result-r${round}`, async () => {
          await sleep(320);
          await shot(`host-night-seer-result${slugExtra}`, hostPage, `Moderator console after the Seer's choice is recorded, round ${round}`, { round });
        });
        enqueue(`player-seer-result-r${round}`, async () => {
          await sleep(140);
          await shot(`player-seer-result${slugExtra}`, phonePage, `Seer's phone showing the inspection result, round ${round}`, { round });
        });
      }
    }
    return;
  }

  // Day nomination appears
  if (phase === 'DAY' && next.day?.nomination) {
    const nom = next.day.nomination;
    const nomKey = `${round}:${nom.id}:${nom.status}`;
    if (nomKey !== lastNomKey) {
      lastNomKey = nomKey;
      if (nom.status === 'nominated') {
        const nominatorName = nom.nominatorName ?? nom.nominator?.name ?? 'a villager';
        const nomineeName = nom.nomineeName ?? nom.nominee?.name ?? 'a suspect';
        enqueue(`host-nomination-r${round}`, async () => {
          await sleep(420);
          await shot(`host-nomination-r${round}`, hostPage, `Day ${round} nomination: ${nominatorName} names ${nomineeName}`, { round });
        });
        if (seerAlive) {
          enqueue(`player-nomination-r${round}`, async () => {
            await sleep(120);
            await shot(`player-nomination-r${round}`, phonePage, `Player phone during the nomination of ${nomineeName}`, { round });
          });
        }
      }
    }
  }
}

let hostPage;
let phonePage;
let browser;

async function usePlayerOnPhone(player, { waitForShell = true } = {}) {
  const code = sessionCode;
  await phonePage.evaluate(
    ({ code, playerId, token }) => {
      localStorage.setItem(`moonlit.player.${code}`, JSON.stringify({ playerId, token }));
      localStorage.setItem('moonlit.lang', 'en');
    },
    { code, playerId: player.playerId, token: player.token },
  );
  await phonePage.goto(`${BASE_URL}/join/${code}`, { waitUntil: 'domcontentloaded' });
  if (waitForShell) {
    await phonePage.waitForSelector('.pl-shell, .role-sheet-backdrop', { timeout: 8000 }).catch(() => {});
  }
  await settle(phonePage, 160);
}

async function clickReveal() {
  const flip = phonePage.locator('.role-flip').first();
  try {
    await flip.waitFor({ state: 'visible', timeout: 2600 });
    await flip.click();
    await sleep(700);
    return true;
  } catch (err) {
    logEvent(AGENT, 'capture.warn', { message: `role reveal click skipped: ${err?.message || err}` });
    agentLog(AGENT, `role reveal click skipped: ${err?.message || err}`);
    return false;
  }
}

let sessionCode = null;

async function finalize() {
  if (finished) return;
  finished = true;
  await sleep(300);
  writeJson(path.join(OUT_DIR, 'capture.json'), {
    shots,
    timeline,
    pageErrors,
    finishedAt: new Date().toISOString(),
    winner: view?.winner ?? null,
    endedReasonEn: view?.endedReasonEn ?? null,
  });
  try {
    await context?.close();
  } catch {
    /* ignore */
  }
  try {
    await browser?.close();
  } catch {
    /* ignore */
  }
  await sleep(200);
  process.exit(0);
}

let context;

async function main() {
  await waitForFile(SESSION_FILE, 20000, 'session.json');
  const session = readJson(SESSION_FILE);
  sessionCode = session.roomCode;
  const code = sessionCode;
  const token = session.moderatorToken;

  // Wait until at least the first player has joined so we can show a real lobby.
  for (let i = 0; i < 100; i += 1) {
    if (fs.existsSync(PLAYERS_DIR) && fs.readdirSync(PLAYERS_DIR).filter((f) => /^\d+\.json$/.test(f)).length >= 1) break;
    await sleep(100);
  }

  browser = await chromium.launch();
  context = browser;

  const hostContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await hostContext.addInitScript(
    ({ code, token }) => {
      localStorage.setItem('moonlit.moderator.access', token);
      localStorage.setItem(`moonlit.host.${code}`, '1');
      localStorage.setItem('moonlit.lang', 'en');
    },
    { code, token },
  );
  hostPage = await hostContext.newPage();
  hostPage.on('pageerror', (err) => pageErrors.push({ page: 'host', error: String(err?.message || err) }));
  hostPage.on('console', (msg) => {
    if (msg.type() === 'error') pageErrors.push({ page: 'host', error: msg.text() });
  });

  const phoneContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  phonePage = await phoneContext.newPage();
  phonePage.on('pageerror', (err) => pageErrors.push({ page: 'phone', error: String(err?.message || err) }));
  phonePage.on('console', (msg) => {
    if (msg.type() === 'error') pageErrors.push({ page: 'phone', error: msg.text() });
  });

  // 01 — plain join page on a phone before anyone signs in.
  await phonePage.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
  await settle(phonePage, 500);
  await shot('join-page', phonePage, 'The join page on a phone, before entering a room code');

  // Host console + capture socket.
  await hostPage.goto(`${BASE_URL}/host/${code}`, { waitUntil: 'domcontentloaded' });
  await hostPage.waitForSelector('.host-main', { timeout: 10000 }).catch(() => {});

  const socket = await connectRoom({ code, moderatorSession: token }, handleState, {
    onAuthError: (error) => agentLog(AGENT, `socket auth error: ${error}`),
  });

  // 02/03 — lobby with all nine players seated.
  await waitFor(() => view?.phase === 'LOBBY' && view.players.length >= 9, 30000);
  await sleep(700);
  await shot('host-lobby', hostPage, `Moderator lobby with all ${view.players.length} players seated`, {});
  const players = fs
    .readdirSync(PLAYERS_DIR)
    .filter((f) => /^\d+\.json$/.test(f))
    .map((f) => readJson(path.join(PLAYERS_DIR, f)))
    .sort((a, b) => a.index - b.index);
  const first = players[0];
  await usePlayerOnPhone(first);
  await sleep(500);
  await shot('player-lobby', phonePage, `${first.name}'s phone waiting in the lobby`, {});

  // 04/05 — dealing: follow the Seer's phone.
  await waitFor(() => view?.phase === 'DEALING', 20000);
  const seerInfo = view.players.find((p) => p.role === 'seer');
  seerId = seerInfo?.id ?? null;
  const seerFile = players.find((p) => p.playerId === seerId);
  if (!seerFile) throw new Error('Could not find the Seer among joined players');
  await usePlayerOnPhone(seerFile);
  await phonePage.waitForSelector('.role-flip', { timeout: 6000 }).catch(() => {});
  await sleep(300);
  await shot('player-role-secret', phonePage, `${seerFile.name}'s phone: the secret role card, face down`);
  const revealed = await clickReveal();
  await shot('player-role-revealed', phonePage, revealed ? `${seerFile.name} flips the card and sees the Seer role` : `${seerFile.name}'s phone during the role reveal`);
  logEvent(AGENT, 'recording.armed', { seer: seerFile.name, revealed });
  armed = true;
  // The state may have changed while we were flipping the card.
  if (view) handleState(view);

  // Safety timeout.
  const guard = setTimeout(async () => {
    agentLog(AGENT, 'capture timeout guard fired');
    await finalize();
  }, 170000);
  guard.unref();

  void socket;
}

function waitFor(predicate, timeoutMs = 20000, label = 'condition') {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for ${label}`));
      }
    }, 80);
  });
}

main().catch(async (err) => {
  agentLog(AGENT, `fatal: ${err?.stack || err}`);
  logEvent(AGENT, 'capture.fatal', { error: String(err?.message || err) });
  try {
    writeJson(SHOTS_FILE, shots);
    writeJson(TIMELINE_FILE, timeline);
  } catch {
    /* ignore */
  }
  try {
    await browser?.close();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
