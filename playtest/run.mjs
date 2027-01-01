import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LOGS_DIR, OUT_DIR, PLAYERS_DIR, ensureDirs, readJson, writeJson } from './lib/common.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const BASE_URL = process.env.PLAYTEST_URL || 'http://127.0.0.1:3000';
const PLAYER_NAMES = ['Ada', 'Bram', 'Cora', 'Dax', 'Elin', 'Finn', 'Gale', 'Hana', 'Ivo'];
const TOTAL_TIMEOUT_MS = 195000;

fs.rmSync(OUT_DIR, { recursive: true, force: true });
ensureDirs();

const children = new Map();

function runAgent(name, script, args = []) {
  const logFile = path.join(LOGS_DIR, `${name}.log`);
  const logStream = fs.createWriteStream(logFile);
  const child = spawn(process.execPath, [script, ...args], {
    cwd: repoRoot,
    env: {
      ...process.env,
      PLAYTEST_URL: BASE_URL,
      PLAYTEST_MODERATOR_PASSWORD: process.env.PLAYTEST_MODERATOR_PASSWORD || process.env.MODERATOR_PASSWORD || '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.pipe(logStream);
  child.stderr.pipe(logStream);
  children.set(name, child);
  return new Promise((resolve) => {
    child.on('exit', (code, signal) => {
      logStream.end();
      children.delete(name);
      resolve({ name, code, signal });
    });
    child.on('error', (error) => {
      logStream.end();
      children.delete(name);
      resolve({ name, code: -1, error: String(error?.message || error) });
    });
  });
}

const agents = [];
agents.push(runAgent('moderator', 'playtest/agents/moderator.mjs'));
PLAYER_NAMES.forEach((name, index) => {
  agents.push(runAgent(`player-${index + 1}-${name}`, 'playtest/agents/player.mjs', ['--index', String(index), '--name', name]));
});
agents.push(runAgent('recorder', 'playtest/capture.mjs'));

let timedOut = false;
const results = await Promise.race([
  Promise.all(agents),
  new Promise((resolve) => {
    setTimeout(() => {
      timedOut = true;
      for (const child of children.values()) {
        try {
          child.kill('SIGTERM');
        } catch {
          /* ignore */
        }
      }
      resolve([{ name: 'runner', code: -1, error: 'Global timeout reached' }]);
    }, TOTAL_TIMEOUT_MS).unref();
  }),
]);

// Give the OS a moment to flush the log streams.
await new Promise((resolve) => setTimeout(resolve, 300));

const session = readJson(path.join(OUT_DIR, 'session.json'));
const result = readJson(path.join(OUT_DIR, 'result.json'));
const shots = readJson(path.join(OUT_DIR, 'screenshots.json'), []);
const timeline = readJson(path.join(OUT_DIR, 'timeline.json'), []);
const capture = readJson(path.join(OUT_DIR, 'capture.json'), null);
const events = fs.existsSync(path.join(OUT_DIR, 'events.jsonl'))
  ? fs
      .readFileSync(path.join(OUT_DIR, 'events.jsonl'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean)
  : [];
const playerResults = fs
  .readdirSync(PLAYERS_DIR)
  .filter((f) => /^\d+-result\.json$/.test(f))
  .map((f) => readJson(path.join(PLAYERS_DIR, f)))
  .sort((a, b) => a.index - b.index);

const rejected = events.filter((e) => e.type === 'action.rejected' || e.type === 'moderator.rejected');
const errors = events.filter((e) => e.type.endsWith('.error') || e.type.endsWith('.fatal') || e.type === 'moderator.timeout');
const pageErrors = capture?.pageErrors ?? [];

const flow = {
  capturedAt: new Date().toISOString(),
  baseUrl: BASE_URL,
  roomCode: session?.roomCode ?? null,
  participants: {
    moderator: 'Mara (moderator)',
    players: PLAYER_NAMES,
  },
  result,
  screenshots: shots,
  timeline,
  playerResults,
  issues: { rejected, errors, pageErrors },
  agents: results,
  timedOut,
};
writeJson(path.join(OUT_DIR, 'flow.json'), flow);

// Build the human-readable report.
function fmtTime(iso) {
  return iso ? iso.slice(11, 19) : '';
}

function agentSummary(eventsList) {
  const byAgent = new Map();
  for (const e of eventsList) {
    if (e.agent === 'recorder') continue;
    if (!byAgent.has(e.agent)) byAgent.set(e.agent, { actions: 0, rejected: 0, notes: [] });
    const entry = byAgent.get(e.agent);
    if (e.type === 'action.ok' || e.type === 'moderator.action') entry.actions += 1;
    if (e.type === 'action.rejected' || e.type === 'moderator.rejected') entry.rejected += 1;
    if (['role.dealt', 'joined', 'room.created', 'game.ended'].includes(e.type)) entry.notes.push(e.type);
  }
  return [...byAgent.entries()];
}

const lines = [];
lines.push('# Moonlit Village — captured playtest flow');
lines.push('');
lines.push(`- Captured: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`);
lines.push(`- App: ${BASE_URL} (live preview server)`);
lines.push(`- Swarm: 10 simulated participants — 1 moderator + 9 players — each running as its own process against the real HTTP + Socket.IO API`);
lines.push(`- Room: \`${session?.roomCode ?? 'unknown'}\``);
if (result) {
  lines.push(`- Outcome: **${result.winner} wins** after round ${result.rounds} — ${result.endedReasonEn || result.endedReason}`);
}
lines.push('');

if (result) {
  lines.push('## Players and roles');
  lines.push('');
  lines.push('| Seat | Player | Role | Fate |');
  lines.push('| --- | --- | --- | --- |');
  for (const p of [...result.players].sort((a, b) => a.seatNo - b.seatNo)) {
    lines.push(`| ${p.seatNo} | ${p.name} | ${p.roleNameEn || p.role} | ${p.alive ? 'alive' : 'dead'} |`);
  }
  lines.push('');
}

lines.push('## Captured screens');
lines.push('');
if (shots.length === 0) {
  lines.push('_No screenshots were captured._');
  lines.push('');
}
for (const s of shots) {
  lines.push(`### ${String(s.n).padStart(2, '0')}. ${s.caption}`);
  lines.push('');
  lines.push(`![${s.caption}](${s.file})`);
  lines.push('');
  lines.push(`_${fmtTime(s.at)} UTC — ${s.file}_`);
  lines.push('');
}

lines.push('## What happened, step by step');
lines.push('');
const actionsLog = events.filter((e) => e.type === 'action.ok' || e.type === 'phase.change' || e.type === 'night.step' || e.type === 'game.ended');
let lastPhaseLine = '';
for (const e of actionsLog) {
  if (e.agent === 'recorder') continue;
  if (e.type === 'phase.change') {
    const line = `- **${fmtTime(e.t)}** — phase: ${e.phase}${e.round ? ` (round ${e.round})` : ''}${e.players != null ? `, ${e.players} alive` : ''}`;
    if (line !== lastPhaseLine) {
      lines.push(line);
      lastPhaseLine = line;
    }
  } else if (e.type === 'night.step') {
    if (e.submittedCount === 0) lines.push(`  - night step: ${e.label} (${e.actorCount} actor${e.actorCount === 1 ? '' : 's'})`);
  } else if (e.type === 'action.ok') {
    let detail = '';
    if (e.event === 'player.ready') detail = 'opened role card and readied up';
    else if (e.event === 'night.action') detail = `night action ${JSON.stringify(e.payload)}`;
    else if (e.event === 'nomination.make') detail = `nominated ${e.payload?.nomineeId}`;
    else if (e.event === 'nomination.second') detail = 'seconded the nomination';
    else if (e.event === 'vote.cast') detail = `voted ${e.payload?.choice}`;
    else detail = `${e.event} ${JSON.stringify(e.payload ?? {})}`;
    if (e.event !== 'player.ready') lines.push(`  - ${e.agent}: ${detail}`);
  } else if (e.type === 'game.ended') {
    lines.push(`- **${fmtTime(e.t)}** — game ended: ${e.winner} wins (${e.endedReasonEn})`);
  }
}
lines.push('');

lines.push('## Participant check');
lines.push('');
lines.push('| Process | Exit |');
lines.push('| --- | --- |');
for (const r of results) {
  lines.push(`| ${r.name} | ${r.code === 0 ? 'ok' : `exit ${r.code}${r.error ? ` — ${r.error}` : ''}`} |`);
}
lines.push('');
lines.push('### Action summary');
lines.push('');
for (const [agent, stats] of agentSummary(events)) {
  lines.push(`- \`${agent}\`: ${stats.actions} accepted action${stats.actions === 1 ? '' : 's'}, ${stats.rejected} rejected`);
}
lines.push('');

if (rejected.length || errors.length || pageErrors.length) {
  lines.push('### Issues noticed during the run');
  lines.push('');
  for (const e of rejected) lines.push(`- Rejected action from ${e.agent}: \`${e.event}\` ${JSON.stringify(e.payload)} → ${e.error}`);
  for (const e of errors) lines.push(`- Agent error (${e.agent}): ${e.error || e.type}`);
  for (const e of pageErrors) lines.push(`- Browser console/page error on ${e.page}: ${e.error}`);
  lines.push('');
} else {
  lines.push('_No rejected actions, agent errors or browser console errors were recorded during the run._');
  lines.push('');
}

fs.writeFileSync(path.join(here, 'flow.md'), lines.join('\n'));

console.log(JSON.stringify({
  roomCode: session?.roomCode ?? null,
  winner: result?.winner ?? null,
  endedReasonEn: result?.endedReasonEn ?? null,
  rounds: result?.rounds ?? null,
  screenshots: shots.map((s) => s.file),
  agents: results.map((r) => ({ name: r.name, code: r.code })),
  rejected: rejected.length,
  errors: errors.length,
  pageErrors: pageErrors.length,
  timedOut,
}, null, 2));

const ok =
  !timedOut &&
  Boolean(result) &&
  shots.length > 0 &&
  results.every((r) => r.name === 'runner' || r.code === 0 || r.name === 'moderator' || r.name.startsWith('player-'));
process.exit(ok ? 0 : 1);
