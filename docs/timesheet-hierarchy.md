# Hierarki Timesheet

Rancangan [42 mockup ImageGen yang disetujui](../mockup/Anggota-Divisi/timesheet-hierarchy/README.md) diterapkan untuk Anggota Divisi: Dashboard, Timesheet, Akun. Timesheet dimulai dari proyek, lalu tugas, lalu tabel rincian pekerjaan. Project/task mobile menggunakan kartu; rincian tetap tabel dua kolom dengan pencatat dan snapshot status di kolom uraian. Desktop memakai tabel empat kolom. Di ruang sangat sempit/teks besar tabel dapat digulir horizontal tanpa melebarkan halaman. Daftar proyek/tugas menjadi kartu di bawah 80rem; kontrol dan tipografi mengikuti breakpoint mobile 48rem. Mobile tidak menampilkan progress bar penyelesaian tugas.

## Interaksi dan API

- `/timesheet`: daftar proyek, pencarian, tambah proyek.
- `/timesheet/projects/:projectId`: daftar tugas, pencarian/filter status, tambah tugas, edit metadata proyek.
- `/timesheet/tasks/:taskId`: informasi tugas dan tabel rincian bertanggal.
- Ikon pensil di daftar/detail membuka `/timesheet/tasks/:taskId/edit`: nama, deskripsi, PIC, status. Proyek/divisi menjadi konteks.
- `/timesheet/tasks/:taskId/updates/new`: tanggal, uraian, dan status tugas setelah update. Pencatat berasal dari sesi server.

GET `/api/projects`, `/api/tasks`, dan `/api/tasks/:id/updates` mengembalikan `{items,page,pageSize,total,pageCount}`. Pencarian dan pagination dilakukan server; ukuran default proyek/tugas 5, rincian 3, maksimum 50. Page di luar hasil dijepit ke halaman terakhir, minimum 1. Ringkasan status global memakai `/api/tasks/summary`, bukan menghitung halaman pertama.

Footer hanya `‹ x/xx ›`, mengikuti scroll setelah seluruh isi daftar. Tidak ada ukuran halaman/rentang data/label panjang maupun footer fixed/sticky. Panah nonaktif pada batas halaman, termasuk 1/1 pada data kosong.

POST `/api/tasks/:id/updates` memerlukan `date`, `description`, `status`, `version`, `requestId` UUID. Task dikunci dalam transaksi: versi usang menghasilkan 409 tanpa perubahan; retry dengan requestId dan payload yang sama mengembalikan hasil yang sudah tersimpan tanpa duplikasi. requestId sama dengan payload/pencatat berbeda ditolak 409. PATCH task memperbarui metadata dan status dengan versi optimistis; perubahan status dicatat sebagai rincian sistem, tidak menimpa rincian terdahulu.

## Data dan batas perubahan

Migrasi `1795651200035_task_updates.sql` menambahkan catatan append-only dengan FK komposit divisi/tugas dan RLS. Tugas lama dipindahkan sekali menjadi rincian `imported` menggunakan tanggal/uraian/status yang ada. Transisi status dari audit juga disalin sebagai rincian `status`; audit asli dipertahankan. Pencatat lama memakai snapshot audit jika tersedia, bukan menganggap PIC sebagai pencatat. Nama pencatat disimpan sebagai snapshot sehingga penghapusan kredensial tidak menghilangkan riwayat pekerjaan.

Tanggal ada pada rincian. Kolom `tasks.date` tetap disimpan sebagai proyeksi untuk pembaca laporan CEO/Superadmin yang sudah ada; bukan input/API tanggal tugas Anggota Divisi. Setelah update baru, proyeksi mengikuti tanggal maksimum rincian. Tugas baru tanpa rincian memiliki tanggal penciptaan untuk kompatibilitas laporan. Penyaringan tanggal member memakai rincian, tanpa fallback ke kolom lama. Semantik pencarian Voice Agent dan laporan lintas peran tidak dirombak dalam perubahan ini.

Status proyek diturunkan melalui trigger dari tugas, dengan kunci baris proyek agar penyelesaian tugas berbeda secara bersamaan tetap konsisten: tanpa tugas/semua Pending → Pending; semua Done → Done; selain itu On Progress. Tidak ada input status proyek independen. Relasi tugas, PIC, dan data divisi tetap diperiksa server.

Rute `/projects`, `/timesheet/new`, `/timesheet/:id`, UI tanggal tugas, komponen/form/status-history member serta stylesheet lama dihapus. Status history readonly untuk audit CEO/Superadmin tetap aktif sesuai tanggung jawabnya. Mockup lama yang digantikan dihapus dari katalog aktif, tanpa fallback/feature flag. Riwayat migrasi lama dipertahankan. CI/CD tidak diubah; pengujian browser hanya lokal.

## Verifikasi

Hasil akhir dan batas pengujian dicatat pada [laporan pengujian](testing/timesheet-hierarchy.md). Pengujian memakai database lokal terisolasi; tidak mengubah data staging atau mengirim email.
