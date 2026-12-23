# Desain

Disusun dengan UI UX Pro Max (pola *App Shell* padat, gaya *Real-Time Monitoring*, densitas 8/10, gerak 3/10), lalu disesuaikan.

## Gagasan utama

Layar ini dibaca sambil berdiri, sambil berjalan, dan sambil memegang HT. Acuannya **papan petunjuk venue**: huruf gate besar, blok warna tegas, kalimat pendek.

Elemen yang harus diingat adalah **lajur gate**. Tiap gate digambar sebagai jalur masuk, dan antreannya tampak sebagai barisan orang di depan pintu. Panjang barisan langsung terbaca tanpa grafik.

```
        antrean                                 pintu
 ┌───┐  ● ● ● ● ● ● ● ● ● ● ● ●  62 orang  ║  Padat · tunggu 14 mnt
 │ B │  ● ● ● ● ● ● ● ● ● ● ●              ║  4,5/mnt, 1 petugas
 └───┘                                     ║  [Pindahkan 1 dari Gate D]
```

## Penyesuaian dari saran awal

| Saran | Dipakai? | Alasan |
|---|---|---|
| App Shell, densitas tinggi, tepi 1 px | Ya | Cocok untuk alat kerja |
| Ungu sebagai warna utama | Ya | Tidak bertabrakan dengan warna status |
| Aksen oranye | Tidak | Oranye berarti *padat* di aplikasi ini |
| Inter + Playfair Display | Tidak | Diganti Barlow, yang bentuknya berasal dari rambu jalan dan tetap terbaca dari jauh |
| Animasi muncul saat digulir | Tidak | Gerak hanya dipakai saat data berubah |

## Warna

| Token | Terang | Gelap | Fungsi |
|---|---|---|---|
| `--page` | `#F3F2F8` | `#171029` | Latar halaman |
| `--surface` | `#FFFFFF` | `#211838` | Panel |
| `--ink` | `#1D1433` | `#F1EDFB` | Teks utama |
| `--muted` | `#5D5673` | `#B0A6CC` | Teks pendukung |
| `--primary` | `#5B2BD1` | `#B39BFF` | Aksi utama, tautan |
| `--rail` | `#2A1463` | `#120B22` | Navigasi |

Warna status dicadangkan untuk keadaan operasional dan selalu disertai ikon serta label:

| Status | Terang | Gelap |
|---|---|---|
| Lancar | `#0E8A4C` | `#1F9E60` |
| Ramai | `#E0A400` | `#F0BC3A` |
| Padat | `#DB5410` | `#DE5B1E` |
| Macet | `#9C1150` | `#D0368F` |

Urutan ini diuji dengan validator palet: jarak antarwarna bertetangga ΔE ≥ 13 (terang) dan ≥ 15 (gelap) pada simulasi buta warna merah-hijau. Kuning mode terang berkontras di bawah 3:1 terhadap putih, sehingga label teksnya wajib ada.

## Huruf

- **Barlow Semi Condensed** 600–700: judul, huruf gate, angka besar.
- **Barlow** 400–600: isi, tabel, formulir.
- Angka yang berubah memakai `tabular-nums`. Ukuran: 13, 15, 16, 20, 26, 40.

Font dipasang bersama aplikasi, bukan dari CDN, karena jaringan venue tidak bisa diandalkan.

## Tata letak

- Desktop: navigasi kiri 224 px, isi penuh. Ruang kendali: lajur gate di kiri, daftar bottleneck di kanan.
- HP: navigasi bawah berisi 4 menu utama dan "Lainnya". Halaman check-in dirancang untuk satu tangan.
- Sudut: 4 px untuk kontrol, 8 px untuk panel, 14 px hanya untuk tiket.

## Gerak

- Titik antrean dan hasil scan bergerak 180–240 ms ketika datanya berubah.
- Tidak ada animasi berulang selain penanda sambungan live.
- `prefers-reduced-motion` mematikan semuanya.

## Bahasa

Kalimat aktif, tanpa jargon. Tombol menyebut hasilnya: "Pindahkan 1 petugas", bukan "Terapkan". Pesan galat menyebut masalah dan langkah berikutnya.
