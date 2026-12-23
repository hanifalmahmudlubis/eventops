import type { EventInfo, Gate, Member, Task, TicketType } from '../shared/api.ts';
import type { TaskDep } from '../shared/types.ts';
import type { Db } from './db.ts';

export const EVENT_COLUMNS = `e.id, e.slug, e.name, e.description, e.venue, e.starts_at startsAt, e.ends_at endsAt,
  e.gates_open_at gatesOpenAt, e.utc_offset utcOffset, e.show_rate showRate, e.status`;

export function eventById(db: Db, id: number): EventInfo | undefined {
  return db.prepare(`SELECT ${EVENT_COLUMNS} FROM events e WHERE e.id = ?`).get(id) as EventInfo | undefined;
}
export function gatesOf(db: Db, eventId: number): Gate[] {
  const rows = db.prepare('SELECT id, code, name, rate_per_staff ratePerStaff, is_open isOpen FROM gates WHERE event_id = ? ORDER BY code').all(eventId) as (Omit<Gate, 'isOpen'> & { isOpen: number })[];
  return rows.map((g) => ({ ...g, isOpen: g.isOpen === 1 }));
}
export function ticketTypesOf(db: Db, eventId: number): TicketType[] {
  return db.prepare(`SELECT id, name, price, quota,
    (SELECT count(*) FROM tickets t WHERE t.ticket_type_id = tt.id AND t.status = 'active') sold
    FROM ticket_types tt WHERE event_id = ? ORDER BY price, id`).all(eventId) as TicketType[];
}
const MEMBER = `SELECT m.id, m.user_id userId, u.name, u.role, m.division, m.position, m.gate_id gateId, m.duty
  FROM members m JOIN users u ON u.id = m.user_id`;
export function membersOf(db: Db, eventId: number): Member[] {
  return db.prepare(`${MEMBER} WHERE m.event_id = ? ORDER BY m.division, u.name`).all(eventId) as Member[];
}
export function memberById(db: Db, eventId: number, id: number): Member | undefined {
  return db.prepare(`${MEMBER} WHERE m.event_id = ? AND m.id = ?`).get(eventId, id) as Member | undefined;
}
export function depsOf(db: Db, eventId: number): TaskDep[] {
  return db.prepare(`SELECT d.task_id taskId, d.depends_on_id dependsOnId FROM task_deps d
    JOIN tasks t ON t.id = d.task_id WHERE t.event_id = ?`).all(eventId) as TaskDep[];
}
export function tasksOf(db: Db, eventId: number): Task[] {
  const rows = db.prepare(`SELECT t.id, t.title, t.description, t.member_id memberId, u.name memberName, t.vendor_id vendorId, v.name vendorName,
    t.priority, t.status, t.due_at dueAt FROM tasks t
    LEFT JOIN members m ON m.id = t.member_id LEFT JOIN users u ON u.id = m.user_id LEFT JOIN vendors v ON v.id = t.vendor_id
    WHERE t.event_id = ? ORDER BY t.due_at IS NULL, t.due_at, t.id`).all(eventId) as Omit<Task, 'dependsOn'>[];
  const deps = depsOf(db, eventId);
  return rows.map((t) => ({ ...t, dependsOn: deps.filter((d) => d.taskId === t.id).map((d) => d.dependsOnId) }));
}

/** Menyusun `SET a = ?, b = ?` dari kolom yang dikirim saja. */
export function update(db: Db, table: string, id: number, values: Record<string, unknown>): void {
  const entries = Object.entries(values).filter(([, v]) => v !== undefined);
  if (!entries.length) return;
  db.prepare(`UPDATE ${table} SET ${entries.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`)
    .run(...entries.map(([, v]) => (typeof v === 'boolean' ? Number(v) : v)), id);
}
export function insert(db: Db, table: string, values: Record<string, unknown>): number {
  const keys = Object.keys(values);
  return Number(db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`)
    .run(...Object.values(values).map((v) => (typeof v === 'boolean' ? Number(v) : v))).lastInsertRowid);
}
export const isUnique = (e: unknown) => (e as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE';
