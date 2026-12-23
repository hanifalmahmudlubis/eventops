import { mkdirSync } from 'node:fs';
import Database from 'better-sqlite3';

const source = process.env.DB_PATH ?? 'data/eventops.db';
mkdirSync('data/cadangan', { recursive: true });
const target = `data/cadangan/eventops-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.db`;
const db = new Database(source, { fileMustExist: true, readonly: true });
await db.backup(target);
db.close();
console.log(`Cadangan tersimpan di ${target}`);
