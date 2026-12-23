import { randomInt } from 'node:crypto';
import { z } from 'zod';
import type { EventInfo, PublicEvent, PublicTicket } from '../../shared/api.ts';
import { CODE_ALPHABET, normalizeCode } from '../../shared/code.ts';
import type { Ctx } from '../app.ts';
import { HttpError, RateLimiter, email, id, notFound, parse, text } from '../http.ts';
import { EVENT_COLUMNS, insert, ticketTypesOf } from '../queries.ts';

const MAX_PER_EMAIL = 5;
const Register = z.object({
  ticketTypeId: id, holderName: text(100, 'Isi nama lengkap.'), email, phone: text(30), organization: text(100),
});

export function newCode(): string {
  const chars = Array.from({ length: 10 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
  return `${chars.slice(0, 5)}-${chars.slice(5)}`;
}

export function publicRoutes({ app, db, now, live }: Ctx): void {
  // Longgar karena satu kampus atau kantor sering berbagi satu alamat IP.
  const registrations = new RateLimiter(300, 10 * 60_000);
  // Hanya kode yang salah yang dihitung, supaya peserta di jaringan acara selalu bisa menampilkan QR-nya.
  const wrongCodes = new RateLimiter(120, 60_000);

  const openEvent = (slug: string) => {
    const event = db.prepare(`SELECT ${EVENT_COLUMNS} FROM events e WHERE e.slug = ? AND e.status = 'open'`).get(slug) as EventInfo | undefined;
    if (!event) throw notFound('Acara');
    return event;
  };
  const present = ({ id: eventId, showRate: _s, status: _t, ...e }: EventInfo): PublicEvent => ({
    ...e,
    ticketTypes: ticketTypesOf(db, eventId).map((t) => ({ id: t.id, name: t.name, price: t.price, left: Math.max(0, t.quota - t.sold) })),
  });

  app.get('/api/public/events', async () => {
    const rows = db.prepare(`SELECT ${EVENT_COLUMNS} FROM events e WHERE e.status = 'open' AND e.ends_at > ? ORDER BY e.starts_at`).all(now()) as EventInfo[];
    return rows.map(present);
  });
  app.get<{ Params: { slug: string } }>('/api/public/events/:slug', async (req) => present(openEvent(req.params.slug)));

  app.post<{ Params: { slug: string } }>('/api/public/events/:slug/register', async (req, reply) => {
    registrations.check(req.ip, now());
    const body = parse(Register, req.body);
    const event = openEvent(req.params.slug);
    if (now() >= event.endsAt) throw new HttpError(409, 'Acara ini sudah selesai.');
    const code = db.transaction(() => {
      const type = ticketTypesOf(db, event.id).find((t) => t.id === body.ticketTypeId);
      if (!type) throw new HttpError(400, 'Pilih jenis tiket yang tersedia.', { ticketTypeId: 'Pilih jenis tiket.' });
      if (type.sold >= type.quota) throw new HttpError(409, `Tiket ${type.name} sudah habis.`, { ticketTypeId: 'Sudah habis. Pilih jenis lain.' });
      const { n } = db.prepare("SELECT count(*) n FROM tickets WHERE event_id = ? AND email = ? AND status = 'active'").get(event.id, body.email) as { n: number };
      if (n >= MAX_PER_EMAIL) throw new HttpError(409, `Satu email maksimal ${MAX_PER_EMAIL} tiket.`, { email: 'Pakai email lain.' });
      const ticketCode = newCode();
      insert(db, 'tickets', {
        event_id: event.id, ticket_type_id: type.id, code: ticketCode, holder_name: body.holderName, email: body.email, phone: body.phone,
        organization: body.organization, payment: type.price > 0 ? 'pending' : 'free', gate_id: lightestGate(event.id), created_at: now(),
      });
      return ticketCode;
    }).immediate();
    live.touch(event.id);
    return reply.status(201).send({ code });
  });

  /** Gate dengan beban terkecil menurut kapasitas petugas yang ditempatkan. */
  function lightestGate(eventId: number): number | null {
    const row = db.prepare(`SELECT g.id FROM gates g WHERE g.event_id = ? AND g.is_open = 1 ORDER BY
      (SELECT count(*) FROM tickets t WHERE t.gate_id = g.id AND t.status = 'active') /
      (g.rate_per_staff * max(1, (SELECT count(*) FROM members m WHERE m.gate_id = g.id))), g.code LIMIT 1`).get(eventId) as { id: number } | undefined;
    return row?.id ?? null;
  }

  app.get<{ Params: { code: string } }>('/api/public/tickets/:code', async (req) => {
    const code = normalizeCode(req.params.code);
    const ticket = code && db.prepare(`SELECT t.code, t.holder_name holderName, tt.name typeName, tt.price, t.payment, t.status, t.checked_in_at checkedInAt,
      g.code gateCode, g.name gateName, e.name eventName, e.venue, e.starts_at startsAt, e.gates_open_at gatesOpenAt, e.utc_offset utcOffset, e.slug
      FROM tickets t JOIN ticket_types tt ON tt.id = t.ticket_type_id JOIN events e ON e.id = t.event_id LEFT JOIN gates g ON g.id = t.gate_id
      WHERE t.code = ?`).get(code);
    if (!ticket) {
      wrongCodes.check(req.ip, now());
      throw notFound('Tiket');
    }
    return ticket as PublicTicket;
  });
}
