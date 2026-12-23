import { createInterface } from 'node:readline';
import { hashPassword } from '../server/auth.ts';
import { openDb } from '../server/db.ts';
import { insert, isUnique } from '../server/queries.ts';

const [name, email] = process.argv.slice(2);
if (!name || !email?.includes('@')) {
  console.error('Cara pakai: npm run admin -- "Nama Admin" admin@contoh.id');
  process.exit(1);
}
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const password = await new Promise<string>((done) => {
  rl.question('Kata sandi (minimal 8 huruf, tidak ditampilkan): ', done);
  // Setelah pertanyaan tercetak, ketikan tidak lagi ditampilkan di layar.
  (rl as unknown as { _writeToOutput: () => void })._writeToOutput = () => {};
});
rl.close();
console.log();
if (password.length < 8) {
  console.error('Kata sandi minimal 8 huruf.');
  process.exit(1);
}
const db = openDb(process.env.DB_PATH ?? 'data/eventops.db');
try {
  insert(db, 'users', { name: name.trim(), email: email.trim().toLowerCase(), role: 'admin', password_hash: await hashPassword(password), created_at: Date.now() });
  console.log('Admin dibuat.');
} catch (e) {
  if (!isUnique(e)) throw e;
  console.error('Email ini sudah punya akun.');
  process.exitCode = 1;
} finally {
  db.close();
}
