import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { nominate, secondNomination, startDay, tickGame } from '../server/game/engine';
import { choiceOf } from '../server/game/helpers';
import { customGame, rolePlayer } from './testUtils';

function dayState() {
  const state = customGame(['villager', 'villager', 'villager', 'werewolf', 'seer'], { start: 'night1' });
  state.phase = 'DAY';
  state.round = 1;
  startDay(state);
  return state;
}

describe('day timeouts', () => {
  it('auto-closes a nomination that is not seconded', () => {
    const state = dayState();
    const actor = rolePlayer(state, 'villager', 0);
    const nominee = rolePlayer(state, 'werewolf', 0);
    expect(nominate(state, actor.id, nominee.id).ok).toBe(true);
    expect(state.day?.nomination?.status).toBe('nominated');
    expect(state.day?.nominationDeadline).toBeGreaterThan(Date.now());

    expect(tickGame(state, Date.now() + 10_000)).toBe(false);
    expect(tickGame(state, (state.day?.nominationDeadline ?? 0) + 1)).toBe(true);
    expect(state.day?.nomination).toBeNull();
    expect(state.day?.lastVoteResult?.skipReason).toBe('not_seconded');
    expect(state.phase).toBe('DAY');
  });

  it('auto-resolves a vote when the vote timer expires', () => {
    const state = dayState();
    const actor = rolePlayer(state, 'villager', 0);
    const nominee = rolePlayer(state, 'werewolf', 0);
    const seconder = rolePlayer(state, 'villager', 1);
    expect(nominate(state, actor.id, nominee.id).ok).toBe(true);
    expect(secondNomination(state, seconder.id).ok).toBe(true);
    expect(state.day?.nomination?.status).toBe('voting');
    expect(state.day?.voteDeadline).toBeGreaterThan(Date.now());

    expect(tickGame(state, (state.day?.voteDeadline ?? 0) + 1)).toBe(true);
    expect(state.phase).not.toBe('VOTING');
    expect(state.day?.lastVoteResult).not.toBeNull();
  });

  it('closes an open nomination and ends the day when the day timer expires', () => {
    const state = dayState();
    const actor = rolePlayer(state, 'villager', 0);
    const nominee = rolePlayer(state, 'werewolf', 0);
    nominate(state, actor.id, nominee.id);
    if (state.day) state.day.timerEndsAt = Date.now() - 1;
    expect(tickGame(state, Date.now())).toBe(true);
    expect(state.phase).toBe('NIGHT');
  });
});

describe('card art', () => {
  it('has an image file for every role in the manifest', () => {
    const root = process.cwd();
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/cards/manifest.json'), 'utf8')) as {
      cards: Record<string, { file: string | null }>;
    };
    const entries = Object.entries(manifest.cards);
    expect(entries.length).toBeGreaterThanOrEqual(44);
    for (const [key, entry] of entries) {
      expect(entry.file, `missing file for ${key}`).toBeTruthy();
      const file = path.join(root, 'public', entry.file!.replace(/^\//, ''));
      expect(fs.existsSync(file), `file missing on disk for ${key}`).toBe(true);
    }
  });
});

describe('special role skills', () => {
  it('lets the ghost whisper a message on later nights after dying on night one', async () => {
    const { beginNight, confirmNight, advanceNightStep } = await import('../server/game/engine');
    const { submitNightAction } = await import('../server/game/engine');
    const { customGame, rolePlayer, finishToDawn } = await import('./testUtils');
    const state = customGame(['ghost', 'werewolf', 'seer', 'villager', 'villager', 'villager'], { start: 'night1' });
    const ghost = rolePlayer(state, 'ghost');
    const first = state.night?.steps.find((step) => step.kind === 'ghost');
    expect(first?.meta?.identify).toBe(true);
    finishToDawn(state);
    confirmNight(state);
    expect(ghost.alive).toBe(false);
    expect(state.phase).toBe('DAY');
    beginNight(state, 2);
    const later = state.night?.steps.find((step) => step.kind === 'ghost');
    expect(later?.actorIds).toContain(ghost.id);
    expect(later?.legalTargets).toEqual([]);
    state.night!.currentIndex = state.night!.steps.indexOf(later!);
    expect(submitNightAction(state, ghost.id, { kind: 'ghost', text: 'trust the baker' }).ok).toBe(true);
    expect(choiceOf(state.night!, later!, ghost.id)?.text).toBe('trust the baker');
    expect(advanceNightStep).toBeTypeOf('function');
  });

  it('wakes the Minion and Masons on the first night', async () => {
    const { customGame, rolePlayer } = await import('./testUtils');
    const state = customGame(['mason', 'mason', 'minion', 'werewolf', 'werewolf', 'villager', 'seer'], { start: 'night1' });
    const kinds = state.night?.steps.map((step) => step.kind) ?? [];
    expect(kinds).toContain('minion');
    expect(kinds).toContain('mason');
    const minionStep = state.night?.steps.find((step) => step.kind === 'minion');
    expect(minionStep?.actorIds).toEqual([rolePlayer(state, 'minion').id]);
    const masonStep = state.night!.steps.find((step) => step.kind === 'mason')!;
    expect(masonStep.actorIds).toHaveLength(2);
    expect(masonStep.meta?.identify).toBe(true);
  });

  it('lets the Witch heal and kill in the same night', async () => {
    const { submitNightAction } = await import('../server/game/engine');
    const { customGame, rolePlayer, setStep, resolveAndConfirm } = await import('./testUtils');
    const state = customGame(['witch', 'werewolf', 'villager', 'villager', 'seer'], { start: 'night2' });
    const witch = rolePlayer(state, 'witch');
    const wolf = rolePlayer(state, 'werewolf');
    const victim = rolePlayer(state, 'villager', 0);
    const target = rolePlayer(state, 'seer');
    setStep(state, 'pack');
    expect(submitNightAction(state, wolf.id, { kind: 'pack', targetId: victim.id }).ok).toBe(true);
    setStep(state, 'witch');
    expect(submitNightAction(state, witch.id, { kind: 'witch', choice: 'both', targetId: target.id }).ok).toBe(true);
    resolveAndConfirm(state);
    expect(victim.alive).toBe(true);
    expect(target.alive).toBe(false);
    expect(witch.flags.witchHealUsed).toBe(true);
    expect(witch.flags.witchKillUsed).toBe(true);
  });

  it('kills the Teenage Werewolf once when the moderator judges they did not say it', async () => {
    const { judgeTeenageWerewolf } = await import('../server/game/engine');
    const { customGame, rolePlayer } = await import('./testUtils');
    const state = customGame(['teenage_werewolf', 'werewolf', 'villager', 'villager', 'seer'], { start: 'night1' });
    state.phase = 'DAY';
    state.round = 1;
    const teen = rolePlayer(state, 'teenage_werewolf');
    expect(judgeTeenageWerewolf(state, teen.id, false).ok).toBe(true);
    expect(teen.alive).toBe(false);
    expect(judgeTeenageWerewolf(state, teen.id, false).ok).toBe(false);
  });

  it('does not count the Lone Wolf as a winner while another wolf lives', async () => {
    const { winningPlayerIds } = await import('../server/game/win');
    const { customGame, rolePlayer } = await import('./testUtils');
    const state = customGame(['lone_wolf', 'werewolf', 'villager', 'villager', 'seer'], { start: 'night1' });
    state.phase = 'ENDED';
    state.winner = 'wolf';
    state.winners = ['wolf'];
    const ids = winningPlayerIds(state);
    expect(ids).toContain(rolePlayer(state, 'werewolf').id);
    expect(ids).not.toContain(rolePlayer(state, 'lone_wolf').id);
    rolePlayer(state, 'werewolf').alive = false;
    state.winner = 'lone_wolf';
    state.winners = ['lone_wolf'];
    expect(winningPlayerIds(state)).toContain(rolePlayer(state, 'lone_wolf').id);
  });
});
