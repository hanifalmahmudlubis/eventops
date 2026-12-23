import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { setup, type Ctx } from './helpers.ts';

let t: Ctx;
beforeEach(async () => { t = await setup(); });
afterEach(() => t.app.close());

describe('sesi', () => {
  test('login memberi cookie HttpOnly dan /me mengenali pengguna', async () => {
    const res = await t.call(null, 'POST', '/login', { email: ' ADMIN@uji.test ', password: 'rahasia-uji' });
    expect(String(res.headers['set-cookie'])).toMatch(/HttpOnly.*SameSite=Lax/);
    expect((await t.call(t.admin, 'GET', '/me')).body).toMatchObject({ role: 'admin', email: 'admin@uji.test' });
    expect(JSON.stringify((await t.call(t.admin, 'GET', '/users')).body)).not.toContain('hash');
  });
  test('kata sandi salah dan akun tak dikenal memberi pesan yang sama', async () => {
    const a = await t.call(null, 'POST', '/login', { email: 'admin@uji.test', password: 'salah-salah' });
    const b = await t.call(null, 'POST', '/login', { email: 'tidak@ada.test', password: 'salah-salah' });
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(a.body).toEqual(b.body);
  });
  test('logout dan kedaluwarsa mengakhiri sesi', async () => {
    const other = await t.login('admin@uji.test');
    await t.call(other, 'POST', '/logout');
    expect((await t.call(other, 'GET', '/me')).status).toBe(401);
    t.clock.now += 8 * 24 * 3_600_000;
    expect((await t.call(t.admin, 'GET', '/me')).status).toBe(401);
  });
  test('menonaktifkan akun langsung memutus sesinya', async () => {
    const id = t.addUser('crew');
    const crew = await t.login('crew@uji.test');
    await t.call(t.admin, 'PATCH', `/users/${id}`, { active: false });
    expect((await t.call(crew, 'GET', '/me')).status).toBe(401);
    expect((await t.call(null, 'POST', '/login', { email: 'crew@uji.test', password: 'rahasia-uji' })).status).toBe(401);
  });
  test('percobaan login berulang dibatasi', async () => {
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await t.call(null, 'POST', '/login', { email: 'x@uji.test', password: 'salah-salah' })).status;
    expect(last).toBe(429);
  });
  test('permintaan dari origin lain ditolak', async () => {
    const res = await t.call(t.admin, 'POST', '/logout', undefined, { origin: 'https://jahat.test', host: 'acara.test' });
    expect(res.status).toBe(403);
    expect((await t.call(t.admin, 'GET', '/me')).status).toBe(200);
  });
});

describe('peran', () => {
  test('admin tidak bisa menurunkan dirinya sendiri', async () => {
    const me = (await t.call(t.admin, 'GET', '/me')).body.id;
    expect((await t.call(t.admin, 'PATCH', `/users/${me}`, { role: 'crew' })).status).toBe(409);
  });
  test('koordinator tidak bisa membuat akun', async () => {
    const co = await t.login('coordinator@uji.test');
    const body = { name: 'Baru', email: 'baru@uji.test', role: 'admin', password: 'delapan-huruf' };
    expect((await t.call(co, 'POST', '/users', body)).status).toBe(403);
    expect((await t.call(t.admin, 'POST', '/users', body)).status).toBe(201);
    expect((await t.call(t.admin, 'POST', '/users', body)).status).toBe(409);
  });
  test('petugas hanya bisa membuka acara yang ditugaskan, tanpa data peserta', async () => {
    const e = await t.addEvent(t.admin);
    const userId = t.addUser('gate');
    const gate = await t.login('gate@uji.test');
    expect((await t.call(gate, 'GET', `/events/${e.id}`)).status).toBe(404);
    expect((await t.call(gate, 'GET', '/events')).body).toEqual([]);
    await t.call(t.admin, 'POST', `/events/${e.id}/members`, { userId, division: 'Gate', position: 'Pemindai', gateId: e.gateA });
    expect((await t.call(gate, 'GET', `/events/${e.id}`)).body.me).toMatchObject({ gateId: e.gateA, duty: 'off' });
    for (const path of ['tickets', 'tickets.csv', 'vendors', 'live', 'members', 'incidents']) {
      expect((await t.call(gate, 'GET', `/events/${e.id}/${path}`)).status, path).toBe(403);
    }
    expect((await t.call(gate, 'PATCH', `/events/${e.id}`, { name: 'Dibajak' })).status).toBe(403);
  });
  test('tanpa login ditolak', async () => {
    expect((await t.call(null, 'GET', '/events')).status).toBe(401);
  });
});

test('alamat palsu di X-Forwarded-For tidak mengakali pembatas login', async () => {
  const proxied = await setup({ trustProxy: 'loopback' });
  let last = 0;
  for (let i = 0; i < 11; i++) {
    last = (await proxied.call(null, 'POST', '/login', { email: 'x@uji.test', password: 'salah-salah' }, { 'x-forwarded-for': `10.0.0.${i}, 203.0.113.7` })).status;
  }
  expect(last).toBe(429);
  const other = await proxied.call(null, 'POST', '/login', { email: 'x@uji.test', password: 'salah-salah' }, { 'x-forwarded-for': '203.0.113.8' });
  expect(other.status).toBe(401);
  await proxied.app.close();
});
