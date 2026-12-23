import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { MIN, setup, type Ctx } from './helpers.ts';

let t: Ctx;
let e: Awaited<ReturnType<Ctx['addEvent']>>;
let gate: string;
let code: string;
beforeEach(async () => {
  t = await setup();
  e = await t.addEvent(t.admin);
  const userId = t.addUser('gate');
  gate = await t.login('gate@uji.test');
  await t.call(t.admin, 'POST', `/events/${e.id}/members`, { userId, division: 'Gate', position: '', gateId: e.gateA });
  code = (await t.register(e.slug, e.free)).body.code;
});
afterEach(() => t.app.close());

const scan = (c: string, over = {}) => t.call(gate, 'POST', `/events/${e.id}/scan`, { code: c, gateId: e.gateA, clientId: randomUUID(), ageMs: 0, ...over });

test('tiket diterima sekali, lalu ditolak dengan keterangan gate dan waktu', async () => {
  expect((await scan(code)).body).toMatchObject({ result: 'accepted', holderName: 'Peserta Uji', typeName: 'Umum' });
  const at = t.clock.now;
  t.clock.now += 5 * MIN;
  expect((await scan(code, { gateId: e.gateB })).body).toMatchObject({ result: 'duplicate', checkedInAt: at, checkedInGate: 'A' });
});
test('dua gate memindai bersamaan: hanya satu diterima', async () => {
  const r = await Promise.all([scan(code), scan(code, { gateId: e.gateB })]);
  expect(r.map((x) => x.body.result).sort()).toEqual(['accepted', 'duplicate']);
});
test('kode dikenali dalam huruf kecil, dengan spasi, tanpa strip, atau berupa alamat', async () => {
  const forms = [` ${code.toLowerCase()} `, code.replace('-', ''), code.replace('-', ' '), `https://acara.test/t/${code}?utm=x`];
  for (const form of forms) expect((await scan(form)).body.result, form).toMatch(/accepted|duplicate/);
});
test('belum lunas, dibatalkan, acara lain, dan tidak dikenal', async () => {
  const vip = (await t.register(e.slug, e.vip, 'vip@uji.test')).body.code;
  expect((await scan(vip)).body.result).toBe('unpaid');
  const row = (await t.call(t.admin, 'GET', `/events/${e.id}/tickets?q=vip@uji`)).body.items[0];
  await t.call(t.admin, 'PATCH', `/events/${e.id}/tickets/${row.id}`, { payment: 'paid' });
  await t.call(t.admin, 'PATCH', `/events/${e.id}/tickets/${row.id}`, { status: 'cancelled' });
  expect((await scan(vip)).body.result).toBe('cancelled');
  const other = await t.addEvent(t.admin, { name: 'Acara Lain' });
  const foreign = (await t.register(other.slug, other.free)).body.code;
  const res = (await scan(foreign)).body;
  expect(res.result).toBe('wrong_event');
  expect(res.holderName).toBeNull();
  expect((await scan('ZZZZZ-ZZZZZ')).body.result).toBe('unknown');
  expect((await scan('halo')).body.result).toBe('unknown');
});
test('pengiriman ulang scan offline tidak tercatat ganda dan memakai waktu asli', async () => {
  const clientId = randomUUID();
  const first = await scan(code, { clientId, ageMs: 7 * MIN });
  const again = await scan(code, { clientId, ageMs: 9 * MIN });
  expect(first.body).toMatchObject({ result: 'accepted', scannedAt: t.clock.now - 7 * MIN });
  expect(again.body).toEqual(first.body);
  expect(t.db.prepare('SELECT count(*) n FROM scans').get()).toEqual({ n: 1 });
});
test('umur scan yang tidak masuk akal ditolak', async () => {
  expect((await scan(code, { ageMs: -5 })).status).toBe(400);
  expect((await scan(code, { ageMs: 48 * 60 * MIN })).status).toBe(400);
});
test('gate acara lain ditolak', async () => {
  const other = await t.addEvent(t.admin, { name: 'Acara Lain' });
  expect((await scan(code, { gateId: other.gateA })).status).toBe(400);
});
test('acara selesai tidak menerima scan', async () => {
  await t.call(t.admin, 'PATCH', `/events/${e.id}`, { status: 'finished' });
  expect((await scan(code)).status).toBe(409);
});
test('tiket yang sudah masuk tidak bisa dibatalkan', async () => {
  await scan(code);
  const id = (await t.call(t.admin, 'GET', `/events/${e.id}/tickets`)).body.items[0].id;
  expect((await t.call(t.admin, 'PATCH', `/events/${e.id}/tickets/${id}`, { status: 'cancelled' })).status).toBe(409);
});
test('laporan antrean tampil di ruang kendali', async () => {
  const me = (await t.call(gate, 'GET', `/events/${e.id}`)).body.me;
  expect((await t.call(gate, 'PATCH', `/events/${e.id}/members/${me.id}`, { duty: 'on' })).status).toBe(200);
  for (let i = 0; i < 11; i++) await t.register(e.slug, e.free, `q${i}@uji.test`);
  expect((await t.call(gate, 'POST', `/events/${e.id}/queue`, { gateId: e.gateA, count: 12 })).status).toBe(201);
  const live = (await t.call(t.admin, 'GET', `/events/${e.id}/live`)).body;
  expect(live.analysis.gates[0]).toMatchObject({ code: 'A', queue: 12, staff: 1, status: 'clear' });
  expect(live.stats).toMatchObject({ active: 12, checkedIn: 0 });
});

test('grafik kedatangan menghitung scan diterima per 5 menit', async () => {
  const second = (await t.register(e.slug, e.free, 'dua@uji.test')).body.code;
  await scan(code, { ageMs: 12 * MIN });
  await scan(second, { ageMs: 11 * MIN });
  await scan(second);
  const { arrivals } = (await t.call(t.admin, 'GET', `/events/${e.id}/live`)).body;
  expect(arrivals).toHaveLength(6);
  expect(arrivals.map((a: { count: number }) => a.count)).toEqual([0, 0, 0, 2, 0, 0]);
});
