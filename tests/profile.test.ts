import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildProfile } from '../server/store/results';
import { ticksFor } from '../src/sound';
import { awaitedText } from '../src/player/nudge';
import type { PlayerView } from '../src/api';
import { TimerSettings } from '../src/host/TimerSettings';

type Games = Parameters<typeof buildProfile>[0];

describe('how an account plays', () => {
  const game = (endedAt: number, roleKey: string, won: boolean, accountId = 'me'): Games[number] => ({
    id: String(endedAt),
    endedAt,
    winner: null,
    rounds: 3,
    awards: [],
    players: [
      { name: 'Ada', accountId, roleKey, won, survived: true },
      { name: 'Ben', accountId: 'ben', roleKey: 'werewolf', won: !won, survived: true }
    ]
  });

  it('counts each side on its own, whatever order the games come in', () => {
    const games = [game(5, 'seer', true), game(1, 'seer', true), game(2, 'werewolf', true), game(3, 'tanner', false), game(4, 'villager', true), game(6, 'vampire', true), game(7, 'seer', false, 'someone')];
    expect(buildProfile(games, 'me')).toEqual({
      sides: { village: { games: 3, wins: 3 }, wolf: { games: 1, wins: 1 }, solo: { games: 2, wins: 1 } },
      topRole: { roleKey: 'seer', games: 2 },
      streak: 3,
      bestStreak: 3
    });
    expect(buildProfile([...games, game(8, 'minion', false)], 'me')).toMatchObject({ sides: { wolf: { games: 2, wins: 1 } }, streak: 0, bestStreak: 3 });
    expect(buildProfile(games, 'nobody')).toBeNull();
    // A Seer who was bitten played for the wolves, but it was the Seer's card they were dealt.
    const bitten = game(9, 'werewolf', true);
    bitten.players[0]!.dealt = 'seer';
    expect(buildProfile([...games, bitten], 'me')).toMatchObject({ sides: { wolf: { games: 2, wins: 2 } }, topRole: { roleKey: 'seer', games: 3 } });
  });
});

describe('the last ten seconds', () => {
  it('tick on each second that is still to come', () => {
    expect(ticksFor(60_000).map(({ second, wait }) => [second, wait])).toEqual(Array.from({ length: 10 }, (_, index) => [10 - index, 50_000 + index * 1000]));
    expect(ticksFor(3500)).toEqual([{ second: 3, wait: 500 }, { second: 2, wait: 1500 }, { second: 1, wait: 2500 }]);
    expect(ticksFor(0)).toEqual([]);
    expect(ticksFor(null)).toEqual([]);
  });
});

describe('a reminder', () => {
  const view = (over: object) => ({ phase: 'DAY', round: 2, you: { ready: true }, nightPrompt: null, day: null, pendingHunterShot: null, ...over }) as unknown as PlayerView;
  const voting = { canVoteLive: true, canVoteDie: true, nomination: { myVote: null } };

  it('says what everyone waits for, and nothing once it is done', () => {
    expect(awaitedText(view({ phase: 'VOTING', day: voting }), 'en')).toBe('You have not voted yet.');
    expect(awaitedText(view({ phase: 'VOTING', day: { ...voting, nomination: { myVote: 'die' } } }), 'en')).toBeNull();
    expect(awaitedText(view({ phase: 'DEALING', you: { ready: false } }), 'en')).toBe('Look at your role card.');
    expect(awaitedText(view({ phase: 'NIGHT', nightPrompt: { submitted: false } }), 'en')).toBe('It is your turn. Make your choice.');
    expect(awaitedText(view({ phase: 'NIGHT', nightPrompt: { submitted: true } }), 'en')).toBeNull();
    // Whoever is asleep is told nothing, and a Hunter comes before everything else.
    expect(awaitedText(view({ phase: 'NIGHT' }), 'en')).toBeNull();
    expect(awaitedText(view({ phase: 'VOTING', day: voting, pendingHunterShot: { canShoot: false } }), 'en')).toBeNull();
    expect(awaitedText(view({ pendingHunterShot: { canShoot: true } }), 'th')).toBe('ยิงนัดสุดท้ายของคุณ');
  });
});

describe('the time for a turn at night', () => {
  const show = (auto: boolean) =>
    renderToStaticMarkup(createElement(TimerSettings, { settings: { revealOnDeath: true, amuletOn: false, auto, timers: { day: 600, nomination: 45, vote: 60, turn: 90, away: 180 } }, lang: 'en', send: async () => true }));
  it('can only be chosen where nobody runs the night', () => {
    expect(show(true)).toContain('Turn at night');
    expect(show(true)).toContain('1 min 30 sec');
    expect(show(false)).not.toContain('Turn at night');
  });
});
