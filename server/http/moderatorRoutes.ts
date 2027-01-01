import type { Response, Router } from 'express';
import { createModeratorSession, hasModeratorPassword, revokeModeratorSession, verifyModeratorPassword } from '../auth.js';
import { loadStats, removeResult } from '../store.js';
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
