import { randomUUID } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { hashPassword } from '../server/auth.ts';
import { openDb } from '../server/db.ts';
import { insert } from '../server/queries.ts';
import { newCode } from '../server/routes/public.ts';
import type { Role } from '../shared/types.ts';

if (process.env.NODE_ENV === 'production') {
  console.error('Data contoh memakai kata sandi umum, jadi tidak boleh dibuat di produksi.');
  process.exit(1);
}
const path = process.env.DB_PATH ?? 'data/eventops.db';
if (existsSync(path)) {
  if (!process.argv.includes('--ulang')) {
    console.error(`${path} sudah ada. Jalankan "npm run seed -- --ulang" untuk menghapusnya dan memulai lagi. Matikan server lebih dulu.`);
    process.exit(1);
  }
  for (const suffix of ['', '-wal', '-shm']) rmSync(path + suffix, { force: true });
}

const MIN = 60_000;
const now = Math.floor(Date.now() / MIN) * MIN;
const db = openDb(path);
const hash = await hashPassword('password');

/** Acak yang selalu sama, supaya data contoh bisa diulang. */
let state = 20261223;
const random = () => {
  state = (state * 1664525 + 1013904223) % 4294967296;
  return state / 4294967296;
};
const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
const FIRST = ['Adi', 'Ayu', 'Bagas', 'Citra', 'Dewi', 'Eka', 'Fajar', 'Gita', 'Hendra', 'Indah', 'Joko', 'Kartika', 'Laras', 'Maya', 'Nanda', 'Putra', 'Rani', 'Satria', 'Tiara', 'Wahyu', 'Yoga', 'Zahra'] as const;
const LAST = ['Pratama', 'Lestari', 'Siregar', 'Wijaya', 'Nasution', 'Saputra', 'Hidayat', 'Permata', 'Simanjuntak', 'Utami', 'Kusuma', 'Harahap', 'Santoso', 'Maharani'] as const;
const person = () => `${pick(FIRST)} ${pick(LAST)}`;

db.transaction(() => {
  const user = (name: string, email: string, role: Role) => insert(db, 'users', { name, email: `${email}@eventops.test`, role, password_hash: hash, created_at: now });
  user('Rahma Aulia', 'admin', 'admin');
  user('Bima Nugraha', 'koordinator', 'coordinator');
  const gateMain = user('Sari Melati', 'gate', 'gate');
  const crewMain = user('Dimas Ardi', 'panitia', 'crew');
  const gateStaff = [gateMain, ...['Andre Gultom', 'Lina Marbun', 'Rizky Fadli', 'Tasya Amalia', 'Yusuf Halim', 'Mega Puspita', 'Ilham Ramadhan', 'Vina Oktavia'].map((n, i) => user(n, `gate${i + 2}`, 'gate'))];
  const crew = [crewMain, ...['Nadia Safitri', 'Gilang Perdana', 'Putri Anjani', 'Reza Mahendra'].map((n, i) => user(n, `panitia${i + 2}`, 'crew'))];

  const eventId = insert(db, 'events', {
    slug: 'medan-suara-fest', name: 'Medan Suara Fest', venue: 'Lapangan Benteng, Medan', status: 'open', utc_offset: 7, show_rate: 0.85,
    description: 'Satu hari musik, kuliner, dan karya anak muda. Dua panggung, dua belas penampil, dan pasar kreatif dari siang sampai malam.',
    gates_open_at: now - 50 * MIN, starts_at: now + 60 * MIN, ends_at: now + 420 * MIN,
  });
  const gates = [['A', 'Utama'], ['B', 'Stasiun'], ['C', 'Parkir timur'], ['D', 'Barat']].map(([code, name]) =>
    insert(db, 'gates', { event_id: eventId, code, name, rate_per_staff: 6 })) as [number, number, number, number];
  const types = [['Reguler', 0, 1500], ['Festival', 150_000, 600], ['VIP', 450_000, 80]].map(([name, price, quota]) =>
    insert(db, 'ticket_types', { event_id: eventId, name, price, quota })) as [number, number, number];

  const tickets: { id: number; gate: number }[] = [];
  for (let i = 0; i < 1900; i++) {
    const r = random();
    const type = r < 0.7 ? types[0] : r < 0.96 ? types[1] : types[2];
    const name = person();
    const x = random();
    const gate = x < 0.34 ? 0 : x < 0.66 ? 1 : x < 0.86 ? 2 : 3;
    const payment = type === types[0] ? 'free' : random() < 0.95 ? 'paid' : 'pending';
    const id = insert(db, 'tickets', {
      event_id: eventId, ticket_type_id: type, code: newCode(), holder_name: name, email: `${name.toLowerCase().replace(' ', '.')}${i}@contoh.test`,
      phone: `0812${String(10_000_000 + Math.floor(random() * 89_999_999))}`, organization: '', payment, gate_id: gates[gate]!, created_at: now - Math.floor(random() * 20 * 1440) * MIN,
    });
    if (payment !== 'pending') tickets.push({ id, gate });
  }

  const duties = [0, 0, 1, 2, 2, 3, 3, 3];
  gateStaff.forEach((userId, i) => insert(db, 'members', {
    event_id: eventId, user_id: userId, division: 'Gate', position: i === 0 ? 'Koordinator gate' : 'Pemindai',
    gate_id: gates[duties[i] ?? 0]!, duty: i < duties.length ? 'on' : 'break',
  }));
  const members = crew.map((userId, i) => insert(db, 'members', {
    event_id: eventId, user_id: userId, division: ['Panggung', 'Panggung', 'Logistik', 'Konsumsi', 'Humas'][i], position: ['Koordinator panggung', 'Kru', 'Koordinator logistik', 'Kru', 'Dokumentasi'][i], gate_id: null, duty: i === 4 ? 'off' : 'on',
  }));

  // Riwayat 50 menit: laju scan per gate naik perlahan sampai keadaan sekarang.
  const rate = [9.2, 5.4, 7, 3.6];
  const accept = db.prepare('UPDATE tickets SET checked_in_at = ?, checked_in_gate_id = ? WHERE id = ?');
  const scan = (gate: number, ticketId: number | null, at: number, result: string) => insert(db, 'scans', {
    event_id: eventId, gate_id: gates[gate]!, ticket_id: ticketId, user_id: gateMain, client_id: randomUUID(), result, reply: '{}', scanned_at: Math.round(at),
  });
  for (let g = 0; g < 4; g++) {
    const queue = tickets.filter((t) => t.gate === g);
    let carry = 0;
    for (let m = 50; m > 0; m--) {
      carry += rate[g]! * Math.min(1, 0.25 + (50 - m) / 28);
      const n = Math.floor(carry);
      carry -= n;
      for (let k = 0; k < n; k++) {
        const at = now - (m - (k + random()) / n) * MIN;
        const t = queue.pop();
        if (!t) continue;
        accept.run(Math.round(at), gates[g]!, t.id);
        scan(g, t.id, at, 'accepted');
        if (random() < 0.03) scan(g, t.id, Math.min(now, at + 20_000), 'duplicate');
      }
    }
  }
  const report = (g: number, count: number, ago: number) => insert(db, 'queue_reports', { event_id: eventId, gate_id: gates[g]!, user_id: gateMain, count, reported_at: now - ago * MIN });
  report(0, 14, 7); report(0, 18, 2);
  report(1, 34, 6); report(1, 62, 1);
  report(2, 9, 5); report(2, 6, 1);
  report(3, 4, 4); report(3, 2, 1);

  const vendor = (name: string, category: string, contact: string, fee: number, arrive: number, status: string, arrived: number | null = null) => insert(db, 'vendors', {
    event_id: eventId, name, category, contact_name: contact, phone: '081200000000', fee, notes: '', arrive_at: now + arrive * MIN, arrived_at: arrived === null ? null : now + arrived * MIN, status,
  });
  const sound = vendor('Gema Audio', 'Tata suara', 'Pak Herman', 38_000_000, -25, 'confirmed');
  vendor('Tenda Sinar Jaya', 'Tenda dan panggung', 'Bu Ratna', 27_500_000, -300, 'arrived', -310);
  vendor('Dapur Mak Uteh', 'Konsumsi', 'Mak Uteh', 12_000_000, 20, 'confirmed');
  vendor('Cahaya Genset', 'Listrik', 'Pak Tono', 9_000_000, -240, 'arrived', -235);
  vendor('Kreasi Banner', 'Dekorasi', 'Wulan', 4_500_000, 90, 'contacted');

  const task = (title: string, member: number | null, due: number, status: string, over: { vendor?: number; after?: number[]; priority?: string } = {}) => {
    const id = insert(db, 'tasks', {
      event_id: eventId, title, description: '', member_id: member, vendor_id: over.vendor ?? null, priority: over.priority ?? 'normal', status, due_at: now + due * MIN,
    });
    for (const d of over.after ?? []) insert(db, 'task_deps', { task_id: id, depends_on_id: d });
    return id;
  };
  const stage = task('Rangka panggung utama berdiri', members[0]!, -200, 'done', { priority: 'high' });
  const speaker = task('Pasang sistem suara', members[0]!, -5, 'todo', { vendor: sound, after: [stage], priority: 'high' });
  const check = task('Cek suara penampil pembuka', members[1]!, 25, 'todo', { after: [speaker], priority: 'high' });
  task('Gladi resik MC', members[1]!, 40, 'todo', { after: [check] });
  const badge = task('Bagikan gelang akses kru', members[2]!, -18, 'doing');
  task('Buka area belakang panggung', members[2]!, 15, 'todo', { after: [badge] });
  task('Siapkan makan malam kru', members[3]!, 50, 'todo');
  task('Pasang papan arah Gate B', null, -8, 'todo');
  task('Unggah susunan acara', members[4]!, -120, 'done');
  task('Foto area sponsor', members[4]!, 75, 'todo', { priority: 'low' });

  const next = insert(db, 'events', {
    slug: 'temu-pegiat-data', name: 'Temu Pegiat Data', venue: 'Aula Politeknik, Medan', status: 'open', utc_offset: 7, show_rate: 0.75,
    description: 'Sehari belajar dan berbagi praktik mengolah data untuk layanan publik.',
    gates_open_at: now + 14 * 1440 * MIN, starts_at: now + (14 * 1440 + 60) * MIN, ends_at: now + (14 * 1440 + 480) * MIN,
  });
  insert(db, 'gates', { event_id: next, code: 'A', name: 'Lobi', rate_per_staff: 5 });
  insert(db, 'ticket_types', { event_id: next, name: 'Peserta', price: 0, quota: 200 });
  insert(db, 'ticket_types', { event_id: next, name: 'Lokakarya', price: 75_000, quota: 40 });
})();
db.close();
console.log(`Data contoh siap di ${path}. Masuk dengan koordinator@eventops.test, kata sandi "password".`);
