import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EventTimeline } from '../src/components/EventTimeline';
import { groupLogByRound } from '../src/gameLog';
import type { LogEntry } from '../shared/views';

const names: Record<string, string> = { p1: 'Player 1', p2: 'Player 2' };
const nameOf = (id: string) => names[id] ?? id;
const timeLabel = (at: number) => `t-${at}`;

const log: LogEntry[] = [
  { id: 'e1', at: 100, type: 'game.dealt', detail: { playerCount: 5 } },
  { id: 'e2', at: 200, type: 'night.begin', detail: { round: 1 } },
  { id: 'e3', at: 300, type: 'vote.cast', detail: { round: 1, voterId: 'p1' } },
  { id: 'e4', at: 400, type: 'player.died', detail: { round: 1, name: 'Player 2', role: 'werewolf' } },
  { id: 'e5', at: 500, type: 'game.ended', detail: { round: 1, winner: 'village' } }
];

function render(lang: 'en' | 'th' = 'en') {
  return renderToStaticMarkup(
    React.createElement(EventTimeline, {
      groups: groupLogByRound(log),
      lang,
      nameOf,
      groupTitle: (round: number) => (lang === 'th' ? `รอบที่ ${round}` : round === 0 ? 'Setup' : `Round ${round}`),
      timeLabel
    })
  );
}

describe('EventTimeline', () => {
  it('renders one rail per round group and one row per log entry with its timestamp', () => {
    const html = render();
    expect(html.match(/class="evt-rail"/g)).toHaveLength(2);
    expect(html.match(/class="evt-row /g)).toHaveLength(log.length);
    for (const entry of log) expect(html).toContain(`t-${entry.at}`);
  });

  it('splits the event text into a bold head and muted detail', () => {
    const html = render();
    expect(html).toContain('<span class="evt-head">Roles dealt</span><span class="evt-detail"> 5 players</span>');
    expect(html).toContain('<span class="evt-head">Player died</span><span class="evt-detail"> Player 2 · Werewolf</span>');
    expect(html).toContain('<span class="evt-head">Game ended</span><span class="evt-detail"> The village wins</span>');
  });

  it('assigns a tone per event type', () => {
    const html = render();
    expect(html).toContain('evt-row evt-tone-neutral');
    expect(html).toContain('evt-row evt-tone-night');
    expect(html).toContain('evt-row evt-tone-vote');
    expect(html).toContain('evt-row evt-tone-danger');
    expect(html).toContain('evt-row evt-tone-day');
  });

  it('renders round titles and event text in Thai', () => {
    const html = render('th');
    expect(html).toContain('<h4 class="evt-sep">รอบที่ 1</h4>');
    expect(html).toContain('เริ่มกลางคืน');
    expect(html).toContain('ฝ่ายชาวบ้านชนะ');
  });

  it('falls back to a neutral clock node for unknown event types', () => {
    const html = renderToStaticMarkup(
      React.createElement(EventTimeline, {
        groups: [{ round: 1, entries: [{ id: 'x', at: 10, type: 'mystery.event' }] }],
        lang: 'en',
        nameOf,
        groupTitle: () => 'Round 1',
        timeLabel
      })
    );
    expect(html).toContain('evt-row evt-tone-neutral');
    expect(html).toContain('<span class="evt-head">mystery.event</span>');
  });
});
