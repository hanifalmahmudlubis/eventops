# EventOps

Baca `docs/03-ARSITEKTUR.md` sebelum mengubah struktur dan `docs/06-DETEKSI-BOTTLENECK.md` sebelum mengubah mesin deteksi. Bila aturan hitung berubah, ubah dokumen dan ujinya dalam commit yang sama.

- `shared/` harus tetap murni: tanpa `Date.now()`, jaringan, atau database.
- Impor memakai akhiran `.ts`/`.tsx`. Hindari `enum` dan *parameter properties*; Node menjalankan server tanpa kompilasi.
- Teks antarmuka Bahasa Indonesia, nama kode Bahasa Inggris.
- Warna status hanya untuk keadaan operasional dan selalu disertai ikon serta label.
- Pesan commit berupa kalimat biasa, tanpa awalan `feat:` atau `fix:`.
- Sebelum selesai: `npm run typecheck && npm test && npm run build`.
