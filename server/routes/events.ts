import { randomInt } from 'node:crypto';
import { z } from 'zod';
import type { EventDetail, EventSummary, Incident } from '../../shared/api.ts';
import type { Ctx } from '../app.ts';
import { HttpError, notFound, params, parse, text, time } from '../http.ts';
import { EVENT_COLUMNS, gatesOf, insert, isUnique, memberById, ticketTypesOf, update } from '../queries.ts';

const EventBody = z.object({
  name: text(120, 'Isi nama acara.'), description: text(2000), venue: text(200, 'Isi lokasi acara.'),
  gatesOpenAt: time, startsAt: time, endsAt: time,
  utcOffset: z.union([z.literal(7), z.literal(8), z.literal(9)], 'Pilih zona waktu.'),
  showRate: z.number('Isi perkiraan tingkat hadir.').min(0.01, 'Minimal 1%.').max(1, 'Maksimal 100%.'),
});
const EventPatch = EventBody.extend({ status: z.enum(['draft', 'open', 'closed', 'finished']) }).partial();
const GateBody = z.object({
  code: text(4, 'Isi kode gate, misalnya A.').transform((c) => c.toUpperCase()), name: text(60),
  ratePerStaff: z.number('Isi laju per petugas.').min(0.5, 'Minimal 0,5 orang per menit.').max(60, 'Maksimal 60 orang per menit.'),
});
const GatePatch = GateBody.extend({ isOpen: z.boolean() }).partial();
const TypeBody = z.object({
  name: text(60, 'Isi nama jenis tiket.'), price: z.number('Isi harga.').int('Tulis tanpa koma.').min(0, 'Tidak boleh minus.').max(1e9, 'Terlalu besar.'),
  quota: z.number('Isi kuota.').int('Tulis tanpa koma.').min(0, 'Tidak boleh minus.').max(100_000, 'Maksimal 100.000.'),
});

function checkSchedule(e: { gatesOpenAt: number; startsAt: number; endsAt: number }): void {
  if (e.gatesOpenAt > e.startsAt) throw new HttpError(400, 'Gate harus dibuka sebelum acara mulai.', { gatesOpenAt: 'Isi sebelum jam mulai.' });
  if (e.startsAt >= e.endsAt) throw new HttpError(400, 'Acara harus selesai setelah mulai.', { endsAt: 'Isi setelah jam mulai.' });
}

export function eventRoutes({ app, db, auth, live }: Ctx): void {
  app.get('/api/events', async (req) => {
    const user = auth.user(req);
    const manages = user.role === 'admin' || user.role === 'coordinator';
    return db.prepare(`SELECT ${EVENT_COLUMNS},
      (SELECT count(*) FROM tickets t WHERE t.event_id = e.id AND t.status = 'active') active,
      (SELECT count(checked_in_at) FROM tickets t WHERE t.event_id = e.id AND t.status = 'active') checkedIn
      FROM events e WHERE ? OR e.id IN (SELECT event_id FROM members WHERE user_id = ?)
      ORDER BY e.status = 'finished', e.starts_at`).all(Number(manages), user.id) as EventSummary[];
  });
  app.post('/api/events', async (req, reply) => {
    auth.user(req, 'admin', 'coordinator');
    const b = parse(EventBody, req.body);
    checkSchedule(b);
    const base = b.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'acara';
    const taken = db.prepare('SELECT 1 FROM events WHERE slug = ?');
    let slug = base;
    while (taken.get(slug)) slug = `${base}-${randomInt(1000, 1_000_000)}`;
    const id = insert(db, 'events', {
      slug, name: b.name, description: b.description, venue: b.venue, gates_open_at: b.gatesOpenAt, starts_at: b.startsAt, ends_at: b.endsAt,
      utc_offset: b.utcOffset, show_rate: b.showRate,
    });
    return reply.status(201).send({ id });
  });
  app.get('/api/events/:id', async (req): Promise<EventDetail> => {
    const { id } = params(req, 'id');
    const { event, memberId } = auth.event(req, id, 'gate', 'crew');
    return { ...event, gates: gatesOf(db, id), ticketTypes: ticketTypesOf(db, id), me: memberId ? memberById(db, id, memberId) ?? null : null };
  });
  app.patch('/api/events/:id', async (req) => {
    const { id } = params(req, 'id');
    const { event } = auth.event(req, id);
    const b = parse(EventPatch, req.body);
    checkSchedule({ ...event, ...b });
    update(db, 'events', id, {
      name: b.name, description: b.description, venue: b.venue, gates_open_at: b.gatesOpenAt, starts_at: b.startsAt, ends_at: b.endsAt,
      utc_offset: b.utcOffset, show_rate: b.showRate, status: b.status,
    });
    live.touch(id);
    return { ok: true };
  });

  app.get('/api/events/:id/live', async (req) => {
    const { id } = params(req, 'id');
    auth.event(req, id);
    return live.snapshot(id);
  });
  app.get('/api/events/:id/stream', async (req, reply) => {
    const { id } = params(req, 'id');
    auth.event(req, id);
    reply.hijack();
    reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    live.watch(id, reply.raw, () => {
      const user = auth.current(req);
      return user?.role === 'admin' || user?.role === 'coordinator';
    });
  });
  app.get('/api/events/:id/incidents', async (req) => {
    const { id } = params(req, 'id');
    auth.event(req, id);
    return db.prepare(`SELECT id, key, severity, title, opened_at openedAt, last_seen_at lastSeenAt, closed_at closedAt
      FROM incidents WHERE event_id = ? ORDER BY opened_at DESC, id DESC LIMIT 100`).all(id) as Incident[];
  });

  const owned = (table: 'gates' | 'ticket_types', eventId: number, id: number, label: string) => {
    if (!db.prepare(`SELECT 1 FROM ${table} WHERE id = ? AND event_id = ?`).get(id, eventId)) throw notFound(label);
  };
  const uniqueGate = <T>(fn: () => T): T => {
    try {
      return fn();
    } catch (e) {
      if (isUnique(e)) throw new HttpError(409, 'Kode gate ini sudah dipakai.', { code: 'Pakai kode lain.' });
      throw e;
    }
  };
  app.post('/api/events/:id/gates', async (req, reply) => {
    const { id } = params(req, 'id');
    auth.event(req, id);
    const b = parse(GateBody, req.body);
    const gateId = uniqueGate(() => insert(db, 'gates', { event_id: id, code: b.code, name: b.name, rate_per_staff: b.ratePerStaff }));
    live.touch(id);
    return reply.status(201).send({ id: gateId });
  });
  app.patch('/api/events/:id/gates/:gid', async (req) => {
    const { id, gid } = params(req, 'id', 'gid');
    auth.event(req, id);
    owned('gates', id, gid, 'Gate');
    const b = parse(GatePatch, req.body);
    uniqueGate(() => update(db, 'gates', gid, { code: b.code, name: b.name, rate_per_staff: b.ratePerStaff, is_open: b.isOpen }));
    live.touch(id);
    return { ok: true };
  });
  app.delete('/api/events/:id/gates/:gid', async (req, reply) => {
    const { id, gid } = params(req, 'id', 'gid');
    auth.event(req, id);
    owned('gates', id, gid, 'Gate');
    if (db.prepare('SELECT 1 FROM scans WHERE gate_id = ? LIMIT 1').get(gid)) throw new HttpError(409, 'Gate ini sudah punya catatan scan. Tutup saja gate-nya.');
    db.prepare('DELETE FROM gates WHERE id = ?').run(gid);
    live.touch(id);
    return reply.status(204).send();
  });

  app.post('/api/events/:id/ticket-types', async (req, reply) => {
    const { id } = params(req, 'id');
    auth.event(req, id);
    const b = parse(TypeBody, req.body);
    return reply.status(201).send({ id: insert(db, 'ticket_types', { event_id: id, name: b.name, price: b.price, quota: b.quota }) });
  });
  app.patch('/api/events/:id/ticket-types/:tid', async (req) => {
    const { id, tid } = params(req, 'id', 'tid');
    auth.event(req, id);
    const type = ticketTypesOf(db, id).find((t) => t.id === tid);
    if (!type) throw notFound('Jenis tiket');
    const b = parse(TypeBody.partial(), req.body);
    if (b.quota !== undefined && b.quota < type.sold) throw new HttpError(409, `Sudah terjual ${type.sold}. Kuota tidak bisa lebih kecil.`, { quota: `Minimal ${type.sold}.` });
    if (b.price !== undefined && b.price !== type.price && type.sold > 0) throw new HttpError(409, 'Harga tidak bisa diubah setelah ada tiket terjual.', { price: 'Buat jenis tiket baru.' });
    update(db, 'ticket_types', tid, b);
    return { ok: true };
  });
  app.delete('/api/events/:id/ticket-types/:tid', async (req, reply) => {
    const { id, tid } = params(req, 'id', 'tid');
    auth.event(req, id);
    owned('ticket_types', id, tid, 'Jenis tiket');
    if (db.prepare('SELECT 1 FROM tickets WHERE ticket_type_id = ? LIMIT 1').get(tid)) throw new HttpError(409, 'Jenis tiket ini sudah dipakai peserta. Ubah kuotanya bila ingin menutup penjualan.');
    db.prepare('DELETE FROM ticket_types WHERE id = ?').run(tid);
    return reply.status(204).send();
  });
}
