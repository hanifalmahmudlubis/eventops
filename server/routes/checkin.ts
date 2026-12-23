import { z } from 'zod';
import type { ScanReply } from '../../shared/api.ts';
import { normalizeCode } from '../../shared/code.ts';
import type { ScanResult } from '../../shared/types.ts';
import type { Ctx } from '../app.ts';
import { HttpError, id, params, parse } from '../http.ts';
import { insert } from '../queries.ts';

const MAX_AGE_MS = 12 * 3_600_000;
const Scan = z.object({
  code: z.string().max(500), gateId: id, clientId: z.uuid(),
  /** Umur scan menurut perangkat. Dipakai alih-alih jam perangkat, yang bisa meleset. */
  ageMs: z.number().int().min(0).max(MAX_AGE_MS),
});
const Queue = z.object({ gateId: id, count: z.number('Isi jumlah orang.').int().min(0).max(5000, 'Maksimal 5.000 orang.') });

interface Found {
  id: number; eventId: number; holderName: string; typeName: string; payment: string; status: string; checkedInAt: number | null; checkedInGate: string | null;
}

export function checkinRoutes({ app, db, now, auth, live }: Ctx): void {
  const checkGate = (eventId: number, gateId: number) => {
    if (!db.prepare('SELECT 1 FROM gates WHERE id = ? AND event_id = ?').get(gateId, eventId)) throw new HttpError(400, 'Pilih gate acara ini.', { gateId: 'Pilih gate.' });
  };

  app.post('/api/events/:id/scan', async (req) => {
    const { id: eventId } = params(req, 'id');
    const { user, event } = auth.event(req, eventId, 'gate');
    const b = parse(Scan, req.body);
    const reply = db.transaction((): ScanReply => {
      const earlier = db.prepare('SELECT reply FROM scans WHERE client_id = ? AND event_id = ?').get(b.clientId, eventId) as { reply: string } | undefined;
      if (earlier) return JSON.parse(earlier.reply) as ScanReply;
      if (event.status !== 'open' && event.status !== 'closed') throw new HttpError(409, 'Check-in hanya berjalan saat acara dibuka.');
      checkGate(eventId, b.gateId);

      const scannedAt = now() - b.ageMs;
      const code = normalizeCode(b.code);
      const ticket = code ? db.prepare(`SELECT t.id, t.event_id eventId, t.holder_name holderName, tt.name typeName, t.payment, t.status,
        t.checked_in_at checkedInAt, g.code checkedInGate FROM tickets t JOIN ticket_types tt ON tt.id = t.ticket_type_id
        LEFT JOIN gates g ON g.id = t.checked_in_gate_id WHERE t.code = ?`).get(code) as Found | undefined : undefined;

      const result = judge(ticket);
      const own = ticket?.eventId === eventId ? ticket : undefined;
      const answer: ScanReply = {
        result, scannedAt, holderName: own?.holderName ?? null, typeName: own?.typeName ?? null,
        checkedInAt: own?.checkedInAt ?? null, checkedInGate: own?.checkedInGate ?? null,
      };
      insert(db, 'scans', {
        event_id: eventId, gate_id: b.gateId, ticket_id: own?.id ?? null, user_id: user.id, client_id: b.clientId, result,
        reply: JSON.stringify(answer), scanned_at: scannedAt,
      });
      return answer;

      function judge(t: Found | undefined): ScanResult {
        if (!t) return 'unknown';
        if (t.eventId !== eventId) return 'wrong_event';
        if (t.status === 'cancelled') return 'cancelled';
        if (t.payment === 'pending') return 'unpaid';
        const { changes } = db.prepare('UPDATE tickets SET checked_in_at = ?, checked_in_gate_id = ? WHERE id = ? AND checked_in_at IS NULL').run(scannedAt, b.gateId, t.id);
        return changes === 1 ? 'accepted' : 'duplicate';
      }
    }).immediate();
    live.touch(eventId);
    return reply;
  });

  app.post('/api/events/:id/queue', async (req, reply) => {
    const { id: eventId } = params(req, 'id');
    const { user } = auth.event(req, eventId, 'gate');
    const b = parse(Queue, req.body);
    checkGate(eventId, b.gateId);
    insert(db, 'queue_reports', { event_id: eventId, gate_id: b.gateId, user_id: user.id, count: b.count, reported_at: now() });
    live.touch(eventId);
    return reply.status(201).send({ ok: true });
  });
}
