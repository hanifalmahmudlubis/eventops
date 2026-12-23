import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';

export type Db = Database.Database;

const MIGRATIONS = [`
CREATE TABLE users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','coordinator','gate','crew')),
  active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, expires_at INTEGER NOT NULL
);
CREATE TABLE events (
  id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description TEXT NOT NULL, venue TEXT NOT NULL,
  gates_open_at INTEGER NOT NULL, starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL,
  utc_offset INTEGER NOT NULL CHECK (utc_offset IN (7,8,9)), show_rate REAL NOT NULL CHECK (show_rate > 0 AND show_rate <= 1),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','open','closed','finished')),
  CHECK (gates_open_at <= starts_at AND starts_at < ends_at)
);
CREATE TABLE gates (
  id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events ON DELETE CASCADE, code TEXT NOT NULL, name TEXT NOT NULL,
  rate_per_staff REAL NOT NULL CHECK (rate_per_staff > 0), is_open INTEGER NOT NULL DEFAULT 1, UNIQUE (event_id, code)
);
CREATE TABLE ticket_types (
  id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events ON DELETE CASCADE, name TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0), quota INTEGER NOT NULL CHECK (quota >= 0)
);
CREATE TABLE tickets (
  id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events ON DELETE CASCADE,
  ticket_type_id INTEGER NOT NULL REFERENCES ticket_types, code TEXT NOT NULL UNIQUE,
  holder_name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, organization TEXT NOT NULL,
  payment TEXT NOT NULL CHECK (payment IN ('free','pending','paid')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  gate_id INTEGER REFERENCES gates ON DELETE SET NULL,
  checked_in_at INTEGER, checked_in_gate_id INTEGER REFERENCES gates, created_at INTEGER NOT NULL
);
CREATE INDEX tickets_event ON tickets (event_id, status);
CREATE INDEX tickets_type ON tickets (ticket_type_id, status);
CREATE INDEX tickets_email ON tickets (event_id, email);
CREATE TABLE scans (
  id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events ON DELETE CASCADE, gate_id INTEGER NOT NULL REFERENCES gates,
  ticket_id INTEGER REFERENCES tickets, user_id INTEGER NOT NULL REFERENCES users, client_id TEXT NOT NULL UNIQUE,
  result TEXT NOT NULL, reply TEXT NOT NULL, scanned_at INTEGER NOT NULL
);
CREATE INDEX scans_time ON scans (event_id, scanned_at);
CREATE TABLE queue_reports (
  id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events ON DELETE CASCADE,
  gate_id INTEGER NOT NULL REFERENCES gates ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users,
  count INTEGER NOT NULL CHECK (count >= 0), reported_at INTEGER NOT NULL
);
CREATE INDEX reports_time ON queue_reports (event_id, reported_at);
CREATE TABLE members (
  id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users,
  division TEXT NOT NULL, position TEXT NOT NULL, gate_id INTEGER REFERENCES gates ON DELETE SET NULL,
  duty TEXT NOT NULL DEFAULT 'off' CHECK (duty IN ('off','on','break','done')), UNIQUE (event_id, user_id)
);
CREATE TABLE vendors (
  id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events ON DELETE CASCADE, name TEXT NOT NULL, category TEXT NOT NULL,
  contact_name TEXT NOT NULL, phone TEXT NOT NULL, fee INTEGER NOT NULL, notes TEXT NOT NULL, arrive_at INTEGER, arrived_at INTEGER,
  status TEXT NOT NULL DEFAULT 'contacted' CHECK (status IN ('contacted','confirmed','arrived','done','cancelled'))
);
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events ON DELETE CASCADE, title TEXT NOT NULL, description TEXT NOT NULL,
  member_id INTEGER REFERENCES members ON DELETE SET NULL, vendor_id INTEGER REFERENCES vendors ON DELETE SET NULL,
  priority TEXT NOT NULL CHECK (priority IN ('low','normal','high')),
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','doing','blocked','done')), due_at INTEGER
);
CREATE INDEX tasks_event ON tasks (event_id);
CREATE TABLE task_deps (
  task_id INTEGER NOT NULL REFERENCES tasks ON DELETE CASCADE, depends_on_id INTEGER NOT NULL REFERENCES tasks ON DELETE CASCADE,
  PRIMARY KEY (task_id, depends_on_id)
) WITHOUT ROWID;
CREATE TABLE incidents (
  id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events ON DELETE CASCADE, key TEXT NOT NULL, severity TEXT NOT NULL,
  title TEXT NOT NULL, opened_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL, closed_at INTEGER
);
CREATE UNIQUE INDEX incidents_open ON incidents (event_id, key) WHERE closed_at IS NULL;
`, 'ALTER TABLE gates ADD COLUMN staff_changed_at INTEGER;'];

export function openDb(path: string): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  const version = db.pragma('user_version', { simple: true }) as number;
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v]!);
      db.pragma(`user_version = ${v + 1}`);
    }).immediate();
  }
  return db;
}
