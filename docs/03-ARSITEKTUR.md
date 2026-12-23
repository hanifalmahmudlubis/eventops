# Arsitektur

```mermaid
flowchart LR
  P[Peserta] -->|daftar, lihat tiket| W[React SPA]
  G[Petugas gate] -->|scan, lapor antrean| W
  K[Koordinator] --> W
  W -->|JSON /api| S[Fastify]
  S --> D[(SQLite)]
  S --> L[Penyiar live]
  L --> M[Mesin deteksi]
  M --> L
  L -->|SSE| W
  M -. modul yang sama .-> X[Simulasi di peramban]
```

## Bagian

| Folder | Isi |
|---|---|
| `shared/` | Tipe, mesin deteksi, simulasi, zona waktu. Fungsi murni tanpa akses jaringan atau database |
| `server/` | API, autentikasi, database, penyiar live |
| `src/` | Antarmuka React |
| `scripts/` | Data contoh, pembuatan admin, peragaan live |
| `tests/` | Uji mesin, API, dan logika antarmuka |

Mesin deteksi menerima potret data dan mengembalikan hasil, tanpa membaca jam atau database. Karena itu bisa diuji dengan waktu tetap dan dipakai ulang oleh simulasi.

## Keputusan penting

**Satu tiket, satu kali masuk.** Penerimaan tiket memakai satu perintah `UPDATE ... WHERE checked_in_at IS NULL`. Hanya satu permintaan yang mengubah baris; yang lain mendapat hasil *sudah dipakai*.

**Kuota.** Penghitungan sisa kuota dan penyimpanan tiket berada dalam satu transaksi `IMMEDIATE`.

**Scan offline.** Tiap scan membawa `clientId` unik. Server mengembalikan hasil lama bila `clientId` yang sama dikirim lagi.

**Siaran live.** Perubahan data memicu perhitungan ulang, paling sering sekali per 500 ms per acara. Ada juga perhitungan berkala tiap 5 detik selama ada yang menonton, karena antrean dan keterlambatan berubah seiring waktu.

**Insiden.** Insiden ditutup setelah 60 detik tidak terdeteksi lagi, supaya keadaan di ambang batas tidak membuka dan menutup insiden berulang kali.

## Keamanan

- Sesi: token acak 256 bit di cookie `HttpOnly`, `SameSite=Lax`, `Secure` di produksi. Database hanya menyimpan hash-nya.
- Permintaan yang mengubah data harus berupa JSON dan berasal dari origin yang sama.
- Login dan pendaftaran dibatasi per alamat IP.
- Semua masukan divalidasi dengan Zod. Semua kueri memakai parameter.
- Sel CSV yang diawali `=`, `+`, `-`, atau `@` dinetralkan.

## Batasan

Satu proses server. Penyiar live dan pembatas laju tersimpan di memori, jadi menambah server memerlukan perubahan rancangan.
