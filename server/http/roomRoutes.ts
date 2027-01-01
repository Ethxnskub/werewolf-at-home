import type { Router } from 'express';
import type { Server } from 'socket.io';
import { ROOM_CODE_LENGTH } from '../../shared/constants.js';
import { broadcastRoom } from '../realtime.js';
import {
  createPlayer,
  createReconnectRequest,
  createRoom,
  createSpectator,
  findPlayerByName,
  getAvatar,
  getReconnectRequest,
  NoSeatError,
  loadGameForRoom,
  loadRoomSnapshot,
  parseAvatar,
  pruneExpiredRooms,
  setAvatar,
} from '../store.js';
import { findRoom, readBody, readVisitor, requireModerator, requireRoomAccess, roomCode } from './access.js';
import { fail, route } from './errors.js';

/** Opening a room and getting into one. */
export function roomRoutes(router: Router, io: Server): void {
  router.post(
    '/rooms',
    requireModerator,
    route(async (req, res) => {
      const asked = readBody(req);
      const setting = (name: string) => (asked[name] === undefined ? undefined : Boolean(asked[name]));
      // Serverless instances have no background timer, so expired rooms are cleared here.
      await pruneExpiredRooms().catch((error: unknown) => console.error(error));
      const { room } = await createRoom({ revealOnDeath: setting('revealOnDeath'), amuletOn: setting('amuletOn') });
      res.status(201).json({ code: room.code, roomCode: room.code, expiresAt: room.expiresAt });
    }),
  );

  router.get(
    '/rooms/:code',
    route(async (req, res) => {
      const code = roomCode(req);
      const snapshot = code.length === ROOM_CODE_LENGTH ? await loadRoomSnapshot(code) : undefined;
      if (!snapshot || snapshot.room.expiresAt <= Date.now()) return fail(404, 'not_found');
      const { state, players } = snapshot;
      res.json({
        code,
        phase: state?.phase ?? 'LOBBY',
        joinable: !state,
        started: Boolean(state),
        playerCount: players.length,
        // Whoever lost their place finds their name here, and asks the moderator to let them back in.
        away: players.filter((player) => !player.connected).map((player) => player.name),
      });
    }),
  );

  router.post(
    '/rooms/:code/join',
    route(async (req, res) => {
      const { name, language } = readVisitor(req);
      if (!name) fail(400, 'name_required');
      const { room, state, players } = (await loadRoomSnapshot(roomCode(req))) ?? fail(404, 'not_found');
      const taken = players.some((player) => player.name.trim().toLowerCase() === name.toLowerCase());
      // A player who lost their session asks for their seat back; anyone else watches.
      if (state && state.phase !== 'LOBBY') fail(409, taken ? 'name_taken' : 'already_started');
      const { player, token } = await createPlayer(room.id, name, language).catch((error: unknown) => {
        if (error instanceof NoSeatError) return fail(409, error.reason);
        throw error;
      });
      res.status(201).json({ playerId: player.id, token, code: room.code, seatNo: player.seatNo });
    }),
  );

  router.post(
    '/rooms/:code/spectate',
    route(async (req, res) => {
      const room = await findRoom(req);
      const game = await loadGameForRoom(room.id);
      if (!game || game.phase === 'LOBBY') fail(409, 'not_started');
      const { name, language } = readVisitor(req);
      const { spectator, token } = await createSpectator(room.id, name, language);
      await broadcastRoom(io, room.id);
      res.status(201).json({ spectatorId: spectator.id, token, code: room.code, name: spectator.name });
    }),
  );

  router.post(
    '/rooms/:code/reconnect-requests',
    route(async (req, res) => {
      const room = await findRoom(req);
      const { name, language } = readVisitor(req);
      if (!(await findPlayerByName(room.id, name))) fail(404, 'not_found');
      const request = await createReconnectRequest(room.id, name, language);
      await broadcastRoom(io, room.id);
      res.status(201).json({ requestId: request.id });
    }),
  );

  router.get(
    '/rooms/:code/reconnect-requests/:id',
    route(async (req, res) => {
      const room = await findRoom(req);
      const { status, playerId, token } = (await getReconnectRequest(room.id, req.params.id!)) ?? fail(404, 'not_found');
      res.json({ status, playerId, token });
    }),
  );

  router.put(
    '/rooms/:code/avatar',
    route(async (req, res) => {
      const { auth, snapshot } = await requireRoomAccess(req);
      const playerId = auth.playerId ?? fail(403, 'forbidden');
      const { picture } = readBody(req);
      const data = picture === null ? null : (parseAvatar(picture) ?? fail(400, 'invalid_picture'));
      const avatar = await setAvatar(snapshot.room.id, playerId, data);
      await broadcastRoom(io, snapshot.room.id);
      res.json({ avatar });
    }),
  );

  // Pictures sit in <img> tags, which cannot sign in. Their ids cannot be guessed.
  router.get(
    '/avatars/:id',
    route(async (req, res) => {
      const picture = (await getAvatar(req.params.id!)) ?? fail(404, 'not_found');
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
      res.end(picture);
    }),
  );
}
