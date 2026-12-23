import { z } from 'zod';
import type { TicketRow } from '../../shared/api.ts';
import { formatShort } from '../../shared/time.ts';
import type { Ctx } from '../app.ts';
import { HttpError, notFound, params, parse } from '../http.ts';
import { ticketTypesOf, update } from '../queries.ts';

const PAGE = 50;
const Query = z.object({
  q: z.string().trim().max(100).optional(),
  filter: z.enum(['all', 'in', 'out', 'pending', 'cancelled']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).optional(),
});
const Patch = z.object({ payment: z.enum(['pending', 'paid']), status: z.enum(['active', 'cancelled']) }).partial();
const FILTERS = {
  all: '1', in: 't.checked_in_at IS NOT NULL', out: "t.checked_in_at IS NULL AND t.status = 'active'",
  pending: "t.payment = 'pending' AND t.status = 'active'", cancelled: "t.status = 'cancelled'",
};
const ROW = `SELECT t.id, t.code, t.holder_name holderName, t.email, t.phone, t.organization, tt.name typeName, tt.price, t.payment, t.status,
  g.code gateCode, t.checked_in_at checkedInAt, t.created_at createdAt
  FROM tickets t JOIN ticket_types tt ON tt.id = t.ticket_type_id LEFT JOIN gates g ON g.id = t.gate_id WHERE t.event_id = ?`;

/** Sel yang diawali tanda ini bisa dijalankan sebagai rumus oleh aplikasi lembar kerja. */
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;

export function ticketRoutes({ app, db, auth, live }: Ctx): void {
  app.get('/api/events/:id/tickets', async (req) => {
    const { id } = params(req, 'id');
    auth.event(req, id);
    const { q, filter = 'all', page = 1 } = parse(Query, req.query);
    const like = `%${(q ?? '').replace(/[\\%_]/g, '\\$&')}%`;
    const where = ` AND ${FILTERS[filter]} AND (t.holder_name LIKE ? ESCAPE '\\' OR t.email LIKE ? ESCAPE '\\' OR t.code LIKE ? ESCAPE '\\')`;
    const args = [id, like, like, like];
    const { total } = db.prepare(`SELECT count(*) total FROM tickets t WHERE t.event_id = ?${where}`).get(...args) as { total: number };
    const items = db.prepare(`${ROW}${where} ORDER BY t.id DESC LIMIT ${PAGE} OFFSET ?`).all(...args, (page - 1) * PAGE) as TicketRow[];
    return { items, total, pageSize: PAGE };
  });

  app.patch('/api/events/:id/tickets/:tid', async (req) => {
    const { id, tid } = params(req, 'id', 'tid');
    auth.event(req, id);
    const b = parse(Patch, req.body);
    db.transaction(() => {
      const t = db.prepare('SELECT ticket_type_id typeId, payment, status, checked_in_at checkedInAt FROM tickets WHERE id = ? AND event_id = ?')
        .get(tid, id) as { typeId: number; payment: string; status: string; checkedInAt: number | null } | undefined;
      if (!t) throw notFound('Tiket');
      if (t.checkedInAt !== null) throw new HttpError(409, 'Peserta sudah masuk, jadi tiketnya tidak bisa diubah.');
      if (b.payment && t.payment === 'free') throw new HttpError(409, 'Tiket gratis tidak punya status pembayaran.');
      if (b.status === 'active' && t.status === 'cancelled') {
        const type = ticketTypesOf(db, id).find((x) => x.id === t.typeId)!;
        if (type.sold >= type.quota) throw new HttpError(409, `Kuota ${type.name} sudah penuh.`);
      }
      update(db, 'tickets', tid, { payment: b.payment, status: b.status });
    }).immediate();
    live.touch(id);
    return { ok: true };
  });

  app.get('/api/events/:id/tickets.csv', async (req, reply) => {
    const { id } = params(req, 'id');
    const { event } = auth.event(req, id);
    const rows = db.prepare(`${ROW} ORDER BY t.id`).all(id) as TicketRow[];
    const payment = { free: 'Gratis', pending: 'Belum lunas', paid: 'Lunas' };
    const lines = rows.map((r) => [
      r.code, r.holderName, r.email, r.phone, r.organization, r.typeName, payment[r.payment], r.status === 'active' ? 'Aktif' : 'Dibatalkan',
      r.gateCode ?? '', r.checkedInAt ? formatShort(r.checkedInAt, event.utcOffset) : '',
    ].map(cell).join(','));
    const head = ['Kode', 'Nama', 'Email', 'Telepon', 'Instansi', 'Jenis tiket', 'Pembayaran', 'Status', 'Gate', 'Masuk'].map(cell).join(',');
    return reply.header('Content-Type', 'text/csv; charset=utf-8').header('Content-Disposition', `attachment; filename="peserta-${event.slug}.csv"`)
      .send(`\uFEFF${[head, ...lines].join('\r\n')}\r\n`);
  });
}
