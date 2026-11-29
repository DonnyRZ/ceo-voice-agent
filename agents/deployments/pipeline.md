# Pipeline cepat dan dapat diulang

- Jalur rilis hanya memuat validasi branch, pengujian backend/database/unit, typecheck/build, smoke test container, pengiriman image, migrasi, dan health check.
- Keputusan pemilik 29 November 2026: hapus seluruh workflow pemeriksaan UI terpisah beserta job `ui-regression` dan `ui-consistency`. Dilarang mempertahankan atau membuat ulang penggantinya, baik melalui pemicu PR, push, jadwal, maupun manual. Bersihkan referensi required check UI yang sudah tidak dijalankan; pertahankan `checks` dan `branch-policy`.
- Jangan memindahkan Chromium, Playwright, audit screenshot, matriks viewport, atau regresi browser tersebut ke checks utama, job package/deploy, atau VPS. Pengujian UI lokal saat mengerjakan fitur tetap mengikuti instruksi pemilik dan standar frontend; aturan konsistensi UI bukan izin membuat gate CI baru.
- Pipeline utama yang sudah berjalan harus dipertahankan: validasi branch, unit/backend/frontend tanpa browser, pengujian database, typecheck/build, smoke test container, package, backup, migrasi, health check, dan deployment. Permintaan perubahan fitur atau dokumentasi bukan izin mengubah workflow, pemicu, dependensi job, atau proteksi rilis. Perubahan/optimisasi pipeline utama hanya atas permintaan eksplisit pemilik.
- Bangun frontend/backend sekali di runner dan teruskan artifact commit yang sama ke image runtime. Hindari build ulang dan instalasi dependency development dalam Docker. VPS menjalankan image yang sudah diuji; jangan npm install/build di VPS.
- Rilis hanya commit hasil merge PR yang sah dan masih menjadi head branch tujuan. Direct push tidak boleh dipublikasikan atau di-deploy.
- Gunakan concurrency per lingkungan dan lock VPS. Jangan membatalkan deployment yang sudah mengubah server untuk memberi jalan kepada commit baru.
- Cache/pakai ulang image infrastruktur yang tersedia. Jangan menambah pemeriksaan browser atau uji berbayar OpenAI pada jalur deploy.
- Job deploy memakai runner VPS khusus dengan token otomatis GitHub untuk menarik image GHCR. Build/checks/package tetap pada runner GitHub; dilarang memasang runner repository lain sebagai pengganti tanpa konfigurasi tersendiri.
- Validasi konfigurasi, backup, dan health check tetap wajib. Jangan menghapus pemeriksaan inti, menambah required check baru, atau melewati proteksi branch dengan alasan mempercepat rilis.

- Jangan memindahkan beban lain dari workflow UI yang dihapus ke pipeline utama atau VPS. Pengujian mendalam di luar jalur rilis dilakukan sesuai kebutuhan pekerjaan tanpa membuat ulang workflow UI. Perubahan dokumentasi saja tidak memerlukan browser atau audit visual aplikasi.
