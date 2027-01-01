import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RadioCards } from '../src/components/RadioCards';
import { PlayerRoster, type RosterPlayer } from '../src/components/PlayerRoster';

const options = [
  { id: 'p1', label: 'Maya', icon: 1 },
  { id: 'p2', label: 'Leo', icon: 2 },
  { id: 'p3', label: 'Nora', icon: 3 }
];

function renderRadio(props: Partial<React.ComponentProps<typeof RadioCards>> = {}) {
  return renderToStaticMarkup(
    React.createElement(RadioCards, {
      options,
      value: [],
      onChange: () => {},
      label: 'Pick one player',
      ...props
    })
  );
}

describe('RadioCards', () => {
  it('renders a radiogroup with one radio per option and a roving tab stop', () => {
    const html = renderRadio({ value: ['p2'] });
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-label="Pick one player"');
    expect(html.match(/role="radio"/g)).toHaveLength(3);
    expect(html).toContain('aria-checked="true"');
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html.match(/tabindex="-1"/g)).toHaveLength(2);
    expect(html).toContain('nw-radio-dot');
  });

  it('uses checkbox semantics in multiple mode and keeps a closed box until checked', () => {
    const html = renderRadio({ multiple: true, value: ['p1'] });
    expect(html).toContain('role="group"');
    expect(html.match(/role="checkbox"/g)).toHaveLength(3);
    expect(html).not.toContain('role="radio"');
    expect(html).toContain('nw-radio-indicator--check');
    expect(html.match(/tabindex="0"/g)).toHaveLength(3);
  });

  it('disables every card while a choice is being sent', () => {
    const html = renderRadio({ disabled: true, value: ['p1'] });
    expect(html.match(/disabled=""/g)).toHaveLength(3);
    expect(html).not.toContain('tabindex="0"');
  });
});

const players: RosterPlayer[] = [
  { id: 'a', name: 'Maya', seatNo: 1, status: 'ready', detail: 'Card revealed and ready to start' },
  { id: 'b', name: 'Leo', seatNo: 2, status: 'online', detail: 'In the lobby, card still hidden' },
  { id: 'c', name: 'Nora', seatNo: 3, status: 'offline', detail: 'Offline' }
];

function renderRoster(list: RosterPlayer[] = players) {
  return renderToStaticMarkup(
    React.createElement(PlayerRoster, {
      players: list,
      lang: 'en',
      onMove: () => {},
      renderActions: (player) =>
        React.createElement('button', { type: 'button', 'aria-label': `Kick ${player.name}` }, 'Kick')
    })
  );
}

describe('PlayerRoster', () => {
  it('renders a status filter chip per non-empty status with counts, plus All', () => {
    const html = renderRoster();
    expect(html).toContain('aria-label="Filter players by status"');
    expect(html.match(/class="nw-roster-chip"/g)).toHaveLength(4);
    expect(html).toMatch(/aria-pressed="true"[^>]*>All<span class="nw-roster-count">3<\/span>/);
    expect(html).toContain('Ready<span class="nw-roster-count">1</span>');
    expect(html).toContain('Online<span class="nw-roster-count">1</span>');
    expect(html).toContain('Offline<span class="nw-roster-count">1</span>');
  });

  it('renders one seat card per player with status, seat number, detail and host actions', () => {
    const html = renderRoster();
    expect(html.match(/class="nw-roster-card"/g)).toHaveLength(3);
    expect(html).toContain('data-status="ready"');
    expect(html).toContain('data-status="online"');
    expect(html).toContain('data-status="offline"');
    expect(html).toContain('Seat 1');
    expect(html).toContain('In the lobby, card still hidden');
    expect(html).toContain('aria-label="Kick Maya"');
    expect(html).toContain('aria-label="Kick Nora"');
    expect(html).toContain('aria-label="Move Maya. Drag, or use the arrow keys"');
    expect(html.match(/class="nw-roster-drag"/g)).toHaveLength(3);
  });

  it('omits the detail line when a seat has no detail', () => {
    const html = renderRoster([{ id: 'a', name: 'Maya', seatNo: 1, status: 'online' }]);
    expect(html).toContain('Seat 1');
    expect(html).not.toContain('nw-roster-detail');
  });

  it('shows an empty view with a next step when nobody is seated yet', () => {
    const html = renderRoster([]);
    expect(html).toContain('nw-roster-empty');
    expect(html).toContain('No players in this view yet.');
    expect(html).toContain('Show all players');
    expect(html).not.toContain('nw-roster-card');
  });
});
