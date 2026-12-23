# PRD

## Pengguna

| Peran | Kebutuhan utama | Akses |
|---|---|---|
| Admin | Mengatur akun dan semua acara | Semua |
| Koordinator | Memantau dan mengambil tindakan | Semua acara, tanpa kelola akun |
| Petugas gate | Memindai tiket dan melaporkan antrean | Check-in di acara yang ditugaskan |
| Panitia | Melihat dan menyelesaikan tugas | Tugas di acara yang ditugaskan |
| Peserta | Mendaftar dan menunjukkan tiket | Halaman publik, tanpa akun |

## Kebutuhan

### Registrasi dan tiket
- R1. Acara berstatus *dibuka* tampil di halaman publik dan bisa didaftari.
- R2. Tiap jenis tiket punya harga dan kuota. Kuota tidak boleh terlampaui walau pendaftar datang bersamaan.
- R3. Tiket gratis langsung aktif. Tiket berbayar berstatus *menunggu pembayaran* sampai koordinator menandainya lunas.
- R4. Satu email maksimal memegang 5 tiket aktif per acara.
- R5. Tiket punya halaman sendiri berisi QR, kode, dan gate yang disarankan.
- R6. Peserta diarahkan ke gate dengan beban terkecil menurut kapasitasnya.
- R7. Koordinator bisa mencari, menandai lunas, membatalkan, dan mengunduh CSV peserta.

### Check-in
- C1. Pemindaian lewat kamera, alat pemindai USB, atau ketik kode.
- C2. Hasil scan: diterima, sudah dipakai, belum lunas, dibatalkan, acara lain, atau tidak dikenal.
- C3. Satu tiket hanya bisa diterima satu kali, termasuk bila dipindai bersamaan di dua gate.
- C4. Saat jaringan putus, scan disimpan di perangkat sebagai *belum diverifikasi* dan dikirim otomatis saat tersambung. Pengiriman ulang tidak membuat catatan ganda.
- C5. Petugas melaporkan antrean dengan tombol cepat.

### Panitia, tugas, vendor
- P1. Koordinator menugaskan akun ke acara dengan divisi, posisi, dan gate.
- P2. Status panitia: belum datang, bertugas, istirahat, selesai.
- T1. Tugas punya penanggung jawab, tenggat, prioritas, status, vendor terkait, dan tugas prasyarat.
- T2. Prasyarat tidak boleh melingkar.
- T3. Panitia hanya bisa mengubah status tugas miliknya sendiri.
- V1. Vendor punya kontak, nilai kontrak, jadwal tiba, dan status.

### Ruang kendali dan deteksi
- D1. Kehadiran, laju, dan keadaan tiap gate berubah tanpa memuat ulang halaman.
- D2. Bottleneck ditampilkan dengan status, penyebab, dan saran. Urutannya menurut keparahan.
- D3. Saran memindahkan petugas bisa dijalankan dengan satu tombol.
- D4. Insiden tersimpan dengan waktu mulai dan selesai.
- D5. Simulasi memperkirakan antrean sebelum hari-H memakai mesin yang sama.

Aturan hitungnya ada di [Deteksi bottleneck](06-DETEKSI-BOTTLENECK.md).

## Kebutuhan nonfungsional

- Scan mendapat jawaban server di bawah 200 ms di jaringan lokal.
- Mendukung 5.000 tiket per acara.
- Teks memenuhi kontras 4,5:1; semua aksi bisa dijalankan dengan keyboard; target sentuh check-in minimal 44 px.
- Kata sandi di-hash dengan scrypt. Sesi memakai cookie `HttpOnly`.
- Data pribadi peserta hanya terlihat oleh admin dan koordinator. Petugas gate melihat nama dan jenis tiket saat memindai.

## Di luar versi 1

Pembayaran online, pengiriman email atau WhatsApp, aplikasi native, dan server lebih dari satu.
