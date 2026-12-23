import { beforeEach, expect, test } from 'vitest';
import type { ScanReply } from '../shared/api.ts';
import { ApiError } from '../src/api.ts';
import { ScanQueue, type ScanPayload } from '../src/scanQueue.ts';

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
}
const reply = (result: ScanReply['result']): ScanReply => ({ result, scannedAt: 0, holderName: 'A', typeName: 'B', checkedInAt: 0, checkedInGate: 'A' });

let storage: MemoryStorage;
let now: number;
let sent: ScanPayload[];
let respond: () => Promise<ScanReply>;
const make = () => new ScanQueue({ key: 'k', storage, now: () => now, send: (p) => { sent.push(p); return respond(); } });
const offline = () => Promise.reject(new ApiError(0, 'putus'));
beforeEach(() => { storage = new MemoryStorage(); now = 1000; sent = []; respond = async () => reply('accepted'); });

test('saat tersambung, hasil server langsung dipakai', async () => {
  const q = make();
  expect(await q.submit('K1', 1)).toMatchObject({ state: 'done', reply: { result: 'accepted' } });
  expect(q.pending).toBe(0);
});
test('saat putus, scan disimpan dan bertahan setelah halaman dimuat ulang', async () => {
  respond = offline;
  expect((await make().submit('K1', 1)).state).toBe('pending');
  now += 60_000;
  respond = async () => reply('accepted');
  const q = make();
  expect(q.pending).toBe(1);
  await q.flush();
  expect(q.pending).toBe(0);
  expect(sent[1]).toMatchObject({ code: 'K1', gateId: 1, clientId: sent[0]!.clientId, ageMs: 60_000 });
  expect(q.items[0]).toMatchObject({ state: 'done' });
});
test('kode yang sama selagi belum terkirim tidak diantrekan dua kali', async () => {
  respond = offline;
  const q = make();
  await q.submit('ABCDE-12345', 1);
  expect((await q.submit('abcde12345', 2)).state).toBe('repeat');
  expect(q.pending).toBe(1);
});
test('galat server dan sesi habis tetap menyimpan scan, penolakan isian tidak', async () => {
  const q = make();
  for (const status of [500, 502, 401, 429]) {
    respond = () => Promise.reject(new ApiError(status, 'x'));
    expect((await q.submit(`K${status}`, 1)).state).toBe('pending');
  }
  respond = () => Promise.reject(new ApiError(409, 'Acara selesai'));
  expect(await q.submit('K9', 1)).toMatchObject({ state: 'failed', error: 'Acara selesai' });
  expect(q.pending).toBe(4);
});
test('pengiriman berhenti pada kegagalan pertama dan tidak berjalan ganda', async () => {
  respond = offline;
  const q = make();
  await q.submit('K1', 1);
  await q.submit('K2', 1);
  sent = [];
  await Promise.all([q.flush(), q.flush()]);
  expect(sent).toHaveLength(1);
});
test('scan lebih tua dari 12 jam tetap bisa dikirim', async () => {
  respond = offline;
  const q = make();
  await q.submit('K1', 1);
  now += 20 * 3_600_000;
  respond = async () => reply('accepted');
  await q.flush();
  expect(sent.at(-1)!.ageMs).toBe(12 * 3_600_000);
});
test('penyimpanan rusak diabaikan', () => {
  storage.setItem('k', '{bukan json');
  expect(make().items).toEqual([]);
});
test('riwayat dibatasi tanpa membuang yang belum terkirim', async () => {
  respond = offline;
  const q = make();
  await q.submit('AWAL', 1);
  respond = async () => reply('accepted');
  for (let i = 0; i < 40; i++) await q.submit(`S${i}`, 1);
  expect(q.items.length).toBeLessThanOrEqual(21);
  expect(q.items.some((i) => i.code === 'AWAL')).toBe(true);
});
