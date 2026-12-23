# Deteksi bottleneck

Mesin ada di `shared/engine.ts`. Semua angka di bawah menjadi konstanta di `shared/thresholds.ts`.

## Gate

**Laju** = scan diterima dalam 5 menit terakhir ÷ lama jendela. Jendela dipendekkan (minimal 1 menit) bila gate baru dibuka. Bila jumlah petugas baru berubah, laju dihitung sejak perubahan itu; sebelum ada 3 scan, waktu tunggu memakai kapasitas.

**Kapasitas** = petugas bertugas × laju normal per petugas. Bawaan 6 orang per menit, yaitu 10 detik per orang.

**Perkiraan antrean** berangkat dari laporan petugas terakhir `Q₁` pada waktu `t₁`:

- Dua laporan atau lebih: kedatangan `a = (Q₁ − Q₀ + orang yang lolos di antaranya) ÷ Δt`, lalu `antrean = Q₁ + a × (sekarang − t₁) − yang lolos sejak t₁`.
- Satu laporan: antrean dianggap tetap.
- Laporan lebih dari 10 menit: tidak dipakai, dan petugas diminta menghitung ulang.

Hasilnya tidak pernah negatif dan tidak melebihi sisa peserta.

**Waktu tunggu** = antrean ÷ laju layanan. Laju layanan memakai laju nyata bila ada antrean dan minimal 3 scan; selain itu memakai kapasitas.

| Status | Syarat |
|---|---|
| Macet | Antrean ada ≥ 3 menit tanpa scan diterima, atau ada antrean tanpa petugas, atau tunggu ≥ 20 menit |
| Padat | Tunggu ≥ 10 menit |
| Ramai | Tunggu ≥ 5 menit, atau laju ≥ 85% kapasitas saat antrean belum dilaporkan |
| Lancar | Selain itu |
| Tutup | Gate ditutup |

**Keyakinan**: tinggi bila laporan ≤ 3 menit, sedang bila ≤ 10 menit, rendah bila tidak ada laporan.

## Penyebab dan saran gate

Diperiksa berurutan; yang pertama cocok dipakai:

1. **Tanpa petugas** → tugaskan petugas.
2. **Berhenti** (ada antrean, tidak ada scan) → periksa perangkat dan jaringan.
3. **Banyak penolakan** (≥ 20% dari minimal 8 scan dalam 10 menit) → buka meja bantuan, disertai alasan terbanyak.
4. **Layanan lambat** (laju < 60% kapasitas saat ada antrean) → bantu petugas atau ganti perangkat. Dalam 3 menit setelah jumlah petugas berubah, sarannya menunggu dulu.
5. **Kurang petugas** → pindahkan petugas dari gate lain.

Petugas yang dibutuhkan = `⌈(kedatangan + antrean ÷ 10) ÷ laju per petugas⌉`, yaitu cukup untuk menghabiskan antrean dalam 10 menit. Gate penyumbang harus berstatus lancar, punya minimal 2 petugas, dan bebannya tetap ≤ 70% setelah disumbang. Bila tidak ada, sarannya mengarahkan peserta ke gate dengan waktu tunggu terpendek.

## Seluruh acara

**Prakiraan masuk.** Sisa peserta = tiket aktif × tingkat hadir (bawaan 85%) − yang sudah masuk. Bila kapasitas semua gate tidak cukup sampai acara mulai, muncul peringatan berisi jumlah orang yang masih di luar. Berlaku mulai 3 jam sebelum acara, untuk kekurangan minimal 10 orang dan 2% peserta.

**Tugas.** Tugas lewat tenggat atau berstatus *terhambat* masuk daftar. Dampaknya adalah jumlah tugas yang menunggunya, langsung maupun tidak langsung. Dampak ≥ 3 dianggap kritis. Tugas yang terlambat karena prasyaratnya juga bermasalah tidak ditampilkan; hanya akar masalahnya.

**Vendor.** Vendor yang belum tiba setelah jadwalnya masuk daftar, beserta jumlah tugas yang tertahan. Terlambat ≥ 30 menit atau menahan ≥ 3 tugas dianggap kritis.

## Batas kemampuan

- Perkiraan antrean bergantung pada laporan petugas. Tanpa laporan, mesin hanya bisa menyebut gate *ramai*, tidak bisa menyebut panjang antrean.
- Laju kedatangan dianggap tetap sejak dua laporan terakhir. Rombongan yang datang mendadak baru terbaca pada laporan berikutnya.
- Angka ambang adalah titik awal yang masuk akal, belum dikalibrasi dengan data acara nyata.

## Simulasi

Simulasi menghitung menit demi menit dengan rumus kapasitas dan status yang sama. Kedatangan mengikuti pola merata, memuncak di tengah, atau menumpuk di akhir. Hasilnya waktu tunggu terlama, jumlah peserta yang terlambat masuk, dan jumlah petugas minimum agar tunggu di bawah 10 menit.
