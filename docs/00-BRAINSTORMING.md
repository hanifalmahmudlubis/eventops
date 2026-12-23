# Brainstorming

Status: disetujui 23 Desember 2026.

## Masalah

Pada hari acara, koordinator biasanya tahu ada antrean panjang setelah peserta mengeluh. Data tiket ada di satu tempat, tugas panitia di grup chat, dan jadwal vendor di lembar kerja. Tidak ada yang menghubungkan ketiganya.

EventOps menyatukan data itu dan menjawab satu pertanyaan: **apa yang sedang macet, mengapa, dan apa yang harus dilakukan sekarang?**

## Temuan yang menentukan rancangan

Data scan hanya mencatat orang yang **sudah lolos**, bukan yang **masih antre**. Gate yang macet dan gate yang sepi sama-sama menghasilkan sedikit scan. Dashboard yang hanya menghitung scan akan salah membaca keadaan terburuk.

Karena itu deteksi memakai tiga sinyal:

1. Laju scan tiap gate dibanding kapasitas petugasnya.
2. Hitungan antrean dari petugas, cukup beberapa ketukan.
3. Sisa peserta dibanding waktu menuju acara dimulai.

## Pendekatan yang dipertimbangkan

| Pilihan | Kelebihan | Kekurangan |
|---|---|---|
| **TypeScript penuh (dipilih)** | Dashboard berubah seketika; mesin deteksi yang sama dipakai server dan simulasi | Login dan peran dibuat sendiri |
| Laravel 13 | Login, peran, dan validasi sudah matang | Dashboard menyegarkan data tiap beberapa detik |
| Next.js + PostgreSQL | Satu kerangka, mudah dipasang di Vercel | Butuh database terpisah; koneksi live rumit di serverless |

## Keputusan pengguna

- TypeScript penuh.
- Repo GitHub publik bernama `eventops`.
- Tanpa pembayaran online dan email di versi 1.

## Keputusan yang diambil saat merancang

| Keputusan | Alasan |
|---|---|
| SQLite, satu proses server | Satu acara cukup dilayani satu mesin, dan bisa berjalan di laptop venue |
| SSE, bukan WebSocket | Data live hanya mengalir dari server ke layar; SSE menyambung ulang sendiri |
| Petugas aktif = panitia berstatus "bertugas" di gate | Saran "pindahkan 1 petugas" bisa langsung dijalankan, bukan sekadar teks |
| Peserta tanpa akun | Pendaftaran lebih cepat; kode tiket acak menjadi kuncinya |
| Antarmuka Bahasa Indonesia, kode Bahasa Inggris | Pengguna panitia lokal; kode tetap lazim dibaca pengembang |

## Yang akan membuat proyek ini gagal

- Peringatan palsu terlalu sering sehingga diabaikan.
- Petugas gate harus mengisi formulir saat antrean panjang.
- Satu tiket bisa masuk dua kali.
- Aplikasi berhenti berguna saat jaringan venue putus.
