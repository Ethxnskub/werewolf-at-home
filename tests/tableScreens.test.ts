import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ModeratorNightActionView } from '../shared/views';
import type { ModeratorView, PlayerView } from '../src/api';
import { ActionMenu } from '../src/components/ActionMenu';
import { CodeInput } from '../src/components/CodeInput';
import { FilterChips } from '../src/components/FilterChips';
import { LineupBar } from '../src/components/LineupBar';
import { ForbiddenPage, NotFoundPage } from '../src/components/StatusPage';
import { StatusPanel } from '../src/components/StatusPanel';
import { GoneScreen } from '../src/room/RoomStatus';
import { TabBar } from '../src/components/TabBar';
import { LangToggle } from '../src/components/ui';
import { VoteBars } from '../src/components/VoteBars';
import { nightActionText } from '../src/host/nightText';
import { PhaseTrack } from '../src/host/PhaseTrack';
import { RoleSetup } from '../src/host/RoleSetup';
import { TimerSettings } from '../src/host/TimerSettings';
import { Results } from '../src/player/Results';
import { VillageRoster } from '../src/player/VillageRoster';

describe('room code field', () => {
  const render = (value: string, invalid = false) =>
    renderToStaticMarkup(createElement(CodeInput, { id: 'room-code', length: 6, value, invalid, onChange: () => {} }));

  it('keeps one real numeric field behind the cells', () => {
    const html = render('482');
    expect(html.match(/<input/g)).toHaveLength(1);
    expect(html).toContain('id="room-code"');
    expect(html).toContain('inputMode="numeric"');
    expect(html.match(/class="code-cell"/g)).toHaveLength(6);
    expect(html.match(/data-filled="true"/g)).toHaveLength(3);
  });

  it('marks a refused code for assistive tech', () => {
    expect(render('', true)).toContain('aria-invalid="true"');
    expect(render('')).not.toContain('aria-invalid');
  });
});

describe('phase track', () => {
  it('points at the current phase and stays out of the lobby', () => {
    const html = renderToStaticMarkup(createElement(PhaseTrack, { phase: 'DAY', round: 2, lang: 'en' }));
    expect(html).toContain('Round 2');
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html.match(/data-done="true"/g)).toHaveLength(2);
    expect(renderToStaticMarkup(createElement(PhaseTrack, { phase: 'LOBBY', round: 0, lang: 'en' }))).toBe('');
  });
});

describe('night action text', () => {
  const nameOf = (id: string) => ({ a: 'Ada', b: 'Bram', c: 'Cora' })[id] ?? id;
  const action = (over: Partial<ModeratorNightActionView>): ModeratorNightActionView => ({
    actorId: 'a',
    actorName: 'Ada',
    targetId: null,
    targetIds: [],
    targetName: null,
    ...over
  });

  it('reads as a sentence instead of raw engine values', () => {
    expect(nightActionText(action({ choice: 'identify' }), nameOf, 'en')).toBe('Ada saw the pack');
    expect(nightActionText(action({ choice: 'skip' }), nameOf, 'en')).toBe('Ada did nothing');
    expect(nightActionText(action({ choice: 'heal', targetId: 'b', targetName: 'Bram' }), nameOf, 'en')).toBe(
      'Ada healed → Bram'
    );
    expect(nightActionText(action({ targetIds: ['b', 'c'] }), nameOf, 'en')).toBe('Ada → Bram, Cora');
    expect(nightActionText(action({ text: 'beware' }), nameOf, 'en')).toBe('Ada did nothing · “beware”');
  });
});

describe('village roster', () => {
  const view = (phase: string) =>
    ({
      phase,
      you: { id: 'a' },
      players: [
        { id: 'b', name: 'Bram', seatNo: 2, connected: true, alive: true },
        { id: 'a', name: 'Ada', seatNo: 1, connected: true, alive: true },
        { id: 'c', name: 'Cora', seatNo: 3, connected: true, alive: false, roleNameEn: 'Seer', roleNameTh: 'ผู้หยั่งรู้' }
      ],
      dawn: { deaths: [{ id: 'b', name: 'Bram', seatNo: 2, roleNameEn: 'Witch', roleNameTh: 'แม่มด' }] }
    }) as unknown as PlayerView;
  const render = (phase: string) =>
    renderToStaticMarkup(createElement(VillageRoster, { ...view(phase), youId: 'a', lang: 'en' }));

  it('counts the living and names the roles of the dead', () => {
    const html = render('DAY');
    expect(html).toContain('2 of 3 alive');
    expect(html).toContain('Seer');
    expect(html).not.toContain('Witch');
    expect(html.indexOf('Ada')).toBeLessThan(html.indexOf('Bram'));
  });

  it('agrees with the dawn announcement before the moderator confirms it', () => {
    const html = render('DAWN_REVIEW');
    expect(html).toContain('1 of 3 alive');
    expect(html).toContain('Witch');
  });
});

describe('lineup bar', () => {
  const render = (counts: Record<string, number>, seats: number) =>
    renderToStaticMarkup(createElement(LineupBar, { counts, seats, lang: 'en' }));

  it('gives every seat a mark and names what is still open', () => {
    const html = render({ werewolf: 2, seer: 1 }, 5);
    expect(html.match(/<span data-team="wolf"/g)).toHaveLength(2);
    expect(html.match(/<span data-team="village"/g)).toHaveLength(1);
    expect(html.match(/<span data-team="open"/g)).toHaveLength(2);
    expect(html).toContain('Open <strong>2</strong>');
  });

  it('marks roles that have no seat', () => {
    const html = render({ werewolf: 2, villager: 5 }, 5);
    expect(html.match(/data-extra="true"/g)).toHaveLength(2);
    expect(html).toContain('Too many <strong>2</strong>');
    expect(html).not.toContain('Open');
  });

  it('stays out of an empty room', () => {
    expect(render({}, 0)).toBe('');
  });
});

describe('role setup status', () => {
  const render = (seats: number, roleCounts: Record<string, number>) => {
    const players = Array.from({ length: seats }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
    const view = { players, roleCounts, settings: {} } as unknown as ModeratorView;
    return renderToStaticMarkup(createElement(RoleSetup, { view, lang: 'en', send: async () => true }));
  };

  it('speaks up only while there is something to do', () => {
    expect(render(5, { werewolf: 1, seer: 1, villager: 1 })).toContain('Pick 2 more roles');
    const ready = render(5, { werewolf: 1, seer: 1, villager: 3 });
    expect(ready).toContain('data-state="ready"');
    expect(ready).toMatch(/class="role-setup-line" hidden=""><span role="status"><\/span>/);
  });

  it('centres the note of an empty room', () => {
    const html = render(0, {});
    expect(html).toContain('data-state="empty"');
    expect(html).toContain('Seats appear here as players join.');
  });
});

describe('timer settings', () => {
  it('sizes each box by the time it shows', () => {
    const settings = { revealOnDeath: true, amuletOn: false, timers: { day: 600, nomination: 90, vote: 60, turn: 60, away: 180 } };
    const html = renderToStaticMarkup(createElement(TimerSettings, { settings, lang: 'en', send: async () => true }));
    expect([...html.matchAll(/class="timer-value"[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual([
      '10 min',
      '1 min 30 sec',
      '1 min',
      '3 min'
    ]);
  });
});

describe('status pages', () => {
  const page = (props: object) => renderToStaticMarkup(createElement(ForbiddenPage, { lang: 'en', onHome: () => {}, reason: 'spectator', ...props }));

  it('make the one way out the main button, unless there is something better to do', () => {
    expect(page({})).toMatch(/btn-primary"[^>]*>Go to the join page/);
    expect(page({ reason: 'host', action: 'form' })).toMatch(/btn-ghost"[^>]*>Go to the join page/);
    const missing = renderToStaticMarkup(createElement(NotFoundPage, { lang: 'en', onHome: () => {} }));
    expect(missing.match(/Go to the join page/g)).toHaveLength(1);
  });

  it('all look the same: the languages at the top, then the room with a space before its number', () => {
    const shown = (component: unknown, props: object) => renderToStaticMarkup(createElement(component as never, { lang: 'en', setLang: () => {}, onHome: () => {}, onLeave: () => {}, ...props } as never));
    const gone = { code: '245381', icon: 'users', title: 'You are no longer in this seat', action: 'Join again', children: 'Your seat was opened on another phone.' };
    const pages = [
      shown(GoneScreen, gone),
      shown(NotFoundPage, { code: '245381' }),
      shown(ForbiddenPage, { reason: 'spectator', room: '245381' }),
      shown(StatusPanel, { icon: 'eye', isBusy: true, room: '245381', title: 'Looking for the room' })
    ];
    for (const html of pages) {
      expect(html.indexOf('aria-label="Language"')).toBeGreaterThan(0);
      expect(html.indexOf('aria-label="Language"')).toBeLessThan(html.indexOf('<h1>'));
      expect(html).toMatch(/Room 245381</);
    }
    // Numbers such as 404 say nothing to a player.
    for (const html of pages) expect(html).not.toMatch(/40[34]/);
    expect(shown(NotFoundPage, { lang: 'th', code: '245381' })).toContain('>ห้อง 245381<');
  });
});

describe('vote bars', () => {
  it('add up to a whole once everyone has voted', () => {
    const show = (live: number, die: number, total: number) =>
      [...renderToStaticMarkup(createElement(VoteBars, { live, die, total, lang: 'en' })).matchAll(/(\d+)%<\/span>/g)].map(([, pct]) => Number(pct));
    expect(show(1, 7, 8)).toEqual([13, 87]);
    expect(show(3, 5, 8)).toEqual([38, 62]);
    expect(show(0, 0, 8)).toEqual([0, 0]);
    expect(show(1, 1, 8)).toEqual([13, 13]);
  });

  it('leaves the counts to the bars and only adds the turnout', () => {
    const props = { live: 1, die: 5, total: 9, voted: { count: 6, of: 9 } };
    const html = renderToStaticMarkup(createElement(VoteBars, { ...props, lang: 'en' }));
    expect(html).toContain('6 of 9 voted');
    expect(html).not.toContain('Live 1, die 5');
    expect(renderToStaticMarkup(createElement(VoteBars, { ...props, lang: 'th' }))).toContain('โหวตแล้ว 6 จาก 9');
    expect(renderToStaticMarkup(createElement(VoteBars, { live: 0, die: 4, total: 4, lang: 'en' }))).not.toContain('voted');
  });
});

describe('language switch', () => {
  it('rests until the first switch', () => {
    const html = renderToStaticMarkup(createElement(LangToggle, { lang: 'th', onChange: () => {} }));
    expect(html).toContain('data-active="th"');
    expect(html).not.toContain('data-moved');
  });
});

describe('filter chips', () => {
  it('press the current filter and show every count', () => {
    const html = renderToStaticMarkup(
      createElement(FilterChips<'all' | 'solo'>, {
        label: 'Filter roles',
        value: 'solo',
        onChange: () => {},
        chips: [
          { value: 'all', label: 'All', count: 44 },
          { value: 'solo', label: 'Solo', count: 3 }
        ]
      })
    );
    expect(html).toContain('role="group" aria-label="Filter roles"');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toContain('Solo<span class="nw-roster-count">3</span>');
  });
});

describe('action menu', () => {
  it('names whose actions it opens and starts closed', () => {
    const html = renderToStaticMarkup(
      createElement(ActionMenu, { label: 'Actions for Ada', items: [{ key: 'kill', label: 'Mark as dead', onSelect: () => {} }] })
    );
    expect(html).toContain('aria-label="Actions for Ada"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('Mark as dead');
  });
});

describe('phone tab bar', () => {
  const render = (badge: number) =>
    renderToStaticMarkup(
      createElement(TabBar<'game' | 'players'>, {
        label: 'Console sections',
        value: 'players',
        onChange: () => {},
        items: [
          { value: 'game', label: 'Night', icon: 'moon' },
          { value: 'players', label: 'Players', icon: 'users', badge, badgeLabel: 'waiting for you' }
        ]
      })
    );

  it('marks one current tab and places the pill on it', () => {
    const html = render(0);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain('--tab:1;--tabs:2');
    expect(html).not.toContain('tab-bar-badge');
  });

  it('says what a badge is counting', () => {
    expect(render(2)).toContain('2<span class="sr-only"> waiting for you</span>');
  });
});

describe('results', () => {
  const entry = (id: string, name: string, roleKey: string, more = {}) => ({ id, name, seatNo: id.charCodeAt(0) - 96, alive: true, roleKey, dealtKey: roleKey, ...more });
  const allRoles = [entry('a', 'Ada', 'seer'), entry('b', 'Ben', 'werewolf', { dealtKey: 'cursed', alive: false }), entry('c', 'Cora', 'villager', { alive: false })];
  const render = (winnerPlayerIds: string[], lang: 'en' | 'th' = 'en') => {
    const view = {
      phase: 'ENDED',
      you: { ...allRoles[0], team: 'village' },
      players: allRoles,
      game: { winner: 'village', winnerPlayerIds, endedReasonEn: 'Done.', allRoles, awards: [], log: [] }
    } as unknown as PlayerView;
    return renderToStaticMarkup(createElement(Results, { view, lang, hold: true, auth: { code: '482913' } }));
  };

  it('tell first who had which role, and keep the votes and the log one tap apart', () => {
    const html = render(['a', 'c']);
    expect(html).toContain('You won this game.');
    expect(html.match(/class="reveal-card"/g)).toHaveLength(3);
    expect(html.indexOf('Who was who')).toBeLessThan(html.indexOf('role="tab"'));
    expect(html.match(/role="tab"/g)).toHaveLength(2);
    expect(html).not.toContain('game-log');
  });

  it('put the winners first, and say who is you, who is out and which card became another', () => {
    const html = render(['a', 'c']);
    const at = (text: string) => html.indexOf(`reveal-name">${text}`);
    expect(at('Ada')).toBeLessThan(at('Cora'));
    expect(at('Cora')).toBeLessThan(at('Ben'));
    const card = (name: string) => html.slice(at(name)).split('</li>')[0];
    expect(card('Ada')).toContain('<strong>You</strong>');
    expect(card('Cora')).toContain('Out');
    expect(card('Cora')).not.toContain('was ');
    expect(card('Ben')).toContain('Werewolf');
    expect(card('Ben')).toContain('was Cursed');
  });

  it('stay face down until the last death has been announced, and need no headings without winners', () => {
    expect(render(['a'])).toContain('data-hold="true"');
    expect(render(['a']).match(/<h3>/g)).toHaveLength(2);
    expect(render([])).not.toContain('<h3>');
  });
});
