import type { Response, Router } from 'express';
import { createModeratorSession, hasModeratorPassword, revokeModeratorSession, verifyModeratorPassword } from '../auth.js';
import { parseLineup } from '../../shared/lineups.js';
import { deleteLineup, listLineups, listRooms, loadStats, removeResult, saveNamedLineup } from '../store.js';
import { moderatorToken, readBody, requireModerator, requireRoomAccess } from './access.js';
import { fail, route } from './errors.js';

/** Signing in as the moderator, and the history of past games. */
export function moderatorRoutes(router: Router): void {
  router.post(
    '/moderator/auth',
    route(async (req, res) => {
      if (!hasModeratorPassword()) fail(503, 'moderator_password_unset');
      const { password } = readBody(req);
      if (typeof password !== 'string' || !verifyModeratorPassword(password)) fail(401, 'invalid_password');
      res.json({ ok: true, ...(await createModeratorSession()) });
    }),
  );

  router.get(
    '/moderator/session',
    requireModerator,
    route((_req, res) => void res.json({ ok: true })),
  );

  router.post(
    '/moderator/logout',
    route(async (req, res) => {
      await revokeModeratorSession(moderatorToken(req));
      res.json({ ok: true });
    }),
  );

  // Whoever has the password looks after every room, and not only those made on their device.
  router.get(
    '/moderator/rooms',
    requireModerator,
    route(async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ rooms: await listRooms() });
    }),
  );

  router.get(
    '/moderator/lineups',
    requireModerator,
    route(async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ lineups: await listLineups() });
    }),
  );

  router.put(
    '/moderator/lineups',
    requireModerator,
    route(async (req, res) => {
      const lineup = parseLineup(readBody(req)) ?? fail(400, 'invalid_lineup');
      if (!(await saveNamedLineup(lineup))) fail(409, 'too_many_lineups');
      res.json({ lineups: await listLineups() });
    }),
  );

  router.delete(
    '/moderator/lineups/:name',
    requireModerator,
    route(async (req, res) => {
      if (!(await deleteLineup(req.params.name!))) fail(404, 'not_found');
      res.json({ lineups: await listLineups() });
    }),
  );

  const sendStats = async (res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await loadStats());
  };

  router.get(
    '/stats',
    requireModerator,
    route((_req, res) => sendStats(res)),
  );

  // Anyone seated in a room, or watching it, may see the group's leaderboard.
  router.get(
    '/rooms/:code/stats',
    route(async (req, res) => {
      await requireRoomAccess(req);
      await sendStats(res);
    }),
  );

  router.delete(
    '/stats/games/:id',
    requireModerator,
    route(async (req, res) => {
      if (!(await removeResult(req.params.id!))) fail(404, 'not_found');
      res.json({ ok: true });
    }),
  );
}
