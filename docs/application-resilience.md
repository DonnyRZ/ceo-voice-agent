# Ketahanan pemuatan aplikasi

Audit 29 November 2026 berangkat dari kegagalan CSS halaman Superadmin pada tab yang masih memakai rilis lama. Cakupan mencakup 44 pola rute, 53 layar pada katalog audit (52 layar aplikasi dan satu halaman offline), 29 modul rute lazy, sesi, API, cache, dan pergantian rilis. Ini bukan jaminan terhadap seluruh kemungkinan gangguan di masa depan.

## Pemulihan sebelum dan sesudah React

HTML memuat tampilan pemulihan, CSS kecil, dan bootstrap tanpa request JavaScript tambahan. Stylesheet entry diunduh tanpa menahan pengecatan HTML; bootstrap menerapkannya dan menunggu hasilnya sebelum React dipasang. JavaScript atau CSS yang macet tetap menyisakan tampilan yang dapat dipakai. Gambar dan font pemulihan bersifat tambahan; kegagalannya tidak menghilangkan teks/tombol.

Ilustrasi baru diminta ketika kegagalan menetap; pemuatan normal tidak mengunduh gambar pemulihan. GET dan HEAD deep link mendapat HTML/header revalidasi yang konsisten. Namespace aset yang hilang tetap 404 meskipun URL tidak berakhiran ekstensi.

Bootstrap menangani kegagalan resource awal dan `vite:preloadError`. Ia mengambil HTML root dengan `cache: no-store`, memastikan origin dan MIME, lalu memeriksa entry dan stylesheet terbaru. Pada build yang sama, aset yang gagal juga harus tersedia kembali. Memeriksa byte awal bukan bukti bahwa seluruh kode bebas bug; validasi build dan pengujian aplikasi tetap diperlukan.

Reload otomatis mempertahankan tujuan navigasi router, query, fragment, dan cookie, termasuk ketika import gagal sebelum history browser berpindah. Tujuan fragment saja tetap memuat ulang dokumen rilis terbaru. Maksimal dua entry tujuan berbeda dalam lima menit per tab; entry yang sama hanya dicoba sekali pada jendela itu. Penyimpanan yang tidak tersedia, respons rusak, atau aset yang masih hilang menghasilkan tampilan pemulihan. Tombol mencoba ulang merupakan tindakan pengguna yang terpisah. Tidak ada penulisan ulang POST/PATCH/DELETE secara otomatis.

Tab yang belum pernah memuat kode pemulihan tidak dapat dipatch dari server tanpa navigasi dokumen. Mekanisme ini melindungi tab yang telah memuatnya; listener preload pada rilis sebelumnya juga dapat menemukan entry rilis baru ketika aset lama hilang.

Reload otomatis ditahan ketika kontrol formulir yang diedit masih terhubung ke dokumen, kata sandi diisi password manager, mutasi sedang berjalan, atau sesi suara sedang membuka/berlangsung. Hanya URL bundle publik dan batas percobaan disimpan pada sessionStorage; nilai kontrol, kata sandi, token verifikasi, dan isi sesi tidak disalin ke penyimpanan browser oleh mekanisme ini.

Permintaan pemeriksaan aset dibatasi lima detik. Bootstrap awal memiliki batas 15 detik, pemuatan rute lazy 20 detik, dan transport JSON API 30 detik. Batas API tidak mengulang operasi tulis. Pembatalan eksplisit dari pemanggil dipertahankan. Error jaringan, JSON terpotong, dan HTML yang menyamar sebagai JSON diubah menjadi error aplikasi yang dapat ditangani halaman.

Error pemuatan/render rute ditangani pada root router dengan tampilan yang disetujui pemilik. Pesan dan stack trace bawaan framework tidak dirender kepada pengguna. Kesalahan evaluasi kode tetap dianggap kegagalan; mekanisme ini tidak mengaku telah memperbaiki bug pemrograman hanya dengan memuat ulang.

## Perlindungan rilis

Gateway tetap menyimpan aset commit aktif dan rollback. Tidak ada perubahan kebijakan retensi image/aset, konfigurasi gateway, atau restart layanan untuk mekanisme ini. HTML root dan deep link tetap memakai `Cache-Control: no-cache`; API memakai `no-store`. Service worker tidak menambahkan cache HTML autentikasi, API, atau data pekerjaan.

Pipeline utama, smoke test, backup, migrasi, dan health check tetap memakai implementasi develop yang sudah berjalan. Perubahan ini tidak menambahkan workflow UI, job manual pengganti, atau pengujian browser pada deployment/VPS. Pengujian browser berikut dijalankan lokal sesuai kebutuhan perbaikan aplikasi.

## Navigasi undangan dan pemulihan jaringan

Reproduksi pada develop `bc5e138` menunjukkan celah sebelum HTML aplikasi berhasil diterima: service worker mengubah setiap penolakan fetch navigasi menjadi pesan “Anda sedang offline”, meskipun `navigator.onLine` masih benar dan health API dapat diakses. Tombol pada dokumen tersebut menuju `/launch`, sehingga meninggalkan `/activate` beserta fragment token undangan. Perbaikan aset di atas baru berjalan setelah HTML diterima dan tidak menutup celah ini. Reproduksi membuktikan mekanisme kesalahannya; tanpa rekaman jaringan saat kejadian, penyebab penolakan fetch pada HP pemilik belum dapat ditetapkan.

Worker sekarang mencoba ulang GET dokumen sekali dengan `cache: no-store`. Respons HTTP, termasuk status gagal, tetap diteruskan tanpa diulang; POST dan seluruh `/api` tidak diintersepsi atau diputar ulang. Jika jaringan tetap gagal, dokumen anonim memakai template, CSS inline, dan ilustrasi pemulihan yang sama dengan rancangan pemilik di `mockup/recovery/`. Dokumen lama di public dihapus; build dan development menghasilkan satu dokumen pemulihan pada `/pwa/offline.html`. Pesannya tidak menyimpulkan perangkat pasti offline.

“Coba lagi” menjalankan reload pada URL yang sedang dibuka, mempertahankan path, query, dan fragment, lalu memperlihatkan spinner selama navigasi nyata. Token tidak disalin ke cache, query tambahan, atau penyimpanan browser. Membuka, memuat ulang, dan menutup lalu membuka undangan tetap tidak mengaktifkan akun; pengguna harus mengirim formulir aktivasi. Token baru dikonsumsi oleh backend setelah aktivasi berhasil.

Cache publik `rk-public-v3` hanya berisi dua ikon, font, ilustrasi, dan dokumen pemulihan anonim. Update worker melakukan `skipWaiting` setelah seluruh aset tersebut tersedia, membuang namespace cache publik aplikasi yang lama, lalu mengambil kendali tanpa me-reload formulir terbuka. Cache aplikasi lain tidak disentuh. Header worker memakai revalidasi `no-cache`. Dokumen yang sudah terlanjur ditampilkan oleh worker lama tidak dapat diubah secara retroaktif; pembaruan berlaku untuk navigasi berikutnya setelah worker baru aktif.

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

Regresi terfokus `e2e/activation-recovery.spec.ts` memakai HTTP server lokal dengan socket navigasi yang sengaja diputus, service worker nyata, serta backend/database dan Mailpit lokal. Skenarionya mencakup koneksi aktif tetapi navigasi gagal, offline sungguhan, tujuan/fragment tetap utuh, buka-tutup tautan, undangan CEO hingga login dalam konteks browser terpisah, token sekali pakai, cache publik tanpa data akun, dan update worker tanpa kehilangan isian. Fixture tidak memakai token pemilik atau inbox eksternal. Unit worker juga menguji batas satu retry, pengecualian API/POST, HTTP error, kegagalan precache, dan pembersihan cache. Ini merupakan emulasi Chromium desktop/mobile, bukan bukti langsung dari Gmail atau perangkat Android fisik pemilik.

Katalog diuji pada Chromium desktop/mobile, WebKit desktop/mobile, dan Firefox desktop/viewport sempit. WebKit di Windows merupakan bukti mesin browser, bukan pengujian perangkat iPhone fisik. Pengujian suara memakai transport/provider fixture dan tidak membeli sesi AI. Gangguan host, jaringan eksternal, kapasitas VPS, migrasi yang tidak kompatibel, serta layanan SMTP/AI eksternal tetap memiliki batas operasional tersendiri.

Hasil, jumlah pengujian final, dan verifikasi staging dicatat pada deskripsi PR. Screenshot/trace/metric pengujian tersedia di `test-results` lokal; jangan menerbitkan trace berisi kredensial fixture atau sesi pengguna.

Rujukan perilaku platform: [Vite load error handling](https://vite.dev/guide/build.html#load-error-handling), [React Router error boundaries](https://reactrouter.com/how-to/error-boundary).
