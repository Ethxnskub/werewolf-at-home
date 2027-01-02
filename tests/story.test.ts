import { describe, expect, it } from 'vitest';
import {
  advanceNightStep,
  castVote,
  confirmNight,
  endDay,
  hunterShoot,
  nominate,
  overrideEndGame,
  overrideKill,
  overrideRevive,
  secondNomination,
  setNightDeaths,
  submitNightAction,
} from '../server/game/engine';
import type { GameState } from '../server/game/types';
import { buildGameOver } from '../server/views/common';
import { tellStory, type StoryBeat } from '../src/story';
import { customGame, resolveAndConfirm, rolePlayer, setStep } from './testUtils';

const V = 'villager';

function act(state: GameState, role: string, action: Record<string, unknown>): void {
  const actor = rolePlayer(state, role);
  setStep(state, role === 'werewolf' ? 'pack' : role);
  expect(submitNightAction(state, actor.id, { kind: role, ...action })).toEqual({ ok: true });
}

function vote(state: GameState, by: string, nomineeId: string, second: string, against: string[]): void {
  expect(nominate(state, by, nomineeId).ok).toBe(true);
  expect(secondNomination(state, second).ok).toBe(true);
  for (const { id, alive } of [...state.players]) if (alive) castVote(state, id, against.includes(id) ? 'die' : 'live');
}

/** One line for each beat: "title | actors > targets | outcome | notes". */
function line({ title, actors, targets, outcome, notes }: StoryBeat): string {
  const names = (people: StoryBeat['actors']) => people.map(({ name, roleKey }) => `${name.replace('Player ', '')}:${roleKey}`).join('+');
  return [title, `${names(actors)}>${names(targets)}`, outcome?.text, ...notes].filter((part) => part && part !== '>').join(' | ');
}

function story(state: GameState, lang: 'en' | 'th' = 'en') {
  if (state.phase !== 'ENDED') overrideEndGame(state, 'draw');
  const game = buildGameOver(state)!;
  return tellStory(game.log!, game.allRoles, lang).map(({ time, round, beats }) => ({ when: `${time} ${round}`, beats: beats.map(line) }));
}

describe('the story of a game', () => {
  it('tells each night with what came of it, and each vote with who wanted what', () => {
    const state = customGame(['werewolf', 'werewolf', 'bodyguard', 'seer', V, V, V, V], { start: 'night2' });
    act(state, 'bodyguard', { targetId: 'p5' });
    setStep(state, 'pack');
    submitNightAction(state, 'p1', { kind: 'pack', targetId: 'p5' });
    submitNightAction(state, 'p2', { kind: 'pack', targetId: 'p5' });
    act(state, 'seer', { targetId: 'p1' });
    resolveAndConfirm(state);
    vote(state, 'p4', 'p1', 'p3', ['p3', 'p4', 'p5', 'p6', 'p7']);
    endDay(state);
    const [night, day, unfinished] = story(state).slice(-3);
    expect(night).toEqual({
      when: 'night 2',
      beats: [
        'Bodyguard protects | 3:bodyguard>5:villager',
        'The pack attacks | 1:werewolf+2:werewolf>5:villager | saved by the Bodyguard',
        'Seer checks | 4:seer>1:werewolf | Werewolf',
        'Nobody died that night',
      ],
    });
    expect(day).toEqual({
      when: 'day 2',
      beats: [
        'The village votes on Player 1 | >1:werewolf | voted out | Nominated by Player 4, seconded by Player 3 | 5 to banish: Player 3, Player 4, Player 5, Player 6, Player 7 | 3 to keep: Player 1, Player 2, Player 8',
      ],
    });
    expect(unfinished).toEqual({ when: 'night 3', beats: ['Nobody wins'] });
  });

  it('names every death once, with the reason, also of those whom another death drags along', () => {
    const state = customGame(['werewolf', 'hunter', 'witch', V, V, V, V, V], { start: 'night2' });
    state.lovers = ['p4', 'p5'];
    act(state, 'werewolf', { targetId: 'p4' });
    act(state, 'witch', { choice: 'kill', targetId: 'p2' });
    resolveAndConfirm(state);
    hunterShoot(state, 'p2', 'p6');
    const [night] = story(state).slice(-2);
    expect(night!.beats).toEqual([
      'The pack attacks | 1:werewolf>4:villager | did not live to see the morning',
      'Witch poisons | 3:witch>2:hunter | did not live to see the morning',
      'Player 5 dies | 4:villager>5:villager | died of a broken heart',
      'Player 6 dies | 2:hunter>6:villager | shot by the Hunter',
    ]);
  });

  it('keeps the card someone had at the time, and tells when it became another', () => {
    const state = customGame(['werewolf', 'cursed', 'seer', 'apprentice_seer', V, V, V], { start: 'night2' });
    act(state, 'werewolf', { targetId: 'p2' });
    resolveAndConfirm(state);
    vote(state, 'p6', 'p2', 'p7', []);
    vote(state, 'p5', 'p3', 'p6', ['p5', 'p6', 'p7', 'p2']);
    const [night, day] = story(state).slice(-3);
    expect(night!.beats[0]).toBe('The pack attacks | 1:werewolf>2:cursed | joined the attackers instead');
    expect(day!.beats.map((beat) => beat.split(' | ').slice(0, 3).join(' | '))).toEqual([
      'The village votes on Player 2 | >2:werewolf | stays in the village',
      'The village votes on Player 3 | >3:seer | voted out',
      'Player 4 becomes another | 4:apprentice_seer>4:seer | now the Seer',
    ]);
  });

  it('tells when the moderator spares someone or adds a death', () => {
    const state = customGame(['werewolf', V, V, V, V], { start: 'night2' });
    act(state, 'werewolf', { targetId: 'p2' });
    while (state.phase === 'NIGHT') advanceNightStep(state);
    setNightDeaths(state, ['p3']);
    confirmNight(state);
    expect(story(state).at(-2)!.beats).toEqual([
      'The pack attacks | 1:werewolf>2:villager | spared by the moderator',
      'Player 3 dies | >3:villager | did not live to see the morning',
    ]);
  });

  it('tells both deaths of someone who was brought back and attacked in the same night', () => {
    const state = customGame(['werewolf', V, V, V, V, V], { start: 'night2' });
    act(state, 'werewolf', { targetId: 'p2' });
    overrideKill(state, 'p2');
    overrideRevive(state, 'p2');
    const spared = structuredClone(state);
    resolveAndConfirm(state);
    expect(story(state).at(-2)!.beats).toEqual([
      'The pack attacks | 1:werewolf>2:villager | did not live to see the morning',
      'Player 2 dies | >2:villager | removed by the moderator',
      'Player 2 is back in the game | >2:villager',
    ]);

    // Their first death was before the attack, so it is not what came of it.
    while (spared.phase === 'NIGHT') advanceNightStep(spared);
    setNightDeaths(spared, []);
    confirmNight(spared);
    expect(story(spared).at(-2)!.beats).toEqual([
      'The pack attacks | 1:werewolf>2:villager | spared by the moderator',
      'Player 2 dies | >2:villager | removed by the moderator',
      'Player 2 is back in the game | >2:villager',
    ]);
  });

  it('tells a quiet day, and everything in Thai', () => {
    const state = customGame(['werewolf', 'witch', V, V, V, V], { start: 'night2' });
    act(state, 'werewolf', { targetId: 'p3' });
    act(state, 'witch', { choice: 'heal' });
    resolveAndConfirm(state);
    endDay(state);
    const chapters = story(state, 'th').slice(-3);
    expect(chapters[0]!.beats).toEqual([
      'ฝูงหมาป่าโจมตี | 1:werewolf>3:villager | แม่มดช่วยไว้',
      'แม่มดช่วยชีวิต | 2:witch>3:villager',
      'คืนนั้นไม่มีใครเสียชีวิต',
    ]);
    expect(chapters[1]!.beats).toEqual(['ไม่มีใครถูกเสนอชื่อ']);
  });
});
