# Ketahanan pemuatan aplikasi

Audit 29 November 2026 berangkat dari kegagalan CSS halaman Superadmin pada tab yang masih memakai rilis lama. Cakupan mencakup 44 pola rute, 53 layar pada katalog audit (52 layar aplikasi dan satu halaman offline), 29 modul rute lazy, sesi, API, cache, dan pergantian rilis. Ini bukan jaminan terhadap seluruh kemungkinan gangguan di masa depan.

## Pemulihan sebelum dan sesudah React

HTML memuat tampilan pemulihan, CSS kecil, dan bootstrap tanpa request JavaScript tambahan. Stylesheet entry diunduh tanpa menahan pengecatan HTML; bootstrap menerapkannya dan menunggu hasilnya sebelum React dipasang. JavaScript atau CSS yang macet tetap menyisakan tampilan yang dapat dipakai. Gambar dan font pemulihan bersifat tambahan; kegagalannya tidak menghilangkan teks/tombol.

Ilustrasi baru diminta ketika kegagalan menetap; pemuatan normal tidak mengunduh gambar pemulihan. GET dan HEAD deep link mendapat HTML/header revalidasi yang konsisten. Namespace aset yang hilang tetap 404 meskipun URL tidak berakhiran ekstensi.

Bootstrap menangani kegagalan resource awal dan `vite:preloadError`. Ia mengambil HTML root dengan `cache: no-store`, memastikan origin dan MIME, lalu memeriksa entry dan stylesheet terbaru. Pada build yang sama, aset yang gagal juga harus tersedia kembali. Memeriksa byte awal bukan bukti bahwa seluruh kode bebas bug; build/tes dan pemeriksaan setiap bundle rilis tetap diperlukan.

Reload otomatis mempertahankan tujuan navigasi router, query, fragment, dan cookie, termasuk ketika import gagal sebelum history browser berpindah. Tujuan fragment saja tetap memuat ulang dokumen rilis terbaru. Maksimal dua entry tujuan berbeda dalam lima menit per tab; entry yang sama hanya dicoba sekali pada jendela itu. Penyimpanan yang tidak tersedia, respons rusak, atau aset yang masih hilang menghasilkan tampilan pemulihan. Tombol mencoba ulang merupakan tindakan pengguna yang terpisah. Tidak ada penulisan ulang POST/PATCH/DELETE secara otomatis.

Tab yang belum pernah memuat kode pemulihan tidak dapat dipatch dari server tanpa navigasi dokumen. Mekanisme ini melindungi tab yang telah memuatnya; listener preload pada rilis sebelumnya juga dapat menemukan entry rilis baru ketika aset lama hilang.

Reload otomatis ditahan ketika kontrol formulir yang diedit masih terhubung ke dokumen, kata sandi diisi password manager, mutasi sedang berjalan, atau sesi suara sedang membuka/berlangsung. Hanya URL bundle publik dan batas percobaan disimpan pada sessionStorage; nilai kontrol, kata sandi, token verifikasi, dan isi sesi tidak disalin ke penyimpanan browser oleh mekanisme ini.

Permintaan pemeriksaan aset dibatasi lima detik. Bootstrap awal memiliki batas 15 detik, pemuatan rute lazy 20 detik, dan transport JSON API 30 detik. Batas API tidak mengulang operasi tulis. Pembatalan eksplisit dari pemanggil dipertahankan. Error jaringan, JSON terpotong, dan HTML yang menyamar sebagai JSON diubah menjadi error aplikasi yang dapat ditangani halaman.

Error pemuatan/render rute ditangani pada root router dengan tampilan yang disetujui pemilik. Pesan dan stack trace bawaan framework tidak dirender kepada pengguna. Kesalahan evaluasi kode tetap dianggap kegagalan; mekanisme ini tidak mengaku telah memperbaiki bug pemrograman hanya dengan memuat ulang.

## Perlindungan rilis

Gateway tetap menyimpan aset commit aktif dan rollback. Tidak ada perubahan kebijakan retensi image/aset, konfigurasi gateway, atau restart layanan untuk mekanisme ini. HTML root dan deep link tetap memakai `Cache-Control: no-cache`; API memakai `no-store`. Service worker tidak menambahkan cache HTML autentikasi, API, atau data pekerjaan.

Sesudah switch, public smoke menerima manifest kandidat dan memeriksa seluruh JS/CSS rilis, termasuk bundle halaman lazy dan dependency bersama. Manifest wajib dan tidak boleh kosong; perbaikan gateway terencana juga memakai manifest rilis aktif. Aset kosong, MIME salah, path tidak sah, dan bundle yang hilang menggagalkan pemeriksaan. Kegagalan memulihkan rute sebelumnya sebelum slot lama dihentikan. Manifest tetap privat di direktori gateway.

## Pengujian yang dapat diulang

Gunakan database PostgreSQL dan Mailpit lokal sementara. Jangan menjalankan seed, pengujian tulis, atau fixture akun pada database VPS.

```sh
npm run test:frontend -- --maxWorkers=2
npm run test:backend
npm run test:deployment
node --test ui-audit/route-coverage.test.mjs
npm run test:ui-audit -- --workers=2
npx playwright test --config playwright.release-audit.config.ts --workers=1
```

`UI_LAYOUT_SWEEP=1` menambahkan pemeriksaan lebar 300–1024 px, kedua sisi breakpoint, tinggi pendek/panjang, serta teks 125% dan 150%. Jalankan browser suite secara berurutan pada komputer dengan RAM terbatas; persaingan resource antarrunner dapat menyebabkan timeout pengujian yang tidak menggambarkan server staging.

Suite pergantian rilis membangun dua varian nyata ke direktori unik di `test-results`. HTTP fixture memakai cache immutable untuk aset hash dan `no-cache` untuk HTML. Tes transisi tidak menggunakan `page.route`, sehingga cache browser tetap aktif. API fixture pada suite ini mengisolasi skenario rilis; regresi E2E terpisah memakai backend/database/email lokal nyata.

Katalog diuji pada Chromium desktop/mobile, WebKit desktop/mobile, dan Firefox desktop/viewport sempit. WebKit di Windows merupakan bukti mesin browser, bukan pengujian perangkat iPhone fisik. Pengujian suara memakai transport/provider fixture dan tidak membeli sesi AI. Gangguan host, jaringan eksternal, kapasitas VPS, migrasi yang tidak kompatibel, serta layanan SMTP/AI eksternal tetap memiliki batas operasional tersendiri.

Matriks tiga engine berjalan pada job `ui-release-recovery` di workflow regresi yang sudah ada, menggunakan runner GitHub terisolasi. Job ini tidak menjadi dependensi deployment atau required check baru. Artifact hanya memuat screenshot dan laporan fixture; trace sesi tidak diterbitkan.

Dispatch manual dapat memilih `native_only=true` untuk mengulang matriks rilis tanpa mengulang UI/E2E yang sudah lulus. Pilihan itu tidak melewati job pada event PR; seluruh regresi tetap berjalan pada PR.

Hasil, jumlah pengujian final, dan verifikasi staging dicatat pada deskripsi PR. Screenshot/trace/metric pengujian tersedia di `test-results` lokal; jangan menerbitkan trace berisi kredensial fixture atau sesi pengguna.

Rujukan perilaku platform: [Vite load error handling](https://vite.dev/guide/build.html#load-error-handling), [React Router error boundaries](https://reactrouter.com/how-to/error-boundary).
