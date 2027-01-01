import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { MODERATOR_PASSWORD } from '../moderatorPassword';

export const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

interface Seat {
  playerId: string;
  token: string;
}

/** A room with players in it, and a way to let anyone act without opening their screen. */
export async function table(request: APIRequestContext, names: string[]) {
  const auth = await request.post('/api/moderator/auth', { data: { password: MODERATOR_PASSWORD } });
  const { token } = (await auth.json()) as { token: string };
  const host = { 'x-moderator-session': token };
  const { code } = (await (await request.post('/api/rooms', { headers: host, data: {} })).json()) as { code: string };
  const seats: Seat[] = [];
  for (const name of names) {
    seats.push((await (await request.post(`/api/rooms/${code}/join`, { data: { name } })).json()) as Seat);
  }
  const act = async (headers: Record<string, string>, event: string, payload: unknown = {}) => {
    const response = await request.post(`/api/rooms/${code}/action`, { headers, data: { event, payload } });
    const { ack, view } = (await response.json()) as { ack: { ok: boolean; error?: string }; view: { phase: string } };
    expect(ack, `${event} ${JSON.stringify(payload)}`).toMatchObject({ ok: true });
    return view;
  };
  const as = (seat: number, event: string, payload?: unknown) => act({ 'x-player-token': seats[seat]!.token }, event, payload);
  const moderate = (event: string, payload?: unknown) => act(host, event, payload);

  /** Deals these roles in the order of the seats and goes on to the first day. */
  const playToDay = async (roles: string[]) => {
    const roleCounts: Record<string, number> = {};
    for (const role of roles) roleCounts[role] = (roleCounts[role] ?? 0) + 1;
    await moderate('game.start', { roleCounts });
    for (const [seat, roleKey] of roles.entries()) {
      await moderate('moderator.override', { action: 'setRole', playerId: seats[seat]!.playerId, roleKey });
    }
    let { phase } = await moderate('game.beginNight');
    while (phase === 'NIGHT') ({ phase } = await moderate('night.next'));
    await moderate('night.confirm');
  };

  const open = async (browser: Browser, path: string, key: string, value: string, options = {}): Promise<Page> => {
    const context = await browser.newContext(options);
    await context.addInitScript(([name, saved]) => localStorage.setItem(name!, saved!), [key, value]);
    const page = await context.newPage();
    await page.goto(path);
    return page;
  };
  return {
    code,
    seats,
    as,
    moderate,
    playToDay,
    openHost: (browser: Browser, options = {}) => open(browser, `/host/${code}`, 'moonlit.moderator.access', token, options),
    openWatcher: async (browser: Browser, name: string) => {
      const answer = await request.post(`/api/rooms/${code}/spectate`, { data: { name } });
      const { spectatorId, token } = (await answer.json()) as { spectatorId: string; token: string };
      return open(browser, `/watch/${code}`, `moonlit.spectator.${code}`, JSON.stringify({ playerId: spectatorId, token }), phone);
    },
    openSeat: (browser: Browser, seat: number, options: object = phone) =>
      open(browser, `/join/${code}`, `moonlit.player.${code}`, JSON.stringify(seats[seat]), options)
  };
}
