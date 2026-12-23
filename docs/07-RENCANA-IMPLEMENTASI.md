# Rencana implementasi

**Tujuan:** aplikasi operasional acara yang mendeteksi kepadatan check-in dan hambatan kerja, lalu memberi tindakan.

**Arsitektur:** mesin deteksi murni di `shared/`, API Fastify + SQLite di `server/`, React di `src/`. Siaran live lewat SSE.

**Acuan:** [PRD](01-PRD.md), [Arsitektur](03-ARSITEKTUR.md), [Deteksi](06-DETEKSI-BOTTLENECK.md).

## Batasan umum

- Node.js 22.22 atau lebih baru. Server menjalankan TypeScript langsung, jadi hanya sintaks yang bisa dihapus (tanpa `enum` atau *parameter properties*) dan impor memakai akhiran `.ts`.
- Teks antarmuka Bahasa Indonesia; nama kode Bahasa Inggris.
- Waktu disimpan dalam milidetik UTC.
- Pesan commit berupa kalimat biasa tanpa awalan `feat:` atau `fix:`.

## Fokus tinjauan

| Keadaan | Yang diharapkan | Diuji di |
|---|---|---|
| Dua orang mendaftar untuk kuota terakhir | Satu berhasil, satu mendapat pesan kuota habis | Tahap 3 |
| Kode diketik huruf kecil, dengan spasi, atau berupa alamat tiket | Tetap dikenali | Tahap 3 |
| Scan offline dikirim dua kali atau jam perangkat meleset | Tercatat sekali; waktu dibatasi ke rentang wajar | Tahap 3 |
| Acara tanpa gate, tiket, atau laporan | Dashboard tetap tampil tanpa angka rusak | Tahap 1 |
| Laptop koordinator memakai zona waktu lain | Jam tetap mengikuti zona waktu acara | Tahap 1 |

## Tahap 1: Mesin deteksi

Berkas: `shared/{types,thresholds,engine,simulate,time}.ts`, `tests/{engine,simulate,time}.test.ts`

- [x] `analyze(input: EngineInput): Analysis` menghasilkan `gates`, `bottlenecks`, `forecast`
- [x] `wouldCycle(deps, taskId, dependsOnId): boolean` dan `downstream(deps, taskId): Set<number>`
- [x] `simulate(input: SimInput): SimResult` dan `recommendStaff(input): number[]`
- [x] `toLocalInput(ms, offset)`, `fromLocalInput(text, offset)`, `formatTime(ms, offset)`
- [x] Uji tiap status, tiap penyebab, acara kosong, dan prasyarat melingkar

Selesai bila semua aturan di dokumen deteksi punya uji yang lulus.

## Tahap 2: Database dan autentikasi

Berkas: `server/{db,auth,app,index}.ts`, `tests/auth.test.ts`

- [x] `openDb(path): Database` membuat skema dan menjalankan migrasi
- [x] `hashPassword`, `verifyPassword`, sesi, dan pembatas laju
- [x] `auth.event(req, eventId, ...roles)` memeriksa peran dan keanggotaan acara
- [x] Uji login salah, akun nonaktif, peran tidak berhak, dan origin asing

## Tahap 3: API

Berkas: `server/routes/*.ts`, `server/live.ts`, `tests/{tickets,scan,ops}.test.ts`

- [x] Pendaftaran, kuota, dan halaman tiket
- [x] Scan, laporan antrean, dan pengiriman ulang
- [x] Panitia, pindah petugas, tugas, dan vendor
- [x] Siaran live dan riwayat insiden
- [x] Uji fokus tinjauan di atas

## Tahap 4: Antarmuka

Berkas: `src/`

- [x] Token desain dan komponen dasar
- [x] Halaman publik: acara, pendaftaran, tiket
- [x] Ruang kendali dengan lajur gate
- [x] Check-in dengan kamera, ketik kode, dan antrean offline
- [x] Peserta, panitia, tugas, vendor, simulasi, pengaturan, akun

## Tahap 5: Data contoh dan verifikasi

- [x] `npm run seed` dan `npm run demo:live`
- [x] Periksa di peramban pada lebar 375 sampai 1280, terang dan gelap
- [x] Tinjauan kode, lalu perbaiki temuannya
- [x] Pemeriksaan otomatis di GitHub
