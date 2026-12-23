import { afterEach, beforeEach, expect, test } from 'vitest';
import { MIN, START, setup, type Ctx } from './helpers.ts';

let t: Ctx;
let e: Awaited<ReturnType<Ctx['addEvent']>>;
beforeEach(async () => { t = await setup(); e = await t.addEvent(t.admin); });
afterEach(() => t.app.close());

test('tiket gratis langsung aktif dan halamannya bisa dibuka', async () => {
  const res = await t.register(e.slug, e.free);
  expect(res.status).toBe(201);
  expect(res.body.code).toMatch(/^[0-9A-Z]{5}-[0-9A-Z]{5}$/);
  const ticket = await t.call(null, 'GET', `/public/tickets/${res.body.code}`);
  expect(ticket.body).toMatchObject({ holderName: 'Peserta Uji', payment: 'free', typeName: 'Umum' });
  expect(JSON.stringify(ticket.body)).not.toContain('peserta@uji.test');
});
test('pendaftar kuota terakhir yang bersamaan hanya satu yang berhasil', async () => {
  const both = await Promise.all([t.register(e.slug, e.vip, 'a@uji.test'), t.register(e.slug, e.vip, 'b@uji.test')]);
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(both.find((r) => r.status === 409)!.body.error).toContain('habis');
});
test('satu email maksimal 5 tiket aktif', async () => {
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await t.register(e.slug, e.free, i % 2 ? 'SAMA@uji.test' : 'sama@uji.test')).status);
  expect(codes).toEqual([201, 201, 201, 201, 201]);
  expect((await t.register(e.slug, e.free, 'sama@uji.test')).status).toBe(409);
});
test('isian salah menunjuk kolomnya', async () => {
  const res = await t.call(null, 'POST', `/public/events/${e.slug}/register`, { ticketTypeId: e.free, holderName: ' ', email: 'bukan-email', phone: '', organization: '' });
  expect(res.status).toBe(400);
  expect(Object.keys(res.body.fields).sort()).toEqual(['email', 'holderName']);
});
test('acara yang belum dibuka atau sudah lewat tidak bisa didaftari', async () => {
  await t.call(t.admin, 'PATCH', `/events/${e.id}`, { status: 'draft' });
  expect((await t.call(null, 'GET', `/public/events/${e.slug}`)).status).toBe(404);
  expect((await t.register(e.slug, e.free)).status).toBe(404);
  await t.call(t.admin, 'PATCH', `/events/${e.id}`, { status: 'open' });
  t.clock.now = START + 300 * MIN;
  expect((await t.register(e.slug, e.free)).status).toBe(409);
});
test('peserta disebar ke gate dengan beban terkecil', async () => {
  for (let i = 0; i < 4; i++) await t.register(e.slug, e.free, `p${i}@uji.test`);
  const rows = (await t.call(t.admin, 'GET', `/events/${e.id}/tickets`)).body.items;
  expect(rows.map((r: { gateCode: string }) => r.gateCode).sort()).toEqual(['A', 'A', 'B', 'B']);
});
test('membatalkan tiket mengembalikan kuota, dan pemulihan tetap memeriksa kuota', async () => {
  await t.register(e.slug, e.vip, 'a@uji.test');
  const id = (await t.call(t.admin, 'GET', `/events/${e.id}/tickets`)).body.items[0].id;
  await t.call(t.admin, 'PATCH', `/events/${e.id}/tickets/${id}`, { status: 'cancelled' });
  expect((await t.register(e.slug, e.vip, 'b@uji.test')).status).toBe(201);
  expect((await t.call(t.admin, 'PATCH', `/events/${e.id}/tickets/${id}`, { status: 'active' })).status).toBe(409);
});
test('pencarian memperlakukan tanda persen sebagai huruf biasa', async () => {
  await t.register(e.slug, e.free);
  expect((await t.call(t.admin, 'GET', `/events/${e.id}/tickets?q=${encodeURIComponent('%')}`)).body.total).toBe(0);
  expect((await t.call(t.admin, 'GET', `/events/${e.id}/tickets?q=peserta`)).body.total).toBe(1);
});
test('CSV menetralkan rumus', async () => {
  await t.call(null, 'POST', `/public/events/${e.slug}/register`, { ticketTypeId: e.free, holderName: '=HYPERLINK("x")', email: 'a@uji.test', phone: '+62812', organization: 'PT "A", B' });
  const csv = (await t.call(t.admin, 'GET', `/events/${e.id}/tickets.csv`)).body as string;
  expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  expect(csv).toContain(`"'+62812"`);
  expect(csv).toContain('"PT ""A"", B"');
});

test('ratusan peserta di satu jaringan tetap bisa mendaftar dan membuka tiketnya', async () => {
  await t.call(t.admin, 'PATCH', `/events/${e.id}/ticket-types/${e.free}`, { quota: 500 });
  const statuses = new Set<number>();
  let code = '';
  for (let i = 0; i < 200; i++) {
    const res = await t.register(e.slug, e.free, `p${i}@uji.test`);
    statuses.add(res.status);
    code = res.body.code ?? code;
  }
  for (let i = 0; i < 300; i++) statuses.add((await t.call(null, 'GET', `/public/tickets/${code}`)).status);
  expect([...statuses]).toEqual([201, 200]);
});
test('menebak kode tiket dibatasi', async () => {
  let last = 0;
  for (let i = 0; i < 121; i++) last = (await t.call(null, 'GET', '/public/tickets/ZZZZZ-ZZZZZ')).status;
  expect(last).toBe(429);
});
