import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RoleSeenPanel, showsRoleSeen } from '../src/host/RoleSeenPanel';

describe('RoleSeenPanel', () => {
  it('appears from the deal until the first night ends', () => {
    expect(showsRoleSeen({ phase: 'DEALING', round: 1 })).toBe(true);
    expect(showsRoleSeen({ phase: 'NIGHT', round: 1 })).toBe(true);
    expect(showsRoleSeen({ phase: 'LOBBY', round: 0 })).toBe(false);
    expect(showsRoleSeen({ phase: 'DAWN_REVIEW', round: 1 })).toBe(false);
    expect(showsRoleSeen({ phase: 'DAY', round: 1 })).toBe(false);
    expect(showsRoleSeen({ phase: 'NIGHT', round: 2 })).toBe(false);
  });

  it('shows who has seen their card, who has not and who is offline', () => {
    const players = [
      { id: 'a', name: 'Ada', seatNo: 1, ready: true, connected: false },
      { id: 'b', name: 'Ben', seatNo: 2, ready: false, connected: true },
      { id: 'c', name: 'Cora', seatNo: 3, ready: false, connected: false },
    ];
    const html = renderToStaticMarkup(createElement(RoleSeenPanel, { players, lang: 'en' }));
    expect(html).toContain('1/3 seen');
    expect([...html.matchAll(/data-status="(\w+)"/g)].map((match) => match[1])).toEqual(['seen', 'sent', 'offline']);
    expect(renderToStaticMarkup(createElement(RoleSeenPanel, { players, lang: 'th' }))).toContain('ดูแล้ว 1/3');
    // Whom the moderator has to remind, by name.
    expect(html).toContain('2 players have not looked yet');
    expect(html).toContain('Ben, Cora');
    const all = renderToStaticMarkup(createElement(RoleSeenPanel, { players: players.map((player) => ({ ...player, ready: true })), lang: 'en' }));
    expect(all).toContain('Everyone has seen their card');
    expect(all).toContain('ring-check');
  });
});
