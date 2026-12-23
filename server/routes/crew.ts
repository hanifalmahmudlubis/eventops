import { z } from 'zod';
import type { Ctx } from '../app.ts';
import { HttpError, id, notFound, params, parse, text } from '../http.ts';
import { insert, isUnique, memberById, membersOf, update } from '../queries.ts';

const duty = z.enum(['off', 'on', 'break', 'done'], 'Pilih status.');
const MemberBody = z.object({ userId: id, division: text(60, 'Isi divisi.'), position: text(60), gateId: id.nullable() });
const MemberPatch = MemberBody.omit({ userId: true }).extend({ duty }).partial();
const Move = z.object({ fromGateId: id, toGateId: id, count: z.number().int().min(1).max(20) });

export function crewRoutes({ app, db, now, auth, live }: Ctx): void {
  const checkGate = (eventId: number, gateId: number | null | undefined) => {
    if (gateId && !db.prepare('SELECT 1 FROM gates WHERE id = ? AND event_id = ?').get(gateId, eventId)) throw new HttpError(400, 'Pilih gate acara ini.', { gateId: 'Pilih gate.' });
  };

  /** Menjalankan perubahan panitia dan mencatat gate mana yang jumlah petugasnya jadi berbeda. */
  const changingStaff = <T>(eventId: number, change: () => T): T => db.transaction(() => {
    const count = () => new Map((db.prepare(`SELECT g.id, count(m.id) n FROM gates g LEFT JOIN members m ON m.gate_id = g.id AND m.duty = 'on'
      WHERE g.event_id = ? GROUP BY g.id`).all(eventId) as { id: number; n: number }[]).map((g) => [g.id, g.n]));
    const before = count();
    const result = change();
    for (const [gateId, n] of count()) if (n !== before.get(gateId)) update(db, 'gates', gateId, { staff_changed_at: now() });
    return result;
  }).immediate();

  app.get('/api/events/:id/members', async (req) => {
    const { id: eventId } = params(req, 'id');
    auth.event(req, eventId);
    return membersOf(db, eventId);
  });
  app.post('/api/events/:id/members', async (req, reply) => {
    const { id: eventId } = params(req, 'id');
    auth.event(req, eventId);
    const b = parse(MemberBody, req.body);
    checkGate(eventId, b.gateId);
    if (!db.prepare('SELECT 1 FROM users WHERE id = ? AND active = 1').get(b.userId)) throw new HttpError(400, 'Pilih akun yang aktif.', { userId: 'Pilih akun.' });
    try {
      const memberId = insert(db, 'members', { event_id: eventId, user_id: b.userId, division: b.division, position: b.position, gate_id: b.gateId });
      live.touch(eventId);
      return await reply.status(201).send({ id: memberId });
    } catch (e) {
      if (isUnique(e)) throw new HttpError(409, 'Akun ini sudah ditugaskan di acara ini.', { userId: 'Sudah ditugaskan.' });
      throw e;
    }
  });
  app.patch('/api/events/:id/members/:mid', async (req) => {
    const { id: eventId, mid } = params(req, 'id', 'mid');
    const { manages, memberId } = auth.event(req, eventId, 'gate', 'crew');
    const b = parse(MemberPatch, req.body);
    if (!manages && (memberId !== mid || b.division !== undefined || b.position !== undefined)) {
      throw new HttpError(403, 'Kamu hanya bisa mengubah status tugas dan gate milikmu sendiri.');
    }
    if (!memberById(db, eventId, mid)) throw notFound('Panitia');
    checkGate(eventId, b.gateId);
    changingStaff(eventId, () => update(db, 'members', mid, { division: b.division, position: b.position, gate_id: b.gateId, duty: b.duty }));
    live.touch(eventId);
    return { ok: true };
  });
  app.delete('/api/events/:id/members/:mid', async (req, reply) => {
    const { id: eventId, mid } = params(req, 'id', 'mid');
    auth.event(req, eventId);
    if (!memberById(db, eventId, mid)) throw notFound('Panitia');
    changingStaff(eventId, () => db.prepare('DELETE FROM members WHERE id = ?').run(mid));
    live.touch(eventId);
    return reply.status(204).send();
  });

  app.post('/api/events/:id/move-staff', async (req) => {
    const { id: eventId } = params(req, 'id');
    auth.event(req, eventId);
    const b = parse(Move, req.body);
    checkGate(eventId, b.fromGateId);
    checkGate(eventId, b.toGateId);
    const names = changingStaff(eventId, () => {
      const staff = db.prepare(`SELECT m.id, u.name FROM members m JOIN users u ON u.id = m.user_id
        WHERE m.event_id = ? AND m.gate_id = ? AND m.duty = 'on' ORDER BY m.id DESC LIMIT ?`).all(eventId, b.fromGateId, b.count) as { id: number; name: string }[];
      if (staff.length < b.count) throw new HttpError(409, 'Petugas di gate asal sudah berubah. Lihat saran terbaru di ruang kendali.');
      for (const s of staff) update(db, 'members', s.id, { gate_id: b.toGateId });
      return staff.map((s) => s.name);
    });
    live.touch(eventId);
    return { names };
  });
}
