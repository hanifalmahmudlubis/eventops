# Pemasangan

Butuh Node.js 22.22 atau lebih baru.

## Komputer sendiri

```bash
npm install
npm run seed
npm run dev
```

Buka http://localhost:5173.

## Produksi

```bash
npm ci
npm run build
npm run admin -- "Nama Admin" admin@contoh.id
NODE_ENV=production ORIGIN=https://acara.contoh.id npm start
```

`npm run admin` meminta kata sandi di terminal. Jangan menjalankan `npm run seed` di produksi; perintah itu menolak berjalan bila `NODE_ENV=production`.

| Variabel | Bawaan | Fungsi |
|---|---|---|
| `PORT` | `8787` | Port server |
| `HOST` | `127.0.0.1` | Alamat yang didengarkan |
| `DB_PATH` | `data/eventops.db` | Letak database |
| `ORIGIN` | kosong | Alamat publik aplikasi; wajib di produksi |
| `TRUST_PROXY` | kosong | Alamat reverse proxy yang dipercaya; `loopback` bila berada di mesin yang sama. Wajib bila ada proxy, karena tanpa ini semua pengunjung dianggap satu alamat dan cepat terkena batas |

Pasang reverse proxy dengan HTTPS di depannya. **Kamera HP hanya bisa dipakai lewat HTTPS** atau `localhost`; tanpa HTTPS, petugas masih bisa mengetik kode atau memakai pemindai USB. Untuk siaran live, matikan *buffering* di proxy pada alamat `/api/events/*/stream`.

## Cadangan

Database berada dalam satu berkas. Saat server berjalan, cadangkan dengan `npm run backup`, bukan dengan menyalin berkasnya langsung, karena sebagian data bisa masih berada di berkas WAL.
