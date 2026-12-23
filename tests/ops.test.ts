import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { MIN, setup, type Ctx } from './helpers.ts';

let t: Ctx;
let e: Awaited<ReturnType<Ctx['addEvent']>>;
beforeEach(async () => { t = await setup(); e = await t.addEvent(t.admin); });
afterEach(() => t.app.close());

const post = (path: string, body: unknown, who = t.admin) => t.call(who, 'POST', `/events/${e.id}/${path}`, body);
const patch = (path: string, body: unknown, who = t.admin) => t.call(who, 'PATCH', `/events/${e.id}/${path}`, body);
const get = async (path: string, who = t.admin) => (await t.call(who, 'GET', `/events/${e.id}/${path}`)).body;
async function member(role: 'gate' | 'crew', email: string, gateId: number | null = null) {
  const id = (await post('members', { userId: t.addUser(role, email), division: 'Umum', position: '', gateId })).body.id as number;
  return { id, cookie: await t.login(email) };
}

describe('panitia', () => {
  test('satu akun hanya bisa ditugaskan sekali per acara', async () => {
    const userId = t.addUser('crew');
    const body = { userId, division: 'A', position: '', gateId: null };
    expect((await post('members', body)).status).toBe(201);
    expect((await post('members', body)).status).toBe(409);
  });
  test('panitia boleh mengubah status dirinya, tidak divisinya atau orang lain', async () => {
    const a = await member('gate', 'a@uji.test');
    const b = await member('gate', 'b@uji.test');
    expect((await patch(`members/${a.id}`, { duty: 'on', gateId: e.gateB }, a.cookie)).status).toBe(200);
    expect((await patch(`members/${a.id}`, { division: 'Bos' }, a.cookie)).status).toBe(403);
    expect((await patch(`members/${b.id}`, { duty: 'on' }, a.cookie)).status).toBe(403);
  });
  test('memindahkan petugas hanya mengambil yang bertugas', async () => {
    const on = await member('gate', 'a@uji.test', e.gateA);
    await member('gate', 'b@uji.test', e.gateA);
    await patch(`members/${on.id}`, { duty: 'on' });
    expect((await post('move-staff', { fromGateId: e.gateA, toGateId: e.gateB, count: 2 })).status).toBe(409);
    const moved = await post('move-staff', { fromGateId: e.gateA, toGateId: e.gateB, count: 1 });
    expect(moved.body.names).toEqual(['Si gate']);
    expect((await get('members')).find((m: { id: number }) => m.id === on.id).gateId).toBe(e.gateB);
  });
});

test('perubahan petugas dicatat di gate asal dan tujuan', async () => {
  const a = await member('gate', 'a@uji.test', e.gateA);
  const changed = () => t.db.prepare('SELECT staff_changed_at at FROM gates WHERE event_id = ? ORDER BY code').all(e.id).map((g) => (g as { at: number | null }).at);
  expect(changed()).toEqual([null, null]);
  await patch(`members/${a.id}`, { duty: 'on' });
  const first = t.clock.now;
  expect(changed()).toEqual([first, null]);
  t.clock.now += MIN;
  await patch(`members/${a.id}`, { position: 'Kepala' });
  expect(changed()).toEqual([first, null]);
  await post('move-staff', { fromGateId: e.gateA, toGateId: e.gateB, count: 1 });
  expect(changed()).toEqual([t.clock.now, t.clock.now]);
  t.clock.now += MIN;
  await t.call(t.admin, 'DELETE', `/events/${e.id}/members/${a.id}`);
  expect(changed()).toEqual([t.clock.now - MIN, t.clock.now]);
});

describe('tugas', () => {
  const task = (over = {}) => ({ title: 'Pasang panggung', description: '', memberId: null, vendorId: null, priority: 'normal', dueAt: null, dependsOn: [], ...over });
  test('panitia hanya mengubah status tugasnya sendiri', async () => {
    const a = await member('crew', 'a@uji.test');
    const mine = (await post('tasks', task({ memberId: a.id }))).body.id;
    const other = (await post('tasks', task())).body.id;
    expect((await patch(`tasks/${mine}`, { status: 'done' }, a.cookie)).status).toBe(200);
    expect((await patch(`tasks/${mine}`, { title: 'Ganti' }, a.cookie)).status).toBe(403);
    expect((await patch(`tasks/${other}`, { status: 'done' }, a.cookie)).status).toBe(403);
    expect((await post('tasks', task(), a.cookie)).status).toBe(403);
    expect(await get('tasks', a.cookie)).toHaveLength(2);
  });
  test('prasyarat melingkar ditolak dan data lama utuh', async () => {
    const a = (await post('tasks', task())).body.id;
    const b = (await post('tasks', task({ dependsOn: [a] }))).body.id;
    const res = await patch(`tasks/${a}`, { title: 'Berubah', dependsOn: [b] });
    expect(res.status).toBe(409);
    expect((await get('tasks')).find((x: { id: number }) => x.id === a)).toMatchObject({ title: 'Pasang panggung', dependsOn: [] });
  });
  test('prasyarat, panitia, atau vendor dari acara lain ditolak', async () => {
    const other = await t.addEvent(t.admin, { name: 'Lain' });
    const foreign = (await t.call(t.admin, 'POST', `/events/${other.id}/tasks`, task())).body.id;
    expect((await post('tasks', task({ dependsOn: [foreign] }))).status).toBe(400);
    expect((await post('tasks', task({ memberId: 999 }))).status).toBe(400);
    expect((await post('tasks', task({ vendorId: 999 }))).status).toBe(400);
  });
});

describe('vendor dan gate', () => {
  test('waktu tiba dicatat saat statusnya berubah', async () => {
    const id = (await post('vendors', { name: 'Sound', category: 'Audio', contactName: '', phone: '', fee: 0, notes: '', arriveAt: t.clock.now })).body.id;
    await patch(`vendors/${id}`, { status: 'arrived' });
    expect((await get('vendors'))[0]).toMatchObject({ status: 'arrived', arrivedAt: t.clock.now });
    await patch(`vendors/${id}`, { status: 'confirmed' });
    expect((await get('vendors'))[0].arrivedAt).toBeNull();
  });
  test('jadwal acara yang terbalik ditolak', async () => {
    expect((await t.call(t.admin, 'PATCH', `/events/${e.id}`, { endsAt: 1000 })).status).toBe(400);
  });
  test('jenis tiket yang sudah terjual tidak bisa dihapus dan kuota tidak bisa di bawah penjualan', async () => {
    await t.register(e.slug, e.free, 'a@uji.test');
    await t.register(e.slug, e.free, 'b@uji.test');
    expect((await t.call(t.admin, 'DELETE', `/events/${e.id}/ticket-types/${e.free}`)).status).toBe(409);
    expect((await patch(`ticket-types/${e.free}`, { quota: 1 })).status).toBe(409);
    expect((await t.call(t.admin, 'DELETE', `/events/${e.id}/ticket-types/${e.vip}`)).status).toBe(204);
  });
});

describe('insiden', () => {
  test('dibuka sekali, bertahan saat berkedip, lalu ditutup setelah 60 detik', async () => {
    const id = (await post('vendors', { name: 'Tenda', category: '', contactName: '', phone: '', fee: 0, notes: '', arriveAt: t.clock.now - 5 * MIN })).body.id;
    await get('live');
    t.clock.now += 10_000;
    await get('live');
    const opened = (await get('incidents')).filter((i: { key: string }) => i.key === `vendor:${id}`);
    expect(opened).toHaveLength(1);
    expect(opened[0].closedAt).toBeNull();
    await patch(`vendors/${id}`, { status: 'arrived' });
    t.clock.now += 30_000;
    await get('live');
    expect((await get('incidents'))[0].closedAt).toBeNull();
    t.clock.now += 40_000;
    await get('live');
    expect((await get('incidents'))[0].closedAt).not.toBeNull();
  });
});

test('siaran live mengirim potret pertama lalu perubahan', async () => {
  await t.app.listen({ port: 0, host: '127.0.0.1' });
  const { port } = t.app.server.address() as { port: number };
  const ctl = new AbortController();
  const res = await fetch(`http://127.0.0.1:${port}/api/events/${e.id}/stream`, { headers: { cookie: t.admin }, signal: ctl.signal });
  expect(res.headers.get('content-type')).toContain('text/event-stream');
  const reader = res.body!.getReader();
  const read = async (needle: string) => {
    let text = '';
    while (!text.includes(needle)) text += new TextDecoder().decode((await reader.read()).value);
  };
  await read('"active":0');
  await t.register(e.slug, e.free);
  await read('"active":1');
  ctl.abort();
});
