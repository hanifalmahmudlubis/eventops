import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { EventInfo, User } from '../shared/api.ts';
import type { Role } from '../shared/types.ts';
import type { Db } from './db.ts';
import { HttpError, notFound } from './http.ts';
import { eventById } from './queries.ts';

const derive = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;
export const SESSION_MS = 7 * 24 * 3_600_000;
const COOKIE = 'eventops_sesi';

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}:${(await derive(password, salt, 32)).toString('base64')}`;
}
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(':');
  const expected = Buffer.from(hash ?? '', 'base64');
  const actual = await derive(password, Buffer.from(salt ?? '', 'base64'), 32);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

const digest = (token: string) => createHash('sha256').update(token).digest('hex');

export interface Access {
  user: User;
  event: EventInfo;
  /** Koordinator dan admin. */
  manages: boolean;
  memberId: number | null;
}

export class Auth {
  private readonly db: Db;
  private readonly now: () => number;
  private readonly secure: boolean;
  constructor(db: Db, now: () => number, secure: boolean) {
    this.db = db;
    this.now = now;
    this.secure = secure;
  }

  start(reply: FastifyReply, userId: number): void {
    const token = randomBytes(32).toString('base64url');
    this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(this.now());
    this.db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(token), userId, this.now() + SESSION_MS);
    reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', secure: this.secure, maxAge: SESSION_MS / 1000 });
  }
  end(req: FastifyRequest, reply: FastifyReply): void {
    const token = req.cookies[COOKIE];
    if (token) this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest(token));
    reply.clearCookie(COOKIE, { path: '/' });
  }
  current(req: FastifyRequest): User | null {
    const token = req.cookies[COOKIE];
    if (!token) return null;
    const row = this.db.prepare(`SELECT u.id, u.name, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`).get(digest(token), this.now()) as Omit<User, 'active'> | undefined;
    return row ? { ...row, active: true } : null;
  }
  user(req: FastifyRequest, ...roles: Role[]): User {
    const user = this.current(req);
    if (!user) throw new HttpError(401, 'Masuk dulu untuk melanjutkan.');
    if (roles.length && !roles.includes(user.role)) throw new HttpError(403, 'Peranmu tidak punya akses ke bagian ini.');
    return user;
  }
  /** Akses ke satu acara. Tanpa `roles`, hanya pengelola yang diizinkan. */
  event(req: FastifyRequest, eventId: number, ...roles: Role[]): Access {
    const user = this.user(req);
    const event = eventById(this.db, eventId);
    const manages = user.role === 'admin' || user.role === 'coordinator';
    const member = this.db.prepare('SELECT id FROM members WHERE event_id = ? AND user_id = ?').get(eventId, user.id) as { id: number } | undefined;
    if (!event || (!manages && !member)) throw notFound('Acara');
    if (!manages && !roles.includes(user.role)) throw new HttpError(403, 'Peranmu tidak punya akses ke bagian ini.');
    return { user, event, manages, memberId: member?.id ?? null };
  }
}
