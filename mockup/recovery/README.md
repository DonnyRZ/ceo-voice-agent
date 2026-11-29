# Pemulihan aplikasi — disetujui

Pemilik menyetujui revisi desktop dan mobile pada 29 November 2026 setelah menolak rancangan pertama yang terlalu polos. Satu gambar memuat satu layar. Mockup dibuat dengan tool ImageGen bawaan, bukan CLI/API berbayar dari konfigurasi aplikasi.

- [Desktop](desktop.png)
- [Mobile](mobile.png)
- Ilustrasi yang dipakai aplikasi: `frontend/public/pwa/recovery.png` (latar transparan).

Implementasi memakai tipografi/token ukuran aplikasi, tombol mencoba ulang, dan status spinner ketika ada proses nyata. Pada kolom sangat sempit karena pembesaran teks, padding menyesuaikan agar kata utuh tetap muat. Font tidak diperkecil dan overflow tidak disembunyikan.

Prompt final dan peran gambar referensi dicatat pada [prompts.json](prompts.json). Versi pertama yang ditolak tidak menjadi aset aplikasi.
