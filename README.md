# EventOps

Platform operasional acara. Peserta mendaftar dan mendapat tiket QR, petugas memindainya di gate, dan koordinator melihat apa yang macet, mengapa, dan apa yang harus dilakukan.

![Ruang kendali: Gate B padat, beserta saran memindahkan petugas](docs/img/ruang-kendali.jpg)

## Yang bisa dilakukan

- **Deteksi bottleneck.** Gate padat, tugas yang menahan tugas lain, dan vendor terlambat muncul dalam satu daftar beserta sarannya. [Cara menghitungnya](docs/06-DETEKSI-BOTTLENECK.md).
- **Pindahkan petugas dengan satu tombol** dari gate lengang ke gate padat.
- **Registrasi dan tiket QR** dengan kuota yang tidak bisa terlampaui.
- **Check-in** lewat kamera, pemindai USB, atau ketik kode. Tetap mencatat saat jaringan putus.
- **Panitia, tugas, dan vendor** yang saling terhubung.
- **Simulasi** antrean sebelum hari acara.

## Mencoba

Butuh Node.js 22.22 atau lebih baru.

```bash
npm install
npm run seed
npm run dev
```

Buka http://localhost:5173. Semua akun contoh memakai kata sandi `password`:

| Email | Peran |
|---|---|
| `admin@eventops.test` | Admin |
| `koordinator@eventops.test` | Koordinator |
| `gate@eventops.test` | Petugas gate |
| `panitia@eventops.test` | Panitia |

Untuk melihat dashboard bergerak, jalankan `npm run demo:live` di terminal lain.

## Tampilan

| Simulasi | Check-in di HP | Mode gelap |
|---|---|---|
| ![Simulasi antrean](docs/img/simulasi.jpg) | ![Check-in di HP](docs/img/check-in-hp.jpg) | ![Ruang kendali mode gelap](docs/img/mode-gelap.jpg) |

## Dokumen

| Dokumen | Isi |
|---|---|
| [Brainstorming](docs/00-BRAINSTORMING.md) | Masalah, pilihan, dan alasan |
| [PRD](docs/01-PRD.md) | Kebutuhan dan batas versi 1 |
| [Desain](docs/02-DESAIN.md) | Warna, huruf, tata letak |
| [Arsitektur](docs/03-ARSITEKTUR.md) | Bagian sistem dan keputusan penting |
| [Database](docs/04-DATABASE.md) | Skema dan status |
| [API dan alur](docs/05-API-DAN-ALUR.md) | Halaman dan endpoint |
| [Deteksi bottleneck](docs/06-DETEKSI-BOTTLENECK.md) | Rumus, ambang, dan batas kemampuannya |
| [Rencana implementasi](docs/07-RENCANA-IMPLEMENTASI.md) | Tahapan pengerjaan |
| [Pengujian](docs/08-PENGUJIAN.md) | Cakupan uji |
| [Pemasangan](docs/09-PEMASANGAN.md) | Lokal dan produksi |
| [Panduan pengguna](docs/10-PANDUAN-PENGGUNA.md) | Koordinator, petugas, panitia, peserta |
| [Roadmap](docs/11-ROADMAP.md) | Yang belum ada |

## Teknologi

React 19, Vite, Fastify, SQLite, Server-Sent Events, dan TypeScript di semua bagian.
