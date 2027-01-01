import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { advanceNightStep, nominate, resolveVote, secondNomination, setNightDeaths, startDay, submitNightAction, voteToEndDay } from '../server/game/engine';
import type { GameState } from '../server/game/types';
import type { PlayerRecord, RoomRecord } from '../server/store';
import { buildModeratorView } from '../server/views/moderator';
import { buildPlayerView } from '../server/views/player';
import { buildSpectatorView } from '../server/views/spectator';
import { DawnReview } from '../src/host/console/DawnReview';
import { NightConsole } from '../src/host/console/NightConsole';
import { DayPanel as HostDay } from '../src/host/DayPanel';
import { DawnPanel } from '../src/player/DawnPanel';
import { DayPanel } from '../src/player/DayPanel';
import { customGame, finishToDawn } from './testUtils';

// Whoever is named in these panels is "Nick (username)", so that two with the same nickname
// cannot be mixed up. Player 3 is a guest and has no username.

const room = { id: 'room-test', code: '482913', status: 'PLAYING', timers: {} } as unknown as RoomRecord;
const send = async () => true;

function village(start: 'night1' | 'night2' = 'night2'): GameState {
  const state = customGame(['villager', 'martyr', 'seer', 'cupid', 'werewolf', 'spellcaster', 'villager'], { start });
  for (const player of state.players) if (player.id !== 'p3') player.username = player.id.replace('p', 'user_');
  return state;
}

const moderator = (state: GameState) => buildModeratorView(room, state, [] as PlayerRecord[], [], false);

/** What a panel says, and how often it names someone. Fails at any name without its username. */
function read(panel: ReactElement): string {
  const text = renderToStaticMarkup(panel).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const bare = [...text.matchAll(/Player (\d)(?! ?\(user_\1\))/g)].filter(([, seat]) => seat !== '3');
  expect(bare.map(({ index }) => text.slice(index, index + 40))).toEqual([]);
  expect(text).not.toMatch(/Player 3 ?\(/);
  return text;
}

describe('the names in the panels of a day and a night', () => {
  it.each(['en', 'th'] as const)('a nomination and its vote name everyone with their username (%s)', (lang) => {
    const state = village();
    startDay(state);
    voteToEndDay(state, 'p4', true);
    const player = (id: string) => read(createElement(DayPanel, { view: buildPlayerView(room, state, id, [])!, lang, send }));
    const host = () => read(createElement(HostDay, { view: moderator(state), day: moderator(state).day!, lang, send }));
    expect(player('p2')).toContain('Player 7 (user_7)');
    expect(host()).toContain('Player 4 (user_4)');

    expect(nominate(state, 'p4', 'p1').ok).toBe(true);
    for (const said of [player('p2'), host()]) for (const seat of [1, 4]) expect(said).toContain(`Player ${seat} (user_${seat})`);
    expect(secondNomination(state, 'p5').ok).toBe(true);
    // The Martyr is also asked whether to die in their place.
    expect(player('p2').match(/Player 1 \(user_1\)/g)).toHaveLength(4);
    // Everyone who can vote is listed, and the guest only has a nickname.
    for (const seat of [1, 2, 4, 5, 6, 7]) expect(host()).toContain(`Player ${seat} (user_${seat})`);
    expect(host()).toContain('Player 3');
    const { nomination } = buildSpectatorView(room, state, [], 'pending').day!;
    expect(nomination).toMatchObject({ nomineeId: 'p1', nominatorId: 'p4', seconderId: 'p5' });

    for (const voter of ['p2', 'p4', 'p5', 'p6', 'p7']) state.day!.nomination!.votes[voter] = 'die';
    resolveVote(state);
    expect(state.day?.lastVoteResult ?? state.lastVoteOut).toBeTruthy();
  });

  it.each(['en', 'th'] as const)('so does the review of a night (%s)', (lang) => {
    const state = village('night1');
    const step = state.night!.steps.findIndex(({ kind }) => kind === 'cupid');
    state.night!.currentIndex = step;
    expect(submitNightAction(state, 'p4', { kind: 'cupid', targetIds: ['p1', 'p7'] }).ok).toBe(true);
    advanceNightStep(state);
    const night = () => read(createElement(NightConsole, { view: moderator(state), night: moderator(state).night!, lang, send }));
    // Both of the lovers, and not only the first.
    expect(night()).toContain('Player 1 (user_1), Player 7 (user_7)');

    finishToDawn(state);
    setNightDeaths(state, ['p6', 'p3']);
    state.players[1]!.flags.silencedRound = state.round;
    const view = moderator(state);
    const review = read(createElement(DawnReview, { night: view.night!, saved: ['p6', 'p3'], dawn: view.dawn, players: view.players, lang, send }));
    expect(review).toMatch(/Player 6 \(user_6\) +· /);
    expect(review).toContain('Player 2 (user_2)');
    expect(night()).toContain('Player 4 (user_4)');
    expect(read(createElement(DawnPanel, { view: buildPlayerView(room, state, 'p1', [])!, lang }))).toContain('Player 6 (user_6)');
  });
});
