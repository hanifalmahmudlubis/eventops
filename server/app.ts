import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { Auth } from './auth.ts';
import type { Db } from './db.ts';
import { HttpError } from './http.ts';
import { Live } from './live.ts';
import { accountRoutes } from './routes/accounts.ts';
import { checkinRoutes } from './routes/checkin.ts';
import { crewRoutes } from './routes/crew.ts';
import { eventRoutes } from './routes/events.ts';
import { publicRoutes } from './routes/public.ts';
import { ticketRoutes } from './routes/tickets.ts';
import { workRoutes } from './routes/work.ts';

export interface AppOptions {
  db: Db;
  now?: () => number;
  /** Alamat publik aplikasi. Mengaktifkan cookie `Secure` bila memakai HTTPS. */
  origin?: string;
  /** Alamat reverse proxy yang dipercaya, misalnya `loopback`. */
  trustProxy?: string;
  staticDir?: string;
  logger?: boolean;
}
export interface Ctx {
  app: FastifyInstance;
  db: Db;
  now: () => number;
  auth: Auth;
  live: Live;
}

const CSP = [
  "default-src 'self'", "img-src 'self' data:", "style-src 'self' 'unsafe-inline'", "media-src 'self' blob:",
  "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'",
].join('; ');

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const { db, now = Date.now, origin, staticDir } = options;
  const app = Fastify({ logger: options.logger ?? false, trustProxy: options.trustProxy || false, bodyLimit: 64 * 1024, forceCloseConnections: true });
  app.removeContentTypeParser('text/plain');
  await app.register(cookie);

  const auth = new Auth(db, now, origin?.startsWith('https://') ?? false);
  const live = new Live(db, now, (error) => app.log.error(error));
  app.addHook('preClose', async () => live.close());

  app.addHook('onRequest', async (req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff').header('Referrer-Policy', 'same-origin')
      .header('Content-Security-Policy', CSP).header('Permissions-Policy', 'camera=(self)');
    if (req.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store');
    if (req.method === 'GET' || req.method === 'HEAD' || !req.headers.origin) return;
    const allowed = origin ? req.headers.origin === new URL(origin).origin : hostOf(req.headers.origin) === req.headers.host;
    if (!allowed) throw new HttpError(403, 'Permintaan dari alamat lain ditolak.');
  });

  app.setErrorHandler((error: Error & { statusCode?: number }, req, reply) => {
    if (error instanceof HttpError) return reply.status(error.status).send({ error: error.message, ...(error.fields ? { fields: error.fields } : {}) });
    if (error.statusCode && error.statusCode < 500) return reply.status(error.statusCode).send({ error: 'Permintaan tidak bisa dibaca.' });
    req.log.error(error);
    return reply.status(500).send({ error: 'Terjadi galat di server. Coba lagi sebentar.' });
  });

  const ctx: Ctx = { app, db, now, auth, live };
  app.get('/api/health', async () => ({ ok: true }));
  accountRoutes(ctx);
  publicRoutes(ctx);
  eventRoutes(ctx);
  ticketRoutes(ctx);
  checkinRoutes(ctx);
  crewRoutes(ctx);
  workRoutes(ctx);

  const root = staticDir && resolve(staticDir);
  const serves = root !== undefined && existsSync(root);
  if (serves) await app.register(fastifyStatic, { root });
  app.setNotFoundHandler((req, reply) => {
    if (serves && req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
    return reply.status(404).send({ error: 'Alamat tidak ditemukan.' });
  });
  return app;
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}
