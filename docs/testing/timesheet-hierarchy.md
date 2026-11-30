# Verifikasi hierarki Timesheet — 30 November 2026

Pengujian memakai backend/database lokal terisolasi yang dibuat dan dibuang oleh fixture. Data staging tidak diubah dan email tidak dikirim.

| Pemeriksaan | Hasil akhir |
| --- | --- |
| Backend/database | 56 berkas, 285/285 tes lulus |
| Kebijakan PostgreSQL dan audit (pgTAP) | 113/113 lulus pada database baru terisolasi |
| Unit frontend | 37/37 lulus |
| Browser dengan API/database nyata | 22/22 desktop/mobile lulus |
| Audit render terkonsolidasi | 406/406 skenario unik lulus, tanpa skip/flaky pada hasil terakhir masing-masing skenario |
| Matriks mobile | 226 kondisi capture × 41 kombinasi = 9.266 pemeriksaan, tanpa temuan layout pada hasil akhir |
| Kontrak katalog/loading | 3/3 lulus; seluruh 44 pola rute tercakup oleh 53 layar dan 145 kondisi dasar |
| Typecheck, build frontend, build server | Lulus |

Cakupan fungsional: proyek → tugas → rincian bertanggal, edit seluruh data melalui ikon pensil, validasi, pencarian/filter, pagination 100 tugas, perpindahan halaman rincian, riwayat yang bertahan setelah edit, retry setelah respons hilang tanpa duplikasi, versi usang, update bersamaan, status proyek dari beberapa tugas yang selesai bersamaan, RLS, serta pembaca CEO/Superadmin. Migrasi diuji pada database dengan data lama: tugas/tanggal/uraian/status dan audit asli tetap utuh; transisi status lama juga tampil pada rincian baru.

Audit mencakup halaman publik, registrasi/onboarding, Anggota Divisi, Superadmin dan CEO. Setiap capture mobile diperiksa pada 41 kombinasi: lebar 300–1024 px melalui sampel kedua sisi breakpoint; teks 125%/150% pada mobile dan desktop; tinggi pendek/panjang; landscape. Pemeriksaan mengukur range kata, clipping, tabrakan kontrol/ikon, jarak badge, kesejajaran angka, overflow halaman, dan animasi loading. Pagination di dalam aliran dokumen dibedakan dari navigasi fixed agar benturan isi tetap diperiksa pada lapisan yang benar.

Putaran discovery menemukan pemenggalan nama panjang, kolom PIC sempit, jarak badge, serta tombol simpan pada teks besar. Semuanya diperbaiki dan diuji ulang. Angka 406 adalah hasil terkonsolidasi: sapuan lintas aplikasi dilanjutkan pengulangan 122 skenario terkait dan 13 skenario terdampak penyesuaian terakhir. Hasil gagal dari build sebelumnya tidak dihitung sebagai lulus.

Review visual mencakup render desktop/mobile, tabel rincian, footer pagination, halaman edit, kondisi kosong/gagal/menyimpan, dan contoh nama panjang. Bukti lokal berada di `test-results/ui-audit-hierarchy-final/`, `test-results/ui-audit-hierarchy-verified/`, `test-results/ui-audit-hierarchy-spacing-final/` serta `test-results/hierarchy-review/`. Ringkasan mesin: `test-results/hierarchy-review/consolidated.json`. Screenshot iterasi sebagian disimpan sebagai WebP untuk membatasi penggunaan disk; hasil JSON tetap dipertahankan.

Emulasi Chromium dan sampel viewport tidak menjamin seluruh perangkat fisik/browser telah diuji. Tabel dapat digulir horizontal pada ruang sangat sempit/teks besar tanpa melebarkan halaman. Semantik retrieval Voice Agent dan filter laporan lama tetap memakai kontrak reporting yang dijelaskan di [implementasi](../timesheet-hierarchy.md). Tidak ada workflow/job/gate UI CI/CD baru atau perubahan pipeline deployment.

## Perbaikan required check PR #40

Run CI pertama menemukan satu kegagalan pgTAP pada riwayat status proyek. Verifikasi lokal sebelum PR belum menjalankan berkas `backend/db/pgtap.sql`. Fixture tersebut masih mengubah status proyek menjadi On Progress secara manual setelah tugas selesai; trigger baru sebelumnya sudah menetapkan proyek menjadi Done, sehingga riwayat aktual berbeda dari ekspektasi lama.

Kegagalan yang sama direproduksi pada database baru tanpa seed aplikasi. Fixture sekarang mengubah status melalui tugas, lalu memeriksa status proyek Done dan transisi audit Pending → Done yang dibaca CEO. Seluruh 113 pemeriksaan pgTAP lulus dengan runner `psql` dan opsi yang sama dengan langkah CI. Database pengujian dibuang setelah selesai. Workflow, required checks, dan implementasi aplikasi tidak diubah untuk perbaikan ini.

Jalankan regresi utama dengan `npm run test:backend`, `npm run test:frontend`, `npm run build`, `npm run build:server`, dan `npm run test:e2e -- e2e/timesheets.spec.ts e2e/projects.spec.ts e2e/save-recovery.spec.ts e2e/responsive.spec.ts e2e/session.spec.ts e2e/ceo/cross-role.spec.ts`. Audit browser tetap lokal memakai katalog `ui-audit/`.
