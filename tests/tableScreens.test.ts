import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ModeratorNightActionView } from '../shared/views';
import type { PlayerView } from '../src/api';
import { CodeInput } from '../src/components/CodeInput';
import { nightActionText } from '../src/host/nightText';
import { PhaseTrack } from '../src/host/PhaseTrack';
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
    renderToStaticMarkup(createElement(VillageRoster, { view: view(phase), lang: 'en' }));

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
