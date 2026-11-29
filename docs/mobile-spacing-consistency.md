# Audit jarak dan responsivitas

## Masalah yang direproduksi

Ringkasan dashboard menengahkan kelompok angka dan label dengan tinggi berbeda. Label On Progress membungkus, sehingga angkanya naik dan badge menyentuh batas kartu. Kartu akun menyempitkan email di sebelah avatar dan mengizinkan pemenggalan sembarang karakter.

Audit sebelumnya hanya memeriksa potongan kata, clipping, dan benturan. Email fixture pendek, pengecualian alamat email pada pemeriksaan kata, serta tidak adanya ukuran inset/baseline membuat masalah tersebut lolos. Browser mobile juga dapat memperbesar `innerWidth` mengikuti konten yang meluber; membandingkan overflow dengan nilai itu bisa memberikan hasil keliru.

## Perubahan

- Ringkasan status Anggota Divisi, Superadmin, dan CEO memakai label satu baris, ruang dalam yang tetap, dan angka sejajar. Isi dapat menyusun ulang ketika memang tidak muat; ukuran teks tidak dikecilkan.
- Kartu akun ketiga peran dan identitas email pada verifikasi menyediakan baris email penuh. Titik pemenggalan alamat berada di batas `@` dan titik, tanpa menyisipkan karakter pada alamat yang disalin.
- Nama panjang pada kartu akun, banner Timesheet, serta identitas CEO pada layar desktop sempit dapat menyusun ulang tanpa menimpa avatar atau batas kartu.
- Alamat panjang pada konfirmasi pencabutan undangan tetap utuh ketika disalin dan membungkus pada batas alamat. Header konflik tugas, filter status tanpa hasil, serta tombol sesi Voice Agent menyusun ulang ketika ruang aktual tidak cukup; kartu fakta tidak lagi memperlebar dokumen.
- Padding/gap mobile pada dashboard, Timesheet, formulir, detail tugas, dan navigasi Superadmin tidak lagi berubah sedikit demi sedikit mengikuti lebar viewport. Lingkaran tahap onboarding juga mempertahankan ukuran yang sama dalam rentang mobile normal.
- Aturan yang diganti diedit/dihapus langsung. Tidak ada flag versi, jalur fallback tampilan lama, atau komponen React bersama yang baru.

## Pemeriksaan

Pemeriksaan DOM tambahan mengukur inset badge, kesejajaran angka, baris label status, lebar email akun, dan fragmen email pendek lintas node teks. Pemeriksaan overflow menggunakan lebar layout dokumen. Tes negatif sengaja merusak geometri untuk membuktikan pemeriksaan benar-benar menolak cacat tersebut.

Katalog mencakup seluruh rute aplikasi, kondisi awal/loading/gagal/kosong/tidak ditemukan, validasi, dialog, hasil mutasi, pemulihan onboarding, serta variasi sesi dan sumber Voice Agent. Setiap tangkapan desktop/mobile tetap ditinjau secara visual; kelulusan ukuran otomatis saja tidak dianggap sebagai bukti visual.

## Cakupan dan bukti

- Katalog `ui-audit/catalog.ts` memuat 52 layar, termasuk seluruh peran dan halaman publik. Kontrak cakupan rute dan larangan indikator loading bertitik lulus (2 tes); tes frontend lulus (15 tes).
- Pemeriksaan tambahan pada build produksi meliputi seluruh 52 layar × 31 kombinasi lebar, tinggi, dan ukuran teks: 1.612 pengukuran tanpa temuan. Screenshot pada 360 px, 320 px dengan teks 150%, dan landscape 844 × 390 dipotong menjadi lembar review agar seluruh isi halaman panjang terbaca.
- Alamat akun diuji pada 855 kombinasi peran, pola alamat, lebar, dan ukuran teks; tidak ada fragmen alamat pendek atau overflow. Alamat yang disalin tetap sama dengan data asal.
- Regresi E2E mencakup 116 skenario desktop/mobile. Putaran pertama lulus 113 dan gagal 3; ketiganya kemudian lulus pada kedua viewport dalam enam uji ulang terisolasi. Bukti putaran awal dipertahankan, tidak digambarkan sebagai putaran bersih.
- Pemeriksaan visual mencakup screenshot setiap kondisi yang ditangkap, bukan hanya komponen bersama. Hanya gambar dengan hash identik yang boleh mewarisi review sebelumnya; gambar berubah ditinjau kembali. Sebanyak 1.042 tangkapan efektif sudah ditinjau, termasuk seluruh bagian halaman panjang; daftar belum ditinjau kosong. Lembar review dan keputusan berada pada `test-results/spacing-visual-review/coverage-final.json`.
- Bukti lokal berada dalam `test-results/`, yang sudah diabaikan Git: `ui-audit-spacing-verified/`, `spacing-ready-verified/`, `spacing-email-final/`, dan `spacing-e2e-recheck/`. Putaran diagnosis yang gagal tetap dipertahankan terpisah.

Pengujian ini menggunakan Chromium desktop dan emulasi viewport mobile, bukan sertifikasi semua perangkat fisik. Pembesaran teks boleh memicu reflow untuk mempertahankan keterbacaan. Kontrol input native, tabel lebar, dan navigasi yang memang dapat digulir tetap dapat diakses. Pemeriksaan visual tidak ditambahkan ke jalur deployment, dan tidak ada perubahan API, database, atau production.

- Audit interaksi mencakup 562 tes desktop/mobile. Putaran lengkap lulus 561 dan menemukan satu aturan grid lama pada Timesheet Superadmin kosong. Aturan tersebut diganti; seluruh delapan varian Timesheet desktop/mobile lulus uji ulang dengan sapuan layout aktif. Bukti kegagalan tetap disimpan, tidak digambarkan sebagai putaran bersih.
- Sapuan setiap lebar integer 300–767 px pada delapan halaman utama menghasilkan 3.744 pengukuran tanpa temuan; komposisi ringkasan normal tetap stabil. Timesheet Superadmin kosong juga diperiksa pada seluruh 468 lebar dan 31 kombinasi ukuran/teks setelah perbaikan, tanpa temuan.
- Verifikasi staging dilakukan setelah hasil ini masuk melalui PR ke develop.
