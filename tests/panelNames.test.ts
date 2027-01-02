import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { chatView } from '../server/chat';
import {
  advanceNightStep,
  castVote,
  confirmNight,
  hunterShoot,
  nominate,
  offerSacrifice,
  overrideEndGame,
  overrideKickPlayer,
  resolveVote,
  secondNomination,
  setNightDeaths,
  startDay,
  submitNightAction,
  voteToEndDay,
} from '../server/game/engine';
import type { GameState } from '../server/game/types';
import type { PlayerRecord, RoomRecord } from '../server/store';
import { buildModeratorView } from '../server/views/moderator';
import { buildPlayerView } from '../server/views/player';
import { buildSpectatorView } from '../server/views/spectator';
import { Awards } from '../src/components/Awards';
import { ChatPanel } from '../src/components/Chat';
import { DeathCard } from '../src/components/DeathReveal';
import { HunterAim } from '../src/components/HunterAim';
import { everyoneIn, logEntryText } from '../src/gameLog';
import { HunterShot } from '../src/host/console/Decisions';
import { DawnReview } from '../src/host/console/DawnReview';
import { NightConsole } from '../src/host/console/NightConsole';
import { DayPanel as HostDay } from '../src/host/DayPanel';
import { DeathSummaries } from '../src/host/DeathSummaries';
import { DawnPanel } from '../src/player/DawnPanel';
import { EliminationBeat } from '../src/player/EliminationBeat';
import { DayPanel } from '../src/player/DayPanel';
import { HunterPanel } from '../src/player/HunterPanel';
import { NightPanel } from '../src/player/night/NightPanel';
import { fullNameFinder } from '../src/players';
import { tellStory } from '../src/story';
import { customGame, finishToDawn } from './testUtils';

// Whoever is named anywhere during a game is "Nick (username)", so that two with the same nickname
// cannot be mixed up. Player 3 is a guest and has no username.

const room = { id: 'room-test', code: '482913', status: 'PLAYING', timers: {} } as unknown as RoomRecord;
const send = async () => true;

const VILLAGE = ['villager', 'martyr', 'seer', 'cupid', 'werewolf', 'spellcaster', 'villager'];

function village(start: 'night1' | 'night2' = 'night2', roles = VILLAGE): GameState {
  const state = customGame(roles, { start });
  for (const player of state.players) if (player.id !== 'p3') player.username = player.id.replace('p', 'user_');
  return state;
}

const moderator = (state: GameState) => buildModeratorView(room, state, [] as PlayerRecord[], [], false);

/** What a panel says. Fails at any name without its username. */
const read = (panel: ReactElement): string => check(renderToStaticMarkup(panel).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));

function check(text: string): string {
  const bare = [...text.matchAll(/Player (\d)(?! ?\(user_\1\))/g)].filter(([, seat]) => seat !== '3');
  expect(bare.map(({ index }) => text.slice(index, index + 40))).toEqual([]);
  expect(text).not.toMatch(/Player 3 ?\(/);
  return text;
}

describe('everyone is named with their username', () => {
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

  it.each(['en', 'th'] as const)('when someone dies in daylight, and while a Hunter aims (%s)', (lang) => {
    const state = village('night2', ['villager', 'martyr', 'seer', 'hunter', 'werewolf', 'villager', 'villager', 'villager']);
    startDay(state);
    state.lovers = ['p4', 'p6'];
    nominate(state, 'p5', 'p4');
    secondNomination(state, 'p7');
    for (const voter of ['p1', 'p3', 'p5', 'p7', 'p8']) castVote(state, voter, 'die');
    resolveVote(state);
    const shot = moderator(state).pendingHunterShot!;
    expect(read(createElement(HunterShot, { shot, players: moderator(state).players, lang, send }))).toContain('Player 4 (user_4)');
    const hunter = buildPlayerView(room, state, 'p4', [])!;
    expect(read(createElement(HunterPanel, { players: hunter.players, targets: hunter.pendingHunterShot!.legalTargets, lang, send }))).toContain('Player 1 (user_1)');
    expect(read(createElement(HunterAim, { shot: buildPlayerView(room, state, 'p1', [])!.pendingHunterShot!, lang }))).toContain('Player 4 (user_4)');
    const announced = () => {
      const { voteOut, dayDeaths } = buildPlayerView(room, state, 'p1', [])!;
      return [voteOut, ...dayDeaths].flatMap((death) => (death ? [read(createElement(DeathCard, { death, lang, revealed: true }))] : []));
    };
    // Voted out, and the lover with them.
    expect(announced()[0]).toMatch(/Player 4 \(user_4\).*Player 6 \(user_6\)/);
    hunterShoot(state, 'p4', 'p1');
    expect(announced()[1]).toMatch(/Player 1 \(user_1\).*Player 4 \(user_4\)/);
    expect(read(createElement(DeathSummaries, { view: moderator(state), lang }))).toContain('Player 1 (user_1)');
  });

  it.each(['en', 'th'] as const)('when the Martyr dies for another (%s)', (lang) => {
    const state = village();
    startDay(state);
    nominate(state, 'p5', 'p4');
    secondNomination(state, 'p7');
    offerSacrifice(state, 'p2', true);
    for (const voter of ['p1', 'p3', 'p5', 'p7']) castVote(state, voter, 'die');
    resolveVote(state);
    expect(read(createElement(DeathCard, { death: buildPlayerView(room, state, 'p1', [])!.voteOut!, lang, revealed: true }))).toMatch(/Player 2 \(user_2\).*Player 4 \(user_4\)/);
  });

  it.each(['en', 'th'] as const)('in the turns of a night, and in what someone learns (%s)', (lang) => {
    const state = village('night2', ['witch', 'werewolf', 'seer', 'werewolf', 'villager', 'villager', 'villager']);
    const turn = (id: string) => read(createElement(NightPanel, { view: buildPlayerView(room, state, id, [])!, lang, send }));
    const open = (kind: string) => void (state.night!.currentIndex = state.night!.steps.findIndex((step) => step.kind === kind));
    open('pack');
    submitNightAction(state, 'p2', { kind: 'pack', targetId: 'p5' });
    expect(turn('p4').match(/Player 5 \(user_5\)/g)!.length).toBeGreaterThan(2);
    submitNightAction(state, 'p4', { kind: 'pack', targetId: 'p5' });
    advanceNightStep(state);
    open('witch');
    expect(turn('p1')).toContain('Player 5 (user_5)');
    open('seer');
    submitNightAction(state, 'p3', { kind: 'seer', targetId: 'p2' });
    expect(turn('p3')).toContain('Player 2 (user_2)');
  });

  it.each(['en', 'th'] as const)('in the log, the story and the awards, also whoever was removed (%s)', (lang) => {
    const state = village('night2', ['villager', 'bodyguard', 'seer', 'hunter', 'werewolf', 'villager', 'villager', 'villager', 'villager']);
    const act = (id: string, kind: string, choice: object) => {
      state.night!.currentIndex = state.night!.steps.findIndex((step) => step.kind === kind);
      expect(submitNightAction(state, id, { kind, ...choice }).ok).toBe(true);
    };
    act('p2', 'bodyguard', { targetId: 'p8' });
    act('p5', 'pack', { targetId: 'p8' });
    act('p3', 'seer', { targetId: 'p5' });
    finishToDawn(state);
    setNightDeaths(state, ['p9']);
    confirmNight(state);
    voteToEndDay(state, 'p6', true);
    nominate(state, 'p7', 'p4');
    secondNomination(state, 'p6');
    for (const { id, alive } of [...state.players]) if (alive) castVote(state, id, id === 'p4' ? 'live' : 'die');
    hunterShoot(state, 'p4', 'p1');
    overrideKickPlayer(state, 'p7');
    overrideEndGame(state, 'village');

    const game = buildPlayerView(room, state, 'p1', [])!;
    const log = game.game!.log!;
    const lines = log.map((entry) => check(logEntryText(entry, fullNameFinder(everyoneIn(log, game.players)), lang)));
    expect(lines.filter((line) => line.includes('Player 7 (user_7)')).length).toBeGreaterThan(2);
    expect(lines.join()).not.toMatch(/\bp\d\b/);
    const beats = tellStory(log, game.game!.allRoles, lang).flatMap((chapter) => chapter.beats);
    for (const beat of beats) check([beat.title, ...beat.notes, beat.outcome?.text, ...beat.actors.map(({ name }) => name), ...beat.targets.map(({ name }) => name)].join(' | '));
    expect(beats.some(({ notes }) => notes.join().includes('Player 7 (user_7)'))).toBe(true);
    read(createElement(Awards, { awards: game.game!.awards, lang, nameOf: fullNameFinder(game.players) }));
  });

  it('in the chat, where a watcher writes as well', () => {
    const say = (senderId: string, name: string, at: number) => ({ id: `m${at}`, channel: 'all' as const, senderId, name, text: 'Hello', at });
    const messages = { all: [say('p1', 'Player 1', 1), say('w1', 'Player 9', 2), say('p3', 'Player 3', 3), say('gone', 'Ben', 4)], wolves: [], dead: [] };
    const people = [{ id: 'p1', username: 'user_1' }, { id: 'w1', username: 'user_9' }, { id: 'p3', username: null }];
    const chat = chatView(undefined, { role: 'player', playerId: 'p2' }, messages, people);
    expect(chat.messages.map(({ username }) => username)).toEqual(['user_1', 'user_9', null, null]);
    const text = read(createElement(ChatPanel, { chat, lang: 'en', youId: 'p2', send }));
    for (const name of ['Player 1 (user_1)', 'Player 9 (user_9)', 'Player 3', 'Ben']) expect(text).toContain(name);
  });

  it.each(['en', 'th'] as const)('on the page of whoever is out, and in what the Witch reads (%s)', (lang) => {
    const state = village('night2', ['witch', 'villager', 'villager', 'villager', 'werewolf', 'villager', 'villager']);
    expect(buildPlayerView(room, state, 'p2', [])!.you).toMatchObject({ name: 'Player 2', username: 'user_2' });
    expect(read(createElement(EliminationBeat, { you: buildPlayerView(room, state, 'p2', [])!.you, lang, night: true, onDismiss: () => undefined }))).toContain('Player 2 (user_2)');

    while (state.night!.steps[state.night!.currentIndex]!.kind !== 'pack') advanceNightStep(state);
    expect(submitNightAction(state, 'p5', { kind: 'pack', targetId: 'p4' }).ok).toBe(true);
    for (let turn = 0; turn < 9 && state.night!.steps[state.night!.currentIndex]!.kind !== 'witch'; turn += 1) advanceNightStep(state);
    const view = buildPlayerView(room, state, 'p1', [])!;
    expect(read(createElement(NightPanel, { view, lang, send, onOpenRole: () => undefined } as never))).toContain('Player 4 (user_4)');
  });
});
