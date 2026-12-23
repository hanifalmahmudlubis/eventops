import { hashPassword } from '../server/auth.ts';
import { buildApp } from '../server/app.ts';
import { openDb } from '../server/db.ts';
import type { Role } from '../shared/types.ts';

export const MIN = 60_000;
export const START = Date.UTC(2027, 0, 10, 2, 0);
const PASSWORD = 'rahasia-uji';
const hash = await hashPassword(PASSWORD);

export async function setup(options: { trustProxy?: string } = {}) {
  const clock = { now: START - 30 * MIN };
  const db = openDb(':memory:');
  const app = await buildApp({ db, now: () => clock.now, ...options });

  function addUser(role: Role, email = `${role}@uji.test`): number {
    return Number(db.prepare('INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, 0)')
      .run(`Si ${role}`, email, hash, role).lastInsertRowid);
  }
  async function call(cookie: string | null, method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await app.inject({
      method: method as 'GET', url: `/api${url}`,
      headers: { ...(cookie ? { cookie } : {}), ...headers },
      ...(body === undefined ? {} : { payload: body as object }),
    });
    const isJson = String(res.headers['content-type']).includes('json');
    return { status: res.statusCode, body: isJson ? res.json() : res.body, headers: res.headers };
  }
  async function login(email: string, password = PASSWORD): Promise<string> {
    const res = await call(null, 'POST', '/login', { email, password });
    if (res.status !== 200) throw new Error(`login gagal: ${res.status}`);
    return String(res.headers['set-cookie']).split(';')[0]!;
  }
  async function addEvent(cookie: string, over = {}) {
    const res = await call(cookie, 'POST', '/events', {
      name: 'Festival Uji', description: '', venue: 'Lapangan', utcOffset: 7, showRate: 1,
      gatesOpenAt: START - 60 * MIN, startsAt: START, endsAt: START + 240 * MIN, ...over,
    });
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    const id = res.body.id as number;
    await call(cookie, 'PATCH', `/events/${id}`, { status: 'open' });
    const gateA = (await call(cookie, 'POST', `/events/${id}/gates`, { code: 'A', name: 'Utama', ratePerStaff: 6 })).body.id as number;
    const gateB = (await call(cookie, 'POST', `/events/${id}/gates`, { code: 'B', name: 'Timur', ratePerStaff: 6 })).body.id as number;
    const free = (await call(cookie, 'POST', `/events/${id}/ticket-types`, { name: 'Umum', price: 0, quota: 100 })).body.id as number;
    const vip = (await call(cookie, 'POST', `/events/${id}/ticket-types`, { name: 'VIP', price: 250000, quota: 1 })).body.id as number;
    const slug = (await call(cookie, 'GET', `/events/${id}`)).body.slug as string;
    return { id, slug, gateA, gateB, free, vip };
  }
  const register = (slug: string, ticketTypeId: number, email = 'peserta@uji.test') =>
    call(null, 'POST', `/public/events/${slug}/register`, { ticketTypeId, holderName: 'Peserta Uji', email, phone: '0812', organization: '' });

  addUser('admin');
  addUser('coordinator');
  const admin = await login('admin@uji.test');
  return { app, db, clock, addUser, call, login, addEvent, register, admin };
}
export type Ctx = Awaited<ReturnType<typeof setup>>;
