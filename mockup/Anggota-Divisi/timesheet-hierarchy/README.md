# Review mockup — hierarki Timesheet

Status: **disetujui pemilik; acuan implementasi hierarki Timesheet**.

[Buka 18 gambar revisi terbaru](revisi.html) · [Seluruh 42 gambar](index.html) · [Ketentuan revisi](REVISIONS.md)

Seluruh gambar dibuat dengan ImageGen, satu layar per gambar. Paket berisi 14 tampilan utama, 24 variasi kondisi pendukung, 2 contoh daftar 100 tugas, dan 2 halaman Edit Tugas. Masing-masing memiliki versi desktop/mobile terpisah. Katalog hanya menunjuk rancangan terbaru yang disetujui.

## Alur yang direvisi

Dashboard → Timesheet / daftar proyek → Detail proyek / daftar tugas → Detail tugas / tabel rincian pekerjaan.

**Ikon pensil** pada setiap tugas di daftar maupun detail membuka **halaman Edit Tugas terpisah**, berisi nama tugas, deskripsi, PIC, dan status. Batal dan Simpan perubahan sejajar horizontal. Tidak ada lagi formulir khusus edit status pada halaman detail. Proyek dan divisi tampil sebagai konteks; pengeditan memperbarui tugas yang sama serta mempertahankan riwayat pekerjaannya.

**Pagination hanya ‹ x/xx ›**. Tidak ada rentang data, jumlah per halaman, selector, label Halaman/Menampilkan, ataupun teks Sebelumnya/Berikutnya pada footer. Grup kecil di akhir seluruh daftar, ikut scroll, bukan fixed/sticky. Data kosong memakai 1/1 dengan kedua panah nonaktif. Formulir tidak memerlukan pagination.

Mobile tanpa progress bar penyelesaian tugas. Daftar tugas mobile tetap kartu; rincian pekerjaan tetap tabel pada desktop maupun mobile. Desktop memakai empat kolom: Tanggal, Rincian pekerjaan, Dicatat oleh, Status tugas. Mobile memakai dua kolom: Tanggal dan Rincian pekerjaan; pencatat serta status saat update berada di kolom rincian.

Navigasi utama hanya Dashboard, Timesheet, Akun. Tanggal kegiatan berada pada update pekerjaan, bukan pada formulir tambah/edit tugas. Status utama Pending/On Progress/Done berada pada tugas, sedangkan riwayat mempertahankan status pada saat dicatat.

## Katalog

| No. | Tampilan / kondisi | Desktop | Mobile | Revisi |
| --- | --- | --- | --- | --- |
| 01 | Dashboard | [Lihat](desktop/01-dashboard.png) | [Lihat](mobile/01-dashboard.png) | Terbaru |
| 02 | Timesheet — daftar proyek | [Lihat](desktop/02-timesheet-projects.png) | [Lihat](mobile/02-timesheet-projects.png) | Terbaru |
| 03 | Tambah Proyek | [Lihat](desktop/03-project-create.png) | [Lihat](mobile/03-project-create.png) | Tetap |
| 04 | Detail proyek — daftar tugas | [Lihat](desktop/04-project-tasks.png) | [Lihat](mobile/04-project-tasks.png) | Terbaru |
| 05 | Tambah Tugas | [Lihat](desktop/05-task-create.png) | [Lihat](mobile/05-task-create.png) | Tetap |
| 06 | Detail tugas — tabel rincian pekerjaan | [Lihat](desktop/06-task-updates.png) | [Lihat](mobile/06-task-updates.png) | Terbaru |
| 07 | Tambah update pekerjaan | [Lihat](desktop/07-update-create.png) | [Lihat](mobile/07-update-create.png) | Tetap |
| 08 | Timesheet — belum ada proyek | [Lihat](desktop/08-timesheet-projects-empty.png) | [Lihat](mobile/08-timesheet-projects-empty.png) | Terbaru |
| 09 | Detail proyek — belum ada tugas | [Lihat](desktop/09-project-tasks-empty.png) | [Lihat](mobile/09-project-tasks-empty.png) | Terbaru |
| 10 | Detail tugas — tabel rincian kosong | [Lihat](desktop/10-task-updates-empty.png) | [Lihat](mobile/10-task-updates-empty.png) | Terbaru |
| 11 | Tambah proyek — validasi | [Lihat](desktop/11-project-create-invalid.png) | [Lihat](mobile/11-project-create-invalid.png) | Tetap |
| 12 | Tambah tugas — validasi | [Lihat](desktop/12-task-create-invalid.png) | [Lihat](mobile/12-task-create-invalid.png) | Tetap |
| 13 | Tambah update — validasi | [Lihat](desktop/13-update-create-invalid.png) | [Lihat](mobile/13-update-create-invalid.png) | Tetap |
| 14 | Tambah proyek — gagal simpan | [Lihat](desktop/14-project-create-error.png) | [Lihat](mobile/14-project-create-error.png) | Tetap |
| 15 | Tambah tugas — gagal simpan | [Lihat](desktop/15-task-create-error.png) | [Lihat](mobile/15-task-create-error.png) | Tetap |
| 16 | Tambah update — gagal simpan | [Lihat](desktop/16-update-create-error.png) | [Lihat](mobile/16-update-create-error.png) | Tetap |
| 17 | Tambah proyek — menyimpan | [Lihat](desktop/17-project-create-saving.png) | [Lihat](mobile/17-project-create-saving.png) | Tetap |
| 18 | Tambah tugas — menyimpan | [Lihat](desktop/18-task-create-saving.png) | [Lihat](mobile/18-task-create-saving.png) | Tetap |
| 19 | Tambah update — menyimpan | [Lihat](desktop/19-update-create-saving.png) | [Lihat](mobile/19-update-create-saving.png) | Tetap |
| 20 | Detail proyek — contoh 100 tugas | [Lihat](desktop/20-project-tasks-large.png) | [Lihat](mobile/20-project-tasks-large.png) | Terbaru |
| 21 | Edit tugas | [Lihat](desktop/21-task-edit.png) | [Lihat](mobile/21-task-edit.png) | Terbaru |

## Data contoh dan batas review

Podcast Direktur Buzzir memiliki 4 tugas: 2 Done, 1 On Progress, 1 Pending. Media Mantap memiliki 100 tugas: 62 Done, 28 On Progress, 10 Pending. Detail Editing video memakai contoh 100 update, 3 baris pada halaman pertama dari 34 halaman. Data merupakan ilustrasi, bukan pembacaan database.

Gambar adalah acuan visual yang disetujui. Implementasi dan batas verifikasi runtime dicatat di [dokumentasi Timesheet](../../../docs/timesheet-hierarchy.md).

[Manifest ImageGen](manifest.json) mencatat sumber gambar. File asli generated_images dipertahankan. Proposal edit status terdahulu digantikan halaman Edit Tugas.
