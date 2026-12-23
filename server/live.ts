import type { ServerResponse } from 'node:http';
import type { LiveSnapshot } from '../shared/api.ts';
import { analyze } from '../shared/engine.ts';
import { LOOKBACK_MIN, MINUTE } from '../shared/thresholds.ts';
import type { Analysis, EngineInput, EngineReport, EngineScan, EngineVendor } from '../shared/types.ts';
import type { Db } from './db.ts';
import { depsOf, eventById, gatesOf, membersOf, tasksOf } from './queries.ts';

const COALESCE_MS = 500;
const TICK_MS = 5_000;
const HEARTBEAT_MS = 20_000;
/** Insiden baru ditutup setelah selama ini tidak terdeteksi lagi. */
const INCIDENT_GRACE_MS = 60_000;
const WATCH_BEFORE_MS = 3 * 3_600_000;
const BUCKET_MS = 5 * MINUTE;
const MAX_BUCKETS = 72;

interface Viewer { res: ServerResponse; valid: () => boolean }

export class Live {
  private readonly db: Db;
  private readonly now: () => number;
  private viewers = new Map<number, Set<Viewer>>();
  private pending = new Map<number, NodeJS.Timeout>();
  private timers: NodeJS.Timeout[];
  private onError: (error: unknown) => void;

  constructor(db: Db, now: () => number, onError: (error: unknown) => void) {
    this.db = db;
    this.now = now;
    this.onError = onError;
    this.timers = [setInterval(() => this.tick(), TICK_MS), setInterval(() => this.heartbeat(), HEARTBEAT_MS)];
    for (const t of this.timers) t.unref();
  }

  close(): void {
    for (const t of [...this.timers, ...this.pending.values()]) clearTimeout(t);
    this.pending.clear();
    for (const set of this.viewers.values()) for (const v of set) v.res.end();
    this.viewers.clear();
  }

  watch(eventId: number, res: ServerResponse, valid: () => boolean): void {
    const viewer = { res, valid };
    const set = this.viewers.get(eventId) ?? new Set();
    this.viewers.set(eventId, set.add(viewer));
    res.on('close', () => {
      set.delete(viewer);
      if (!set.size && this.viewers.get(eventId) === set) this.viewers.delete(eventId);
    });
    res.write(frame(this.snapshot(eventId)));
  }

  /** Dipanggil setiap data acara berubah. */
  touch(eventId: number): void {
    if (this.pending.has(eventId)) return;
    const timer = setTimeout(() => {
      this.pending.delete(eventId);
      this.publish(eventId);
    }, COALESCE_MS);
    timer.unref();
    this.pending.set(eventId, timer);
  }

  private tick(): void {
    const now = this.now();
    const running = this.db.prepare("SELECT id FROM events WHERE status IN ('open','closed') AND gates_open_at <= ? AND ends_at >= ?")
      .all(now + WATCH_BEFORE_MS, now) as { id: number }[];
    for (const id of new Set([...running.map((e) => e.id), ...this.viewers.keys()])) this.publish(id);
  }

  private publish(eventId: number): void {
    try {
      const data = frame(this.snapshot(eventId));
      for (const v of this.viewers.get(eventId) ?? []) v.res.write(data);
    } catch (error) {
      this.onError(error);
    }
  }

  private heartbeat(): void {
    for (const set of this.viewers.values()) for (const v of set) {
      if (v.valid()) v.res.write(': hidup\n\n');
      else v.res.end();
    }
  }

  snapshot(eventId: number): LiveSnapshot {
    const { db } = this;
    const now = this.now();
    const event = eventById(db, eventId)!;
    const members = membersOf(db, eventId);
    const tasks = tasksOf(db, eventId);
    const counts = db.prepare(`SELECT count(*) active, count(checked_in_at) checkedIn, coalesce(sum(payment = 'pending'), 0) pending
      FROM tickets WHERE event_id = ? AND status = 'active'`).get(eventId) as { active: number; checkedIn: number; pending: number };
    const since = now - LOOKBACK_MIN * MINUTE;

    const staffChanges = new Map((db.prepare('SELECT id, staff_changed_at at FROM gates WHERE event_id = ?').all(eventId) as { id: number; at: number | null }[]).map((g) => [g.id, g.at]));

    const input: EngineInput = {
      now,
      event,
      gates: gatesOf(db, eventId).map((g) => ({ ...g, staff: members.filter((m) => m.gateId === g.id && m.duty === 'on').length, staffChangedAt: staffChanges.get(g.id) ?? null })),
      scans: db.prepare('SELECT gate_id gateId, scanned_at at, result FROM scans WHERE event_id = ? AND scanned_at > ?').all(eventId, since) as EngineScan[],
      reports: db.prepare('SELECT gate_id gateId, count, reported_at at FROM queue_reports WHERE event_id = ? AND reported_at > ?').all(eventId, since) as EngineReport[],
      tickets: counts,
      tasks: tasks.map((t) => ({ ...t, assignee: t.memberName })),
      deps: depsOf(db, eventId),
      vendors: db.prepare('SELECT id, name, status, arrive_at arriveAt FROM vendors WHERE event_id = ?').all(eventId) as EngineVendor[],
    };
    const analysis = analyze(input);
    if (event.status !== 'draft' && event.status !== 'finished' && now >= event.gatesOpenAt - WATCH_BEFORE_MS) this.record(eventId, analysis, now);

    return {
      now,
      stats: { ...counts, onDuty: members.filter((m) => m.duty === 'on').length, openTasks: tasks.filter((t) => t.status !== 'done').length },
      analysis,
      arrivals: this.arrivals(eventId, event.gatesOpenAt, Math.min(now, event.endsAt)),
      feed: db.prepare(`SELECT s.id, s.scanned_at at, g.code gateCode, t.holder_name holderName, s.result FROM scans s
        JOIN gates g ON g.id = s.gate_id LEFT JOIN tickets t ON t.id = s.ticket_id AND t.event_id = s.event_id
        WHERE s.event_id = ? ORDER BY s.scanned_at DESC, s.id DESC LIMIT 10`).all(eventId) as LiveSnapshot['feed'],
    };
  }

  private arrivals(eventId: number, from: number, to: number): LiveSnapshot['arrivals'] {
    const length = Math.min(MAX_BUCKETS, Math.max(0, Math.ceil((to - from) / BUCKET_MS)));
    const rows = this.db.prepare(`SELECT CAST((scanned_at - ?) / ${BUCKET_MS} AS INTEGER) bucket, count(*) n FROM scans
      WHERE event_id = ? AND result = 'accepted' AND scanned_at >= ? GROUP BY bucket`).all(from, eventId, from) as { bucket: number; n: number }[];
    const byBucket = new Map(rows.map((r) => [r.bucket, r.n]));
    return Array.from({ length }, (_, i) => ({ at: from + i * BUCKET_MS, count: byBucket.get(i) ?? 0 }));
  }

  private record(eventId: number, analysis: Analysis, now: number): void {
    this.db.transaction(() => {
      this.db.prepare('UPDATE incidents SET closed_at = last_seen_at WHERE event_id = ? AND closed_at IS NULL AND last_seen_at < ?')
        .run(eventId, now - INCIDENT_GRACE_MS);
      const save = this.db.prepare(`INSERT INTO incidents (event_id, key, severity, title, opened_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (event_id, key) WHERE closed_at IS NULL DO UPDATE SET severity = excluded.severity, title = excluded.title, last_seen_at = excluded.last_seen_at`);
      for (const b of analysis.bottlenecks) save.run(eventId, b.key, b.severity, b.title, now, now);
    })();
  }
}

const frame = (data: unknown) => `data: ${JSON.stringify(data)}\n\n`;
