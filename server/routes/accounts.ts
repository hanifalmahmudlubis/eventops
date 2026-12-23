import { z } from 'zod';
import type { User } from '../../shared/api.ts';
import type { Ctx } from '../app.ts';
import { hashPassword, verifyPassword } from '../auth.ts';
import { HttpError, RateLimiter, email, notFound, params, parse, text } from '../http.ts';
import { insert, isUnique, update } from '../queries.ts';

const password = z.string('Isi kata sandi.').min(8, 'Kata sandi minimal 8 huruf.').max(200, 'Kata sandi terlalu panjang.');
const role = z.enum(['admin', 'coordinator', 'gate', 'crew'], 'Pilih peran.');
const Login = z.object({ email, password: z.string('Isi kata sandi.').min(1, 'Isi kata sandi.').max(200) });
const NewUser = z.object({ name: text(100, 'Isi nama.'), email, role, password });
const UserPatch = z.object({ name: text(100, 'Isi nama.'), role, password, active: z.boolean() }).partial();
const DUMMY = await hashPassword('akun-tidak-ada');

export function accountRoutes({ app, db, now, auth }: Ctx): void {
  const attempts = new RateLimiter(10, 10 * 60_000);

  app.post('/api/login', async (req, reply) => {
    const body = parse(Login, req.body);
    const key = `${req.ip}|${body.email}`;
    attempts.check(key, now());
    const row = db.prepare('SELECT id, password_hash hash FROM users WHERE email = ? AND active = 1').get(body.email) as { id: number; hash: string } | undefined;
    // Tetap menghitung hash bila akun tidak ada, supaya lama jawabannya sama.
    const ok = await verifyPassword(body.password, row?.hash ?? DUMMY);
    if (!row || !ok) throw new HttpError(401, 'Email atau kata sandi salah.');
    attempts.clear(key);
    auth.start(reply, row.id);
    return { ok: true };
  });
  app.post('/api/logout', async (req, reply) => {
    auth.end(req, reply);
    return { ok: true };
  });
  app.get('/api/me', async (req) => auth.user(req));

  app.get('/api/users', async (req) => {
    auth.user(req, 'admin', 'coordinator');
    const rows = db.prepare('SELECT id, name, email, role, active FROM users ORDER BY name').all() as (Omit<User, 'active'> & { active: number })[];
    return rows.map((u): User => ({ ...u, active: u.active === 1 }));
  });
  app.post('/api/users', async (req, reply) => {
    auth.user(req, 'admin');
    const body = parse(NewUser, req.body);
    const hash = await hashPassword(body.password);
    try {
      const id = insert(db, 'users', { name: body.name, email: body.email, role: body.role, password_hash: hash, created_at: now() });
      return reply.status(201).send({ id });
    } catch (e) {
      if (isUnique(e)) throw new HttpError(409, 'Email ini sudah punya akun.', { email: 'Sudah dipakai akun lain.' });
      throw e;
    }
  });
  app.patch('/api/users/:id', async (req) => {
    const me = auth.user(req, 'admin');
    const { id } = params(req, 'id');
    const body = parse(UserPatch, req.body);
    if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(id)) throw notFound('Akun');
    if (id === me.id && (body.active === false || (body.role && body.role !== 'admin'))) {
      throw new HttpError(409, 'Kamu tidak bisa mencabut akses adminmu sendiri. Minta admin lain melakukannya.');
    }
    const hash = body.password === undefined ? undefined : await hashPassword(body.password);
    update(db, 'users', id, { name: body.name, role: body.role, active: body.active, password_hash: hash });
    if (hash || body.active === false) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    return { ok: true };
  });
}
