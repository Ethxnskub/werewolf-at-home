import express from 'express';
import type { Server } from 'socket.io';
import { db } from './db.js';
import { accountRoutes } from './http/accountRoutes.js';
import { fail, handleErrors, route } from './http/errors.js';
import { moderatorRoutes } from './http/moderatorRoutes.js';
import { playRoutes } from './http/playRoutes.js';
import { roomRoutes } from './http/roomRoutes.js';

/** Adds the whole API. `io` reaches browsers that are connected by socket, if there are any. */
export function installApp(app: express.Express, io: Server): void {
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    next();
  });
  app.use(express.json());

  const api = express.Router();
  api.get(
    '/health',
    route(async (_req, res) => {
      await db.execute('SELECT 1');
      res.json({ ok: true });
    }),
  );
  accountRoutes(api);
  moderatorRoutes(api);
  roomRoutes(api, io);
  playRoutes(api, io);
  api.use(route(() => fail(404, 'not_found')));
  app.use('/api', api);
  app.use(handleErrors);
}

export function createApp(io: Server): express.Express {
  const app = express();
  installApp(app, io);
  return app;
}
