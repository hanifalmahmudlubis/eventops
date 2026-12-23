import { buildApp } from './app.ts';
import { openDb } from './db.ts';

const { PORT = '8787', HOST = '127.0.0.1', DB_PATH = 'data/eventops.db', ORIGIN, TRUST_PROXY, NODE_ENV } = process.env;
if (NODE_ENV === 'production' && !ORIGIN) {
  console.error('Isi ORIGIN dengan alamat publik aplikasi, misalnya https://acara.contoh.id');
  process.exit(1);
}

const db = openDb(DB_PATH);
const app = await buildApp({ db, staticDir: 'dist', logger: true, trustProxy: TRUST_PROXY === '1', ...(ORIGIN ? { origin: ORIGIN } : {}) });
await app.listen({ port: Number(PORT), host: HOST });

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, async () => {
  await app.close();
  db.close();
  process.exit(0);
});
