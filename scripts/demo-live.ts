/** Memperagakan keramaian di gate lewat API yang sama dengan aplikasi. Hentikan dengan Ctrl+C. */
import { randomUUID } from 'node:crypto';
import type { EventSummary, LiveSnapshot, TicketRow } from '../shared/api.ts';

const BASE = process.env.API ?? 'http://127.0.0.1:8787';
const STEP_MS = 2_000;
const REPORT_EVERY = 20;
/** Peserta datang per menit di tiap gate. */
const ARRIVAL: Record<string, number> = { A: 9, B: 9.5, C: 6.5, D: 3.5 };

let cookie = '';
async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
  return await res.json() as T;
}

await api('POST', '/login', { email: 'koordinator@eventops.test', password: 'password' });
const event = (await api<EventSummary[]>('GET', '/events')).find((e) => e.slug === 'medan-suara-fest');
if (!event) throw new Error('Jalankan npm run seed lebih dulu.');
const waiting: string[] = [];
for (let page = 1; ; page++) {
  const { items } = await api<{ items: TicketRow[] }>('GET', `/events/${event.id}/tickets?filter=out&page=${page}`);
  if (!items.length) break;
  waiting.push(...items.filter((t) => t.payment !== 'pending').map((t) => t.code));
}
console.log(`${event.name}: ${waiting.length} peserta belum masuk. Buka ruang kendali untuk melihatnya.`);

const queues = new Map<number, number>();
const credit = new Map<number, number>();
for (let step = 0; waiting.length; step++) {
  const live = await api<LiveSnapshot>('GET', `/events/${event.id}/live`);
  await Promise.all(live.analysis.gates.filter((g) => g.isOpen).map(async (g) => {
    const share = STEP_MS / 60_000;
    const queue = (queues.get(g.id) ?? g.queue ?? 0) + (ARRIVAL[g.code] ?? 5) * share * (0.6 + Math.random() * 0.8);
    const ready = (credit.get(g.id) ?? 0) + g.capacity * 0.95 * share;
    const served = Math.min(Math.floor(ready), Math.floor(queue), waiting.length);
    credit.set(g.id, Math.min(ready - served, 2));
    queues.set(g.id, queue - served);
    for (const code of waiting.splice(0, served)) {
      await api('POST', `/events/${event.id}/scan`, { code, gateId: g.id, clientId: randomUUID(), ageMs: 0 });
    }
    if (step % REPORT_EVERY === 0) await api('POST', `/events/${event.id}/queue`, { gateId: g.id, count: Math.round(queues.get(g.id)!) });
  }));
  await new Promise((r) => setTimeout(r, STEP_MS));
}
console.log('Semua peserta sudah masuk.');
