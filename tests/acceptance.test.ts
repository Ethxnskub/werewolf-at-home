import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { validateRoleSetup, beginNight } from '../server/game/engine';
import { roleName } from '../server/game/helpers';
import { ROLE_DEFINITIONS } from '../shared/roles';
import type { GameState } from '../server/game/types';
import { customGame, rolePlayer } from './testUtils';
import { MODERATOR_PASSWORD } from './moderatorPassword';

/*
 * Acceptance coverage for the BA test table (TC-01 to TC-27).
 * Covered here: TC-01 (moderator access survives a reload), TC-02 (wrong code, duplicate name),
 * TC-04 (role total validation), TC-06 (no hidden roles in player payloads), TC-07 (player
 * token cannot act as moderator), TC-17 (reconnect issues a fresh token once), TC-18 (snapshot
 * enables undo), TC-19 / TC-20 (reveal on death on/off), TC-21 (Thai role text exists),
 * TC-27 Drunk (wakes on night 3 only). Engine rules for the remaining TCs live in
 * tests/engine-core.test.ts and store persistence in tests/store.test.ts.
 * Browser/device-only TCs not covered by unit tests: TC-03 (21st join refusal is enforced in
 * the HTTP join route in server/app.ts), TC-05 and TC-06/07 device smoke, and the physical
 * phone lock test TC-17's device half.
 */

const tempDir = path.join(os.tmpdir(), `moonlit-village-acceptance-${randomUUID()}`);

let authModule: typeof import('../server/auth.js');
let store: typeof import('../server/store.js');
let dbModule: typeof import('../server/db.js');
let views: typeof import('../server/views.js');
let realtime: typeof import('../server/realtime.js');

function fakeSocket() {
  return {
    data: {},
    join: () => undefined,
    leave: () => undefined,
  } as unknown as Parameters<typeof realtime.authenticateSocket>[0];
}

beforeAll(async () => {
  fs.mkdirSync(tempDir, { recursive: true });
  process.env.DATA_DIR = tempDir;
  authModule = await import('../server/auth.js');
  store = await import('../server/store.js');
  dbModule = await import('../server/db.js');
  views = await import('../server/views.js');
  realtime = await import('../server/realtime.js');
});

afterAll(async () => {
  try {
    await dbModule.db.close();
  } catch {
    // ignore close errors
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('TC-01, TC-07 room access and roles', () => {
  it('keeps moderator access verified against the moderator session and rejects a player token as moderator', async () => {
    const { room } = await store.createRoom({ revealOnDeath: true, amuletOn: false });
    const { player, token } = await store.createPlayer(room.id, 'Alice', 'en');
    const { token: moderatorSession } = await authModule.createModeratorSession();
    expect((await store.getRoomByCode(room.code))?.id).toBe(room.id);

    const modAuth = await realtime.authenticateSocket(fakeSocket(), { code: room.code, moderatorSession });
    expect(modAuth.ok).toBe(true);
    if (modAuth.ok) expect(modAuth.auth.role).toBe('moderator');

    const playerAuth = await realtime.authenticateSocket(fakeSocket(), { code: room.code, playerToken: token });
    expect(playerAuth.ok).toBe(true);
    if (playerAuth.ok) {
      expect(playerAuth.auth.role).toBe('player');
      expect(playerAuth.auth.role === 'player' ? playerAuth.auth.playerId : '').toBe(player.id);
    }

    const wrongSession = await realtime.authenticateSocket(fakeSocket(), { code: room.code, moderatorSession: 'not-a-session' });
    expect(wrongSession.ok).toBe(false);
    const wrongCode = await realtime.authenticateSocket(fakeSocket(), { code: '000000', moderatorSession });
    expect(wrongCode.ok).toBe(false);
  });

  it('TC-02 refuses a duplicate name and reports an unknown room code', async () => {
    const { room } = await store.createRoom();
    await store.createPlayer(room.id, 'Bob', 'en');
    await expect(store.createPlayer(room.id, 'Bob', 'en')).rejects.toThrow(/name_taken/);
    expect(await store.getRoomByCode('999999')).toBeUndefined();
    expect((await store.createPlayer(room.id, '  Carol  ', 'th')).player.name).toBe('Carol');
  });
});

describe('TC-04 role setup validation', () => {
  it('rejects a role total that is one short and accepts an exact total', () => {
    expect(validateRoleSetup(6, { werewolf: 1, seer: 1, villager: 3 })).toMatch(/Role total/);
    expect(validateRoleSetup(6, { werewolf: 1, seer: 1, villager: 4 })).toBeNull();
    expect(validateRoleSetup(4, { villager: 4 })).toMatch(/5 and 20/);
    expect(validateRoleSetup(6, { seer: 2, villager: 4 })).toBeTruthy();
  });
});

describe('TC-06, TC-19, TC-20 player view secrecy and reveal on death', () => {
  function sampleState(revealOnDeath: boolean): GameState {
    return customGame(['werewolf', 'seer', 'villager', 'villager', 'villager'], {
      start: 'night1',
      revealOnDeath,
    });
  }

  it('TC-06 never sends other players roles in a living players view', async () => {
    const state = sampleState(true);
    const room = (await store.createRoom()).room;
    const seer = rolePlayer(state, 'seer');
    const view = views.buildPlayerView(room, state, seer.id, [], Date.now());
    expect(view).not.toBeNull();
    if (!view) return;
    expect(view.you.roleKey).toBe('seer');
    for (const entry of view.players) {
      expect(entry.roleKey).toBeUndefined();
      expect(entry.roleNameEn).toBeUndefined();
      expect(entry.roleNameTh).toBeUndefined();
    }
    expect(JSON.stringify(view)).not.toContain('"werewolf"');
  });

  it('TC-19 shows the dead player role on every phone when reveal is on', async () => {
    const state = sampleState(true);
    const room = (await store.createRoom()).room;
    const deadWolf = rolePlayer(state, 'werewolf');
    deadWolf.alive = false;
    const seer = rolePlayer(state, 'seer');
    const view = views.buildPlayerView(room, state, seer.id, [], Date.now());
    const entry = view?.players.find((p) => p.id === deadWolf.id);
    expect(entry?.roleKey).toBe('werewolf');
    expect(entry?.roleNameEn).toBe('Werewolf');

    const modView = views.buildModeratorView(room, state, [], [], false, Date.now());
    expect(modView.players.find((p) => p.id === deadWolf.id)?.roleNameEn).toBe('Werewolf');
  });

  it('TC-20 hides the dead player role when reveal is off', async () => {
    const state = sampleState(false);
    const room = (await store.createRoom()).room;
    const deadWolf = rolePlayer(state, 'werewolf');
    deadWolf.alive = false;
    const seer = rolePlayer(state, 'seer');
    const view = views.buildPlayerView(room, state, seer.id, [], Date.now());
    const entry = view?.players.find((p) => p.id === deadWolf.id);
    expect(entry?.roleKey).toBeUndefined();
    expect(entry?.roleNameEn).toBeUndefined();
    expect(JSON.stringify(view)).not.toContain('"werewolf"');

    const modView = views.buildModeratorView(room, state, [], [], false, Date.now());
    expect(modView.players.find((p) => p.id === deadWolf.id)?.roleNameEn).toBe('Werewolf');
  });
});

describe('TC-17 reconnect and TC-18 snapshot undo', () => {
  it('TC-17 issues a fresh token once after moderator approval and invalidates the old one', async () => {
    const { room } = await store.createRoom();
    const { player, token: oldToken } = await store.createPlayer(room.id, 'Dana', 'en');
    const request = await store.createReconnectRequest(room.id, 'Dana', 'en');
    expect((await store.getReconnectRequest(room.id, request.id))?.status).toBe('pending');

    const approved = await store.approveReconnectRequest(request.id);
    expect(approved?.player.id).toBe(player.id);
    const firstPoll = await store.getReconnectRequest(room.id, request.id);
    expect(firstPoll?.status).toBe('approved');
    expect(firstPoll?.token).toBe(approved?.token);
    const secondPoll = await store.getReconnectRequest(room.id, request.id);
    expect(secondPoll?.token).toBeUndefined();

    const oldAuth = await realtime.authenticateSocket(fakeSocket(), { code: room.code, playerToken: oldToken });
    expect(oldAuth.ok).toBe(false);
    const newAuth = await realtime.authenticateSocket(fakeSocket(), {
      code: room.code,
      playerToken: approved?.token ?? '',
    });
    expect(newAuth.ok).toBe(true);
  });

  it('TC-18 reports canUndo after a snapshot is saved', async () => {
    const state = customGame(['werewolf', 'seer', 'villager', 'villager', 'villager'], { start: 'night1' });
    const room = (await store.createRoom()).room;
    state.roomId = room.id;
    state.roomCode = room.code;
    await store.saveGameState(state);
    const canUndo = async () => views.buildModeratorView(room, state, [], [], (await store.listSnapshots(state.id)).length > 0).canUndo;
    expect(await canUndo()).toBe(false);
    store.stageSnapshot(state);
    await store.saveGameState(state);
    expect(await canUndo()).toBe(true);
  });
});

describe('TC-21 and TC-27 language and Drunk timing', () => {
  it('TC-21 every role has Thai name and description text', () => {
    for (const role of ROLE_DEFINITIONS) {
      expect(role.th.trim().length).toBeGreaterThan(0);
      expect(role.descriptionTh.trim().length).toBeGreaterThan(0);
      const thai = roleName(role.key, 'th');
      expect(thai.trim().length).toBeGreaterThan(0);
    }
  });

  it('TC-27 Drunk wakes on night 3 only', () => {
    const state = customGame(['drunk', 'werewolf', 'seer', 'villager', 'villager'], { start: 'dealing' });
    const drunk = rolePlayer(state, 'drunk');
    beginNight(state, 1);
    let drunkStep = state.night?.steps.find((step) => step.kind === 'drunk');
    expect(drunkStep?.actorIds.includes(drunk.id) ?? false).toBe(false);

    beginNight(state, 3);
    drunkStep = state.night?.steps.find((step) => step.kind === 'drunk');
    expect(drunkStep?.actorIds).toContain(drunk.id);
  });

  it('Acceptance: the moderator console opens only with the password of this server', () => {
    const { hasModeratorPassword, verifyModeratorPassword } = authModule;
    const was = process.env.MODERATOR_PASSWORD;
    try {
      // People paste a line break along with it.
      process.env.MODERATOR_PASSWORD = ' Full Moon ก้ำ\n';
      expect(verifyModeratorPassword('Full Moon ก้ำ')).toBe(true);
      for (const wrong of ['full moon ก้ำ', 'Full Moon ก้ำ ', 'Full Moon', '', MODERATOR_PASSWORD]) expect(verifyModeratorPassword(wrong), wrong).toBe(false);
      // Forgotten, it is no open door.
      for (const unset of [undefined, '', '  ']) {
        if (unset === undefined) delete process.env.MODERATOR_PASSWORD;
        else process.env.MODERATOR_PASSWORD = unset;
        expect(hasModeratorPassword()).toBe(false);
        for (const guess of ['', ' ', 'undefined', MODERATOR_PASSWORD]) expect(verifyModeratorPassword(guess), guess).toBe(false);
      }
    } finally {
      process.env.MODERATOR_PASSWORD = was;
    }
  });
});
