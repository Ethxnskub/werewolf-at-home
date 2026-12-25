import { describe, expect, it } from 'vitest';
import { lineupWarnings, lineupsForCount, summarizeLineup } from '../src/host/lineups';

describe('lobby quick lineups', () => {
  it('builds a Classic 8 lineup from the player count', () => {
    const [classic] = lineupsForCount(8);
    expect(classic.label).toBe('Classic 8');
    expect(classic.counts).toEqual({ werewolf: 2, seer: 1, villager: 5 });
    expect(summarizeLineup(classic.counts, 'en')).toEqual(['2 Werewolves', '1 Seer', '5 Villagers']);
  });

  it('adds story roles without exceeding the player count', () => {
    const [, story] = lineupsForCount(8);
    const total = Object.values(story.counts).reduce((sum, n) => sum + n, 0);
    expect(total).toBe(8);
    expect(story.counts.werewolf).toBe(2);
    expect(story.counts.seer).toBe(1);
  });

  it('warns when no werewolves are assigned or wolves reach half the village', () => {
    expect(lineupWarnings({ seer: 1, villager: 7 }, 8, 'en')[0]).toContain('No werewolves');
    expect(lineupWarnings({ werewolf: 4, villager: 4 }, 8, 'en')[0]).toContain('nearly half');
    expect(lineupWarnings({ werewolf: 2, seer: 1, villager: 5 }, 8, 'en')).toEqual([]);
  });

  it('warns when the role total does not match the player count', () => {
    expect(lineupWarnings({ werewolf: 1, villager: 2 }, 8, 'en')[0]).toContain('3 of 8');
  });
});
