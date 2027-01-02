import * as engine from '../server/game/engine';
import { canVoteToday, choiceOf, currentStep, isTurnOver, isWolf, playerById } from '../server/game/helpers';
import type { GamePlayer, GameState } from '../server/game/types';
import { evaluateWin, winningPlayerIds } from '../server/game/win';
import { buildPlayerView } from '../server/views/player';
import { buildSpectatorView } from '../server/views/spectator';
import type { RoomRecord } from '../server/store';
import { ROLE_DEFINITIONS, roleDefinition } from '../shared/roles';
import { defaultPlayers } from './testUtils';

/** Plays whole games by random choices, and looks for states a real table could get stuck in. */

export interface Flaw {
  what: string;
  seed: number;
  /** The last things that happened. */
  trail: string[];
}

type Random = () => number;

function seeded(seed: number): Random {
  let value = (seed * 48271 + 11) % 2147483647 || 1;
  return () => (value = (value * 48271) % 2147483647) / 2147483647;
}

const room = { id: 'r', code: '123456', status: 'PLAYING', voiceOn: false, revealOnDeath: false, amuletOn: false } as RoomRecord;

function deal(random: Random, favourite: string | null): GameState {
  const size = 5 + Math.floor(random() * 11);
  const counts: Record<string, number> = {};
  const add = (key: string) => {
    if ((counts[key] ?? 0) >= roleDefinition(key)!.maxCount) return;
    counts[key] = (counts[key] ?? 0) + 1;
  };
  const total = () => Object.values(counts).reduce((sum, count) => sum + count, 0);
  add(random() < 0.85 ? 'werewolf' : 'vampire');
  if (favourite) add(favourite);
  while (total() < size) add(random() < 0.3 ? 'villager' : ROLE_DEFINITIONS[Math.floor(random() * ROLE_DEFINITIONS.length)]!.key);
  const state = engine.createDealtGame({
    gameId: 'g',
    roomId: 'r',
    roomCode: '123456',
    players: defaultPlayers(size),
    roleCounts: counts,
    settings: { revealOnDeath: random() < 0.5, amuletOn: random() < 0.5 },
  });
  // Dealt again with our own dice, so that a seed always gives the same game.
  const deck = Object.entries(counts).flatMap(([key, count]) => Array<string>(count).fill(key));
  for (const player of state.players) {
    player.role = player.originalRole = deck.splice(Math.floor(random() * deck.length), 1)[0]!;
  }
  state.cultMembers = state.players.filter(({ role }) => role === 'cult_leader').map(({ id }) => id);
  if (state.amulet) {
    const holderId = state.players[Math.floor(random() * size)]!.id;
    state.amulet = { holderId, previousHolders: [holderId], destroyed: false, attacked: false };
  }
  return state;
}

/** What is wrong with a state between two moves. */
function flawsIn(state: GameState, meddled: boolean): string[] {
  const flaws: string[] = [];
  const check = (fine: unknown, what: string) => void (fine || flaws.push(what));
  const { phase, day, night, pendingHunterShot: shot } = state;
  const nomination = day?.nomination;
  const nominee = playerById(state, nomination?.nomineeId);
  if (phase === 'VOTING') {
    check(nomination, 'voting with nobody nominated');
    if (nomination && !shot) {
      check(nomination.status === 'voting', `voting while the nomination is ${nomination.status}`);
      check(nominee?.alive, 'voting on someone who is out');
      const left = state.players.filter((player) => canVoteToday(state, player) && !nomination.votes[player.id]);
      check(left.length > 0, 'everyone has voted and the vote stays open');
    }
  }
  if (phase === 'DAY') {
    check(day, 'a day without a day');
    if (nomination) {
      check(nomination.status === 'nominated', `day with a nomination that is ${nomination.status}`);
      check(nominee?.alive, 'someone who is out stays nominated');
      check(playerById(state, nomination.nominatorId), 'nominated by someone who left');
    }
  }
  if (phase === 'NIGHT') {
    check(night && night.currentIndex < night.steps.length, 'a night with no step open');
    const step = currentStep(night);
    for (const player of state.players) {
      for (const { id } of buildPlayerView(room, state, player.id, [])!.nightPrompt?.legalTargets ?? []) check(playerById(state, id)?.alive, 'a role may choose someone who is out');
    }
    if (step && step.status === 'waiting' && !step.noteOnly && step.actorIds.length > 0) {
      check(
        !isTurnOver(state, step),
        'a role waits for players who all chose, agree or left',
      );
    }
  }
  if (phase === 'NIGHT') {
    for (const player of state.players) {
      const prompt = buildPlayerView(room, state, player.id, [])!.nightPrompt;
      if (prompt && !player.alive) check(prompt.kind === 'ghost', `the ${prompt.kind} is called although they are out`);
    }
  }
  if (phase === 'DAWN_REVIEW') {
    check(night?.resolved, 'a dawn without a night');
    check(!night?.confirmed || shot, 'a confirmed dawn that does not become a day');
  }
  if (shot) {
    const hunter = playerById(state, shot.hunterId);
    check(hunter, 'a shot by someone who left');
    check(!hunter?.alive, 'a shot by a Hunter who is alive');
  }
  const votedOut = playerById(state, state.lastVoteOut?.playerId);
  if (votedOut?.role === 'tanner' && !meddled) check(state.winner === 'tanner', 'the game goes on although the Tanner was voted out');
  if (phase === 'ENDED') {
    check(state.winner, 'ended without a winner');
    const winners = winningPlayerIds(state);
    check(winners.length > 0 || state.winner === 'draw' || meddled, `${state.winner} won, but no player did`);
    for (const player of state.players) {
      const won = winners.includes(player.id);
      if (state.winner === 'wolf' && ['minion', 'sorcerer'].includes(player.role)) check(won, `the ${player.role} loses when the wolves win`);
      // They can still win as a lover, or as one of the cult.
      const alone = !['cult', 'lovers'].includes(state.winner!);
      if (alone && player.role === 'hoodlum' && won) check(player.alive, 'a Hoodlum who is out wins');
      if (alone && !meddled && player.role === 'tanner') check(won === (player.id === votedOut?.id), won ? 'a Tanner wins without a vote' : 'a Tanner who was voted out loses');
    }
  } else if (!shot && phase !== 'DEALING' && phase !== 'DAWN_REVIEW' && !(phase === 'NIGHT' && state.round === 1) && !meddled) {
    const copy = structuredClone(state);
    check(!evaluateWin(copy), `the game goes on although ${evaluateWin(copy)?.winner} has won`);
  }
  if (!meddled && !shot && phase !== 'ENDED') {
    const silent = state.players.filter((player) => player.role === 'hunter' && !player.alive && !player.flags.hunterUsed);
    check(silent.length === 0, 'a Hunter died without a shot');
  }
  if (!meddled) {
    const days = state.log.filter((entry) => entry.type === 'day.begin').map((entry) => entry.detail.round);
    check(new Set(days).size === days.length, 'the same day began twice');
  }
  for (const id of state.lovers ?? []) {
    const other = state.lovers!.find((entry) => entry !== id);
    if (!meddled) check(playerById(state, id)?.alive === playerById(state, other)?.alive, 'one lover outlives the other');
  }
  return flaws;
}

/** What players must not be able to read from their own screen. */
function leaksIn(state: GameState): string[] {
  const leaks: string[] = [];
  const revealed = (player: GamePlayer) => state.phase === 'ENDED' || (!player.alive && state.settings.revealOnDeath);
  for (const self of state.players) {
    const view = buildPlayerView(room, state, self.id, [])!;
    if (!self.alive) continue;
    const allies = new Set(view.allies?.map(({ id }) => id));
    for (const entry of view.players) {
      const other = playerById(state, entry.id)!;
      if (other.id === self.id || revealed(other) || allies.has(other.id)) continue;
      if (entry.roleKey && other.alive) leaks.push(`a living player reads the role of a living ${other.role}`);
    }
    for (const id of allies) {
      const other = playerById(state, id)!;
      const together = (isWolf(self.role) || self.role === 'minion') && isWolf(other.role);
      if (!together && self.role !== other.role) leaks.push(`the ${self.role} is shown the ${other.role} as an ally`);
    }
    if (view.nightPrompt?.pack.length && !isWolf(self.role)) leaks.push(`the ${self.role} sees whom the pack wants`);
    if (view.nightPrompt?.packTargets.length && !['witch', 'magician'].includes(self.role)) leaks.push(`the ${self.role} sees whom the pack attacked`);
    if (view.day?.nomination && JSON.stringify(view.day.nomination).includes('"votes"')) leaks.push('players can read each other’s votes');
  }
  const watching = buildSpectatorView(room, state, [], 'pending');
  for (const entry of watching.players) {
    if (entry.roleKey && !revealed(playerById(state, entry.id)!)) leaks.push('a watcher who was not let in reads a role');
  }
  return leaks;
}

/** Whether the moderator alone can always bring the game to its next night, or its end. */
function stuck(start: GameState): string | null {
  const state = structuredClone(start);
  const { round } = state;
  let now = Date.now();
  for (let move = 0; move < 120; move += 1) {
    if (state.phase === 'ENDED' || state.round > round) return null;
    if (state.pendingHunterShot) engine.hunterShoot(state, state.pendingHunterShot.hunterId, null);
    else if (state.phase === 'DEALING') engine.beginNight(state, 1);
    else if (state.phase === 'NIGHT') engine.advanceNightStep(state);
    else if (state.phase === 'DAWN_REVIEW') engine.confirmNight(state);
    else if (!engine.tickGame(state, (now += 20 * 60_000))) engine.endDay(state);
  }
  return `the moderator cannot move on from ${start.phase}${start.pendingHunterShot ? ' with a shot open' : ''}`;
}

export function playGame(seed: number, favourite: string | null = null): { flaws: Flaw[]; state: GameState; seen: Set<string> } {
  const random = seeded(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const state = deal(random, favourite);
  const trail: string[] = [`dealt ${state.players.map(({ id, role }) => `${id}=${role}`).join(' ')}`];
  const flaws: Flaw[] = [];
  const seen = new Set<string>();
  const style = random();
  const meddling = style < 0.35 ? 0.12 : 0;
  let meddled = false;
  let now = Date.now();

  const note = (name: string, result?: { ok: boolean; error?: string }) => {
    trail.push(`${state.phase} ${state.round}: ${name}${result && !result.ok ? ` refused (${result.error})` : ''}`);
    if (result?.ok !== false) seen.add(name.split(' ')[0]!);
  };
  /** Like the server: a refused move changes nothing. */
  const attempt = (name: string, move: () => { ok: boolean; error?: string }) => {
    const before = structuredClone(state);
    const result = move();
    if (!result.ok) Object.assign(state, before);
    note(name, result);
    return result;
  };

  for (let move = 0; move < 400 && state.phase !== 'ENDED'; move += 1) {
    now += Math.floor(random() * 3000);
    const anyone = pick(state.players);
    const living = state.players.filter(({ alive }) => alive);
    if (random() < meddling && state.players.length > 3) {
      const action = pick(['kill', 'revive', 'kick', 'leave', 'role', 'kill']);
      if (action === 'kill') attempt(`kill ${anyone.id}`, () => engine.overrideKill(state, anyone.id));
      else if (action === 'kick') attempt(`kick ${anyone.id}`, () => engine.overrideKickPlayer(state, anyone.id));
      else if (action === 'leave') attempt(`leave ${anyone.id}`, () => engine.leaveGame(state, anyone.id));
      else if (action === 'revive') attempt(`revive ${anyone.id}`, () => engine.overrideRevive(state, anyone.id));
      else if (random() < 0.3) {
        const { key } = pick(ROLE_DEFINITIONS);
        attempt(`role ${anyone.id}=${key}`, () => engine.overrideSetRole(state, anyone.id, key));
      }
      meddled = true;
    } else if (state.pendingHunterShot && random() < 0.5) {
      const target = random() < 0.8 ? pick(living)?.id ?? null : null;
      const { hunterId } = state.pendingHunterShot;
      const vote = state.phase === 'VOTING' && state.day!.nomination!.status === 'voting' ? state.day!.nomination! : null;
      attempt(`shoot ${target}`, () => engine.hunterShoot(state, hunterId, target));
      const goesOn = state.phase === 'VOTING' || !playerById(state, vote?.nomineeId)?.alive || state.log.at(-1)?.type === 'vote.failed' || state.pendingHunterShot;
      if (vote && !goesOn && !['vote.result', 'vote.eliminated'].some((type) => state.log.slice(-12).some((entry) => entry.type === type)) && String(state.phase) !== 'ENDED') {
        flaws.push({ what: 'a shot swallowed the vote', seed, trail: trail.slice(-6) });
      }
    } else if (state.phase === 'DEALING') {
      engine.markPlayerReady(state, anyone.id);
      note(`ready ${anyone.id}`);
    } else if (state.phase === 'NIGHT') {
      const step = currentStep(state.night);
      const torn = step?.kind === 'pack' && !isTurnOver(state, step);
      const waiting = step?.actorIds.filter((id) => torn || !choiceOf(state.night!, step, id)) ?? [];
      if (!step || waiting.length === 0 || random() < 0.12) {
        engine.advanceNightStep(state);
        note(`next after ${step?.kind}`);
      } else {
        const actor = pick(waiting);
        const targets = Array.from({ length: 2 }, () => pick(step.legalTargets)).filter(Boolean);
        const choice =
          step.meta?.identify ? { choice: 'identify' }
          : random() < 0.1 && step.optional ? { choice: 'skip' }
          : step.kind === 'witch' || step.kind === 'magician' ? { choice: pick(['heal', 'kill', 'both', 'skip']), targetId: targets[0], healTargetId: state.night!.packTargets[0] }
          : step.kind === 'ghost' ? { text: 'look left' }
          : step.kind === 'pack' ? { targetIds: step.meta?.packDouble ? targets : targets.slice(0, 1), ...(step.meta?.alphaCanConvert && random() < 0.7 ? { choice: 'convert' } : {}) }
          : step.meta?.pickCount === 2 ? { targetIds: targets }
          : { targetId: targets[0] };
        attempt(`${step.kind} ${actor} ${JSON.stringify(choice)}`, () => engine.submitNightAction(state, actor, { kind: step.kind, ...choice } as never));
      }
    } else if (state.phase === 'DAWN_REVIEW') {
      if (random() < 0.1) attempt('deaths', () => engine.setNightDeaths(state, [pick(living).id]));
      else attempt('confirm', () => engine.confirmNight(state));
    } else if (state.phase === 'DAY') {
      const roll = random();
      const teen = state.players.find(({ role }) => role === 'teenage_werewolf');
      if (teen && roll < 0.08) attempt(`teenage ${teen.id}`, () => engine.judgeTeenageWerewolf(state, teen.id, random() < 0.5));
      else if (state.day?.nomination) attempt(`second ${anyone.id}`, () => engine.secondNomination(state, anyone.id));
      else if (roll < 0.7) attempt(`nominate ${anyone.id}`, () => engine.nominate(state, anyone.id, pick(state.players).id));
      else if (roll < 0.85) attempt(`voteEnd ${anyone.id}`, () => engine.voteToEndDay(state, anyone.id, true));
      else if (roll < 0.88) {
        engine.endDay(state);
        note('endDay');
      } else if (roll < 0.94) {
        engine.pauseDay(state, !state.day?.paused);
        note('pause');
      } else now += 400_000;
    } else if (state.phase === 'VOTING') {
      const roll = random();
      const martyr = state.players.find(({ role }) => role === 'martyr');
      if (martyr && roll < 0.1) attempt(`sacrifice ${martyr.id}`, () => engine.offerSacrifice(state, martyr.id, random() < 0.9));
      else if (roll < 0.9) attempt(`vote ${anyone.id}`, () => engine.castVote(state, anyone.id, random() < 0.75 ? 'die' : 'live'));
      else if (roll < 0.95) attempt('resolve', () => engine.resolveVote(state, {}));
      else now += 70_000;
    }

    // The server looks at the clocks once a second.
    let ticks = 0;
    while (ticks < 5 && engine.tickGame(state, now)) {
      ticks += 1;
      note('tick');
    }
    const found = [...flawsIn(state, meddled), ...(move % 4 === 0 ? leaksIn(state) : [])];
    if (ticks >= 5) found.push('the clock keeps running out');
    const dead = stuck(state);
    if (dead) found.push(dead);
    if (found.length > 0) {
      for (const what of new Set(found)) flaws.push({ what, seed, trail: trail.slice(0, 1).concat(trail.slice(-6)) });
      break;
    }
  }
  return { flaws, state, seen };
}
