# Dokumentasi mockup Ruang Kerja

Satu file gambar memuat satu mockup layar. Versi desktop dan mobile disimpan terpisah. Logo aplikasi berada di [folder logo](../logo/).

## Hierarki Timesheet — disetujui 30 November 2026

[Katalog 42 mockup ImageGen desktop/mobile](Anggota-Divisi/timesheet-hierarchy/README.md) menjadi satu-satunya acuan aktif untuk dashboard dan Timesheet Anggota Divisi. Navigasi tiga menu, Proyek → Tugas → tabel rincian, pagination `‹ x/xx ›` di akhir scroll, dan ikon pensil membuka halaman Edit Tugas. Mobile tanpa progress bar tugas. Gambar alur lama 01–09 beserta kondisi timesheet lama dihapus; riwayat tersedia melalui Git.

## Pengaturan domain registrasi Superadmin — disetujui 29 November 2026

Empat mockup ImageGen telah disetujui pemilik:

- Halaman Akun dengan bagian Pengaturan: [desktop](Superadmin/desktop/26-akun-pengaturan.png) dan [mobile](Superadmin/mobile/26-akun-pengaturan.png).
- Halaman Registrasi untuk melihat/menambah domain: [desktop](Superadmin/desktop/27-registrasi-domain.png) dan [mobile](Superadmin/mobile/27-registrasi-domain.png).

Ikon Akun membuka halaman Akun langsung, tanpa dropdown. Menu Registrasi pada bagian Pengaturan membuka pengelolaan domain; tautan Akun di halaman Registrasi kembali ke induknya. Desktop juga menyediakan pintasan Pengaturan pada sidebar. Navigasi bawah mobile tetap lima menu. Draft mockup dengan induk Pengaturan yang belum memiliki jalur masuk tidak menjadi referensi implementasi.

Revisi hapus domain telah disetujui pemilik: gambar Registrasi pada lokasi kanonis di atas diganti dengan tombol Hapus per domain. Dialog konfirmasi: [desktop](Superadmin/desktop/kondisi/28-konfirmasi-hapus-domain.png) dan [mobile](Superadmin/mobile/kondisi/28-konfirmasi-hapus-domain.png). Penghapusan membatasi pendaftaran baru, sementara akun yang sudah ada tetap dapat digunakan. Batal dan Hapus domain sejajar horizontal. Gambar daftar tanpa tindakan hapus tidak menjadi referensi aktif.

## Edit nama — disetujui 29 November 2026

Empat mockup ImageGen telah ditinjau dan disetujui pemilik sebelum implementasi:

- Akun Anggota Divisi: [desktop](Anggota-Divisi/desktop/16-edit-nama.png), [mobile](Anggota-Divisi/mobile/16-edit-nama.png).
- Detail pengguna Superadmin: [desktop](Superadmin/desktop/07-detail-hak-akses.png), [mobile](Superadmin/mobile/07-detail-hak-akses.png).

Anggota Divisi hanya mengubah nama sendiri; email/divisi tidak menjadi input yang bisa diedit anggota. Superadmin mengubah nama lewat formulir detail yang sama dengan peran/divisi. Referensi detail pengguna lama ditimpa di lokasi kanonis, tanpa jalur tampilan lama.

## Registrasi Anggota Divisi — disetujui

Dibuat dengan OpenAI ImageGen pada 28 November 2026. Seluruh rangkaian desktop, Android, dan iPhone telah disetujui pemilik pada 28 November 2026. Implementasi dan batas platform dicatat pada [dokumentasi registrasi](../docs/member-registration.md).

| Versi | Gambar |
| --- | --- |
| Desktop | [Registrasi Anggota Divisi](Anggota-Divisi/desktop/15-registrasi.png) |
| Mobile Android | [Alur login, registrasi, dan pemasangan](Anggota-Divisi/mobile/onboarding-android/README.md) |
| Mobile iPhone | [Pilihan perangkat, panduan Safari, dan membuka aplikasi](Anggota-Divisi/mobile/onboarding-iphone/README.md) |

Isi data akun tetap: nama lengkap, email perusahaan, divisi, kata sandi, dan konfirmasi. Kedua ukuran layar memakai Simpan dan lanjut → verifikasi email. Pengiriman dipicu tombol Kirim email verifikasi; email berisi tombol hyperlink menuju konfirmasi. Desktop selesai setelah verifikasi. HP menunggu verifikasi di browser asal sebelum memilih Android/iPhone dan memasang aplikasi.

Rancangan revisi menggunakan ImageGen, satu mockup per gambar. Pemilik secara eksplisit mengizinkan implementasi setelah mockup dibuat pada tugas ini. Versi gambar yang digantikan ditimpa pada lokasi kanonis; riwayat tersedia melalui Git.

- [Verifikasi desktop](Anggota-Divisi/desktop/registration-verification/README.md)
- [Verifikasi mobile dan perpindahan perangkat](Anggota-Divisi/mobile/registration-verification/README.md)
- [Email verifikasi bertombol](Anggota-Divisi/email/README.md)

Ukuran implementasi mengikuti [standar konsistensi UI](../docs/ui-consistency.md). Desktop aktif setelah konfirmasi email. Mobile aktif setelah verifikasi email dan penyelesaian tahap pemasangan/panduan; email terverifikasi saja belum menyelesaikan registrasi.

## Login Superadmin — dokumentasi yang sudah tersedia

Kedua mockup berikut sudah tersimpan di repository sebelum penambahan mockup registrasi:

| Versi | Gambar |
| --- | --- |
| Desktop | [Login Superadmin](Superadmin/desktop/24-login-superadmin.png) |
| Mobile | [Login Superadmin](Superadmin/mobile/24-login-superadmin.png) |

Catatan: gambar login Superadmin merupakan referensi desain terdahulu. Aturan terbaru tentang keseragaman ukuran, login tanpa scroll, serta penghapusan panah dan teks kembali ke login pengguna **menggantikan bagian gambar lama yang bertentangan**, sesuai [aturan frontend](../agents/frontend.md) dan [konsistensi UI](../agents/ui-consistency.md). Jangan mengembalikan elemen lama tersebut saat implementasi.

## Konfirmasi lintas browser dan animasi loading

Rancangan ImageGen dibuat sebelum implementasi dalam tugas sembilan langkah yang diotorisasi pemilik.

- [Konfirmasi kata sandi — desktop](Anggota-Divisi/desktop/registration-verification/confirm-password.png)
- [Konfirmasi kata sandi — mobile](Anggota-Divisi/mobile/registration-verification/confirm-password.png)
- [Loading tombol — desktop](Anggota-Divisi/desktop/registration-verification/verifying.png)
- [Loading tombol — mobile](Anggota-Divisi/mobile/registration-verification/verifying.png)
- [Loading sesi — desktop](Anggota-Divisi/desktop/loading/session.png)
- [Loading sesi — mobile](Anggota-Divisi/mobile/loading/session.png)

Pola spinner kecil dengan teks tanpa ellipsis diterapkan pada loading data, tombol, dialog, dan dropdown di seluruh peran. Spinner sesi berukuran 32 px CSS, spinner inline 20 px; kontrol mengikuti standar ukuran aplikasi. Gambar memperlihatkan keadaan animasi secara statis, bukan pengukur progres atau bukti proses selesai.

### Loading undangan Superadmin
- [Desktop](Superadmin/desktop/kondisi/25-memuat-undangan.png) dan [mobile](Superadmin/mobile/kondisi/25-memuat-undangan.png): dibuat dengan ImageGen sebelum implementasi. Daftar divisi menampilkan animasi selama permintaan berjalan; riwayat undangan desktop juga membedakan memuat dari data kosong.

### Android setelah pemasangan — revisi 29 November 2026

[Layar terpasang](Anggota-Divisi/mobile/onboarding-android/05-aplikasi-terpasang.png) diganti dengan hasil ImageGen yang disetujui pemilik: petunjuk mencari ikon Ruang Kerja di HP dan tombol “Lanjut di browser”. Gambar lama tidak lagi menjadi referensi aktif; riwayat tersimpan di Git.

### Hapus akun Superadmin — 29 November 2026

Mockup ImageGen [desktop](Superadmin/desktop/25-hapus-akun.png) dan [mobile](Superadmin/mobile/25-hapus-akun.png) telah disetujui pemilik. Referensi ini menambahkan tindakan Hapus akun pada detail pengguna dan dialog konfirmasi dengan Batal di kiri serta Hapus akun di kanan. Timesheet/pekerjaan/riwayat tetap disimpan; email bisa digunakan untuk akun baru tanpa membawa riwayat lama. Pada viewport sempit/teks diperbesar, isi dialog menyusun ulang tanpa mengecilkan ukuran komponen. Tidak ada fitur pemulihan riwayat.
