import type { Request, Router } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import { createActionDispatcher } from '../handlers/index.js';
import { createPollCapture, createRequestSocket } from '../httpTransport.js';
import { isModeratorAway, touchPresence } from '../presence.js';
import { buildView, type SocketAuth } from '../realtime.js';
import { loadRoomSnapshot, type PageState, type RoomSnapshot } from '../store.js';
import { tickState } from '../ticker.js';
import { createVoiceTicket, openMicrophone, syncVoice } from '../voice.js';
import { moderatorToken, readBody, requireRoomAccess, roomCode } from './access.js';
import { fail, route } from './errors.js';

/**
 * Names a view by its content, so a phone that already has it can be told that
 * nothing changed. Leaves out what moves by itself: the phone counts a running
 * timer down on its own, and only shows when someone was last seen once they left.
 */
function viewVersion(view: unknown): string {
  const json = JSON.stringify(view, function (this: { paused?: boolean; connected?: boolean }, key, value: unknown) {
    if (key === 'remainingMs' && !this.paused) return undefined;
    if (key === 'lastSeenAt' && this.connected) return undefined;
    return value;
  });
  return createHash('sha1').update(json).digest('base64url');
}

/** Phones say when their screen is locked or the page closes, as they cannot be heard from after that. */
function pageState(req: Request): PageState {
  const page = req.header('x-page');
  return page === 'hidden' || page === 'closed' ? page : 'open';
}

/** Playing a game: looking at it, doing something in it and talking over it. */
export function playRoutes(router: Router, io: Server): void {
  /** What one person sees of a room, and everything else an update carries. */
  const show = async (auth: SocketAuth, snapshot: RoomSnapshot) => {
    if (snapshot.room.voiceOn) await syncVoice(snapshot.room.id);
    const view = buildView(auth, snapshot, Date.now());
    const began = snapshot.state?.sceneAt;
    return {
      role: auth.role,
      view,
      version: viewVersion(view),
      moderatorAway: isModeratorAway(io, auth, snapshot),
      // How long ago, and not when: the clocks of phones are not the same.
      ...(began && { scene: { id: began, age: Math.max(0, Date.now() - began) } }),
    };
  };

  router.get(
    '/rooms/:code/state',
    route(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const access = await requireRoomAccess(req);
      const { auth } = access;
      let { snapshot } = access;
      const capture = createPollCapture();
      await touchPresence(auth, snapshot, pageState(req));
      if (snapshot.state && (await tickState(capture.io, snapshot.state, snapshot.players)) === 'stale') {
        snapshot = (await loadRoomSnapshot(roomCode(req), moderatorToken(req))) ?? snapshot;
      }
      const { view, version, ...update } = await show(auth, snapshot);
      if (!view) {
        if (auth.role === 'player') fail(403, 'player_removed');
        fail(404, 'not_found', { reason: 'room_closed' });
      }
      const known = req.header('x-view-version') === version;
      res.json({ ...update, version, ...(known ? { unchanged: true } : { view }), events: capture.takeEvents() });
    }),
  );

  router.post(
    '/rooms/:code/action',
    route(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const { event, payload } = readBody(req);
      const action = (typeof event === 'string' && event.trim()) || fail(400, 'invalid_action');
      const data = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
      const { auth, snapshot } = await requireRoomAccess(req);
      const capture = createPollCapture();
      await touchPresence(auth, snapshot);
      if (snapshot.state) await tickState(capture.io, snapshot.state, snapshot.players);
      const socket = createRequestSocket(auth, `http:${randomUUID()}`, capture);
      const ack = await createActionDispatcher(capture.io, socket).dispatch(action, data as Record<string, unknown>);
      const events = capture.takeEvents();
      const after = await loadRoomSnapshot(roomCode(req), moderatorToken(req));
      if (!after) {
        res.json({ ack, events, closed: true, role: auth.role, view: null });
        return;
      }
      const update = await show(auth, after);
      if (!update.view && auth.role === 'player') fail(403, 'player_removed', { ack, events });
      res.json({ ack, events, closed: false, ...update });
    }),
  );

  router.post(
    '/rooms/:code/voice/:step(join|ready)',
    route(async (req, res) => {
      const { auth, snapshot } = await requireRoomAccess(req);
      if (!snapshot.room.voiceOn) fail(409, 'voice_off');
      if (req.params.step === 'ready') {
        await openMicrophone(auth, snapshot.room);
        res.json({ ok: true });
        return;
      }
      res.json((await createVoiceTicket(auth, snapshot.room)) ?? fail(503, 'voice_not_configured'));
    }),
  );
}
