# API dan alur

Semua jawaban berupa JSON. Galat berbentuk `{ "error": "pesan", "fields": { "nama": "pesan" } }`.

## Halaman

| Alamat | Isi | Akses |
|---|---|---|
| `/` | Acara yang dibuka | Publik |
| `/e/:slug` | Pendaftaran | Publik |
| `/t/:code` | Tiket dan QR | Pemegang kode |
| `/masuk` | Login panitia | Publik |
| `/app` | Daftar acara | Login |
| `/app/:id` | Ruang kendali | Admin, koordinator |
| `/app/:id/checkin` | Pemindaian | Admin, koordinator, petugas |
| `/app/:id/peserta`, `/vendor`, `/simulasi`, `/pengaturan` | Pengelolaan | Admin, koordinator |
| `/app/:id/tugas` | Papan tugas | Semua anggota acara |
| `/app/:id/panitia` | Panitia dan gate | Admin, koordinator |
| `/app/akun` | Akun | Admin |

## Endpoint

| Metode dan alamat | Fungsi |
|---|---|
| `POST /api/login`, `POST /api/logout`, `GET /api/me` | Sesi |
| `GET /api/public/events`, `GET /api/public/events/:slug` | Acara publik |
| `POST /api/public/events/:slug/register` | Mendaftar |
| `GET /api/public/tickets/:code` | Melihat tiket |
| `GET, POST /api/users`, `PATCH /api/users/:id` | Akun |
| `GET, POST /api/events`, `GET, PATCH /api/events/:id` | Acara |
| `POST, PATCH, DELETE /api/events/:id/gates[/:gid]` | Gate |
| `POST, PATCH, DELETE /api/events/:id/ticket-types[/:tid]` | Jenis tiket |
| `GET /api/events/:id/tickets`, `PATCH .../:tid`, `GET .../tickets.csv` | Peserta |
| `POST /api/events/:id/scan` | Memindai |
| `POST /api/events/:id/queue` | Melaporkan antrean |
| `GET, POST, PATCH, DELETE /api/events/:id/members[/:mid]` | Panitia |
| `POST /api/events/:id/move-staff` | Memindahkan petugas |
| `GET, POST, PATCH, DELETE /api/events/:id/tasks[/:tid]` | Tugas |
| `GET, POST, PATCH, DELETE /api/events/:id/vendors[/:vid]` | Vendor |
| `GET /api/events/:id/live`, `GET /api/events/:id/stream` | Potret dan siaran live |
| `GET /api/events/:id/incidents` | Riwayat insiden |

## Alur check-in

```mermaid
sequenceDiagram
  participant T as Petugas
  participant A as Aplikasi
  participant S as Server
  participant K as Ruang kendali
  T->>A: Pindai QR
  A->>S: kode, gate, clientId
  alt jaringan ada
    S->>S: Tandai masuk bila belum dipakai
    S-->>A: diterima / ditolak + alasan
    S-->>K: potret terbaru lewat SSE
  else jaringan putus
    A->>A: Simpan "belum diverifikasi"
    A->>S: Kirim ulang saat tersambung
  end
```
