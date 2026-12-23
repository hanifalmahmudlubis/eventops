import { z } from 'zod';
import type { Vendor } from '../../shared/api.ts';
import { wouldCycle } from '../../shared/engine.ts';
import type { Ctx } from '../app.ts';
import { HttpError, id, notFound, params, parse, text, time } from '../http.ts';
import { depsOf, insert, tasksOf, update } from '../queries.ts';

const taskStatus = z.enum(['todo', 'doing', 'blocked', 'done']);
const TaskBody = z.object({
  title: text(140, 'Isi nama tugas.'), description: text(2000), memberId: id.nullable(), vendorId: id.nullable(),
  priority: z.enum(['low', 'normal', 'high']), dueAt: time.nullable(), dependsOn: z.array(id).max(50),
});
const TaskPatch = TaskBody.extend({ status: taskStatus }).partial();
const VendorBody = z.object({
  name: text(100, 'Isi nama vendor.'), category: text(60), contactName: text(100), phone: text(30),
  fee: z.number('Isi nilai kontrak.').int().min(0, 'Tidak boleh minus.').max(1e12), notes: text(2000), arriveAt: time.nullable(),
});
const VendorPatch = VendorBody.extend({ status: z.enum(['contacted', 'confirmed', 'arrived', 'done', 'cancelled']) }).partial();

export function workRoutes({ app, db, now, auth, live }: Ctx): void {
  const belongs = (table: 'members' | 'vendors' | 'tasks', eventId: number, rowId: number) =>
    db.prepare(`SELECT 1 FROM ${table} WHERE id = ? AND event_id = ?`).get(rowId, eventId) !== undefined;

  function checkLinks(eventId: number, b: { memberId?: number | null | undefined; vendorId?: number | null | undefined; dependsOn?: number[] | undefined }): void {
    if (b.memberId && !belongs('members', eventId, b.memberId)) throw new HttpError(400, 'Pilih panitia acara ini.', { memberId: 'Pilih panitia.' });
    if (b.vendorId && !belongs('vendors', eventId, b.vendorId)) throw new HttpError(400, 'Pilih vendor acara ini.', { vendorId: 'Pilih vendor.' });
    if (b.dependsOn?.some((d) => !belongs('tasks', eventId, d))) throw new HttpError(400, 'Pilih prasyarat dari acara ini.', { dependsOn: 'Pilih ulang.' });
  }
  function setDeps(eventId: number, taskId: number, dependsOn: number[]): void {
    db.prepare('DELETE FROM task_deps WHERE task_id = ?').run(taskId);
    const others = depsOf(db, eventId);
    for (const d of new Set(dependsOn)) {
      if (wouldCycle(others, taskId, d)) throw new HttpError(409, 'Prasyarat ini membuat tugas saling menunggu.', { dependsOn: 'Tugas itu sudah menunggu tugas ini.' });
      db.prepare('INSERT INTO task_deps VALUES (?, ?)').run(taskId, d);
    }
  }

  app.get('/api/events/:id/tasks', async (req) => {
    const { id: eventId } = params(req, 'id');
    auth.event(req, eventId, 'gate', 'crew');
    return tasksOf(db, eventId);
  });
  app.post('/api/events/:id/tasks', async (req, reply) => {
    const { id: eventId } = params(req, 'id');
    auth.event(req, eventId);
    const b = parse(TaskBody, req.body);
    checkLinks(eventId, b);
    const taskId = db.transaction(() => {
      const created = insert(db, 'tasks', {
        event_id: eventId, title: b.title, description: b.description, member_id: b.memberId, vendor_id: b.vendorId, priority: b.priority, due_at: b.dueAt,
      });
      setDeps(eventId, created, b.dependsOn);
      return created;
    }).immediate();
    live.touch(eventId);
    return reply.status(201).send({ id: taskId });
  });
  app.patch('/api/events/:id/tasks/:tid', async (req) => {
    const { id: eventId, tid } = params(req, 'id', 'tid');
    const { manages, memberId } = auth.event(req, eventId, 'gate', 'crew');
    const b = parse(TaskPatch, req.body);
    const task = db.prepare('SELECT member_id memberId FROM tasks WHERE id = ? AND event_id = ?').get(tid, eventId) as { memberId: number | null } | undefined;
    if (!task) throw notFound('Tugas');
    if (!manages && (task.memberId === null || task.memberId !== memberId || Object.keys(b).some((k) => k !== 'status'))) {
      throw new HttpError(403, 'Kamu hanya bisa mengubah status tugas milikmu.');
    }
    checkLinks(eventId, b);
    db.transaction(() => {
      update(db, 'tasks', tid, {
        title: b.title, description: b.description, member_id: b.memberId, vendor_id: b.vendorId, priority: b.priority, due_at: b.dueAt, status: b.status,
      });
      if (b.dependsOn) setDeps(eventId, tid, b.dependsOn);
    }).immediate();
    live.touch(eventId);
    return { ok: true };
  });
  app.delete('/api/events/:id/tasks/:tid', async (req, reply) => {
    const { id: eventId, tid } = params(req, 'id', 'tid');
    auth.event(req, eventId);
    if (!belongs('tasks', eventId, tid)) throw notFound('Tugas');
    db.prepare('DELETE FROM tasks WHERE id = ?').run(tid);
    live.touch(eventId);
    return reply.status(204).send();
  });

  app.get('/api/events/:id/vendors', async (req) => {
    const { id: eventId } = params(req, 'id');
    auth.event(req, eventId);
    return db.prepare(`SELECT id, name, category, contact_name contactName, phone, fee, notes, arrive_at arriveAt, arrived_at arrivedAt, status
      FROM vendors WHERE event_id = ? ORDER BY arrive_at IS NULL, arrive_at, name`).all(eventId) as Vendor[];
  });
  app.post('/api/events/:id/vendors', async (req, reply) => {
    const { id: eventId } = params(req, 'id');
    auth.event(req, eventId);
    const b = parse(VendorBody, req.body);
    const vendorId = insert(db, 'vendors', {
      event_id: eventId, name: b.name, category: b.category, contact_name: b.contactName, phone: b.phone, fee: b.fee, notes: b.notes, arrive_at: b.arriveAt,
    });
    live.touch(eventId);
    return reply.status(201).send({ id: vendorId });
  });
  app.patch('/api/events/:id/vendors/:vid', async (req) => {
    const { id: eventId, vid } = params(req, 'id', 'vid');
    auth.event(req, eventId);
    const b = parse(VendorPatch, req.body);
    const vendor = db.prepare('SELECT arrived_at arrivedAt FROM vendors WHERE id = ? AND event_id = ?').get(vid, eventId) as { arrivedAt: number | null } | undefined;
    if (!vendor) throw notFound('Vendor');
    const present = b.status === 'arrived' || b.status === 'done';
    update(db, 'vendors', vid, {
      name: b.name, category: b.category, contact_name: b.contactName, phone: b.phone, fee: b.fee, notes: b.notes, arrive_at: b.arriveAt, status: b.status,
      arrived_at: b.status === undefined ? undefined : present ? vendor.arrivedAt ?? now() : null,
    });
    live.touch(eventId);
    return { ok: true };
  });
  app.delete('/api/events/:id/vendors/:vid', async (req, reply) => {
    const { id: eventId, vid } = params(req, 'id', 'vid');
    auth.event(req, eventId);
    if (!belongs('vendors', eventId, vid)) throw notFound('Vendor');
    db.prepare('DELETE FROM vendors WHERE id = ?').run(vid);
    live.touch(eventId);
    return reply.status(204).send();
  });
}
