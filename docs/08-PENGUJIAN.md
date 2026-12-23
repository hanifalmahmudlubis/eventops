# Pengujian

```bash
npm test            # semua uji
npm run typecheck   # pemeriksaan tipe
npm run build       # versi produksi
```

## Cakupan

| Bagian | Yang diuji |
|---|---|
| Mesin deteksi | Tiap status dan penyebab, perkiraan antrean, prakiraan masuk, dampak tugas, acara kosong |
| Simulasi | Jumlah peserta tetap utuh, saran petugas memenuhi batas tunggu |
| Waktu | Konversi WIB, WITA, WIT tanpa bergantung pada zona waktu perangkat |
| Autentikasi | Kata sandi, sesi, peran, origin asing, pembatas laju, alamat proxy palsu |
| Tiket | Kuota terakhir, batas per email, tiket berbayar, ratusan peserta di satu jaringan, CSV |
| Check-in | Scan ganda, tiket acara lain, kode dalam berbagai bentuk, pengiriman ulang |
| Operasional | Hak ubah tugas, prasyarat melingkar, pindah petugas, insiden |

Uji API memakai database di memori dan aplikasi yang sama dengan produksi, tanpa tiruan.

## Pemeriksaan manual

1. Jalankan `npm run seed`, `npm run dev`, lalu `npm run demo:live`.
2. Buka ruang kendali. Gate B harus berubah menjadi padat dan memunculkan saran.
3. Tekan tombol pindahkan petugas. Kapasitas Gate B harus naik.
4. Putuskan jaringan di halaman check-in, pindai satu tiket, lalu sambungkan lagi. Hasilnya harus berubah dari *belum diverifikasi* menjadi hasil akhir.
