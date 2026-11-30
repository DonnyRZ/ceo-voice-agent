# Catatan revisi mockup Timesheet

Status: disetujui pemilik; acuan implementasi.

## Pagination

- Pagination hanya berupa grup kecil **‹ x/xx ›**, misalnya **‹ 1/20 ›**. Tidak ada rentang data, jumlah per halaman, kata Menampilkan/Halaman, selector, maupun teks tombol Sebelumnya/Berikutnya di footer.
- Letakkan grup di akhir seluruh daftar, rata kanan, dalam aliran dokumen biasa. Pagination ikut scroll dan tidak fixed atau sticky.
- Jangan membuat kartu pagination tersendiri, tombol besar, atau kontrol berulang. Jumlah data pada judul daftar tetap boleh ditampilkan.
- Panah sebelumnya nonaktif pada halaman pertama; berikutnya nonaktif pada halaman terakhir. Pada kondisi kosong, tampilkan 1/1 dengan kedua panah nonaktif.
- Berlaku pada ringkasan proyek dashboard, daftar proyek, daftar tugas, dan tabel rincian pekerjaan. Formulir tidak memiliki pagination.

## Edit seluruh data tugas

- Setiap tugas memiliki aksi **ikon pensil saja** pada daftar dan pada detail tugas. Ikon membuka **halaman Edit Tugas terpisah**.
- Halaman Edit Tugas menyediakan Nama tugas, Deskripsi, PIC, dan Status tugas, diisi dengan data tugas yang sedang diedit. Proyek dan divisi ditampilkan sebagai konteks.
- Tombol Batal di kiri dan Simpan perubahan di kanan, sejajar horizontal.
- Tidak ada lagi tombol Ubah status atau formulir status khusus yang disisipkan pada halaman detail.
- Status tugas tetap Pending, On Progress, atau Done. Pengeditan memperbarui tugas yang sama serta mempertahankan rincian dan riwayat pekerjaan.
- Tanggal kegiatan berada pada rincian/update pekerjaan, bukan pada formulir edit tugas.

## Tabel dan mobile

- Mobile tanpa progress bar penyelesaian tugas beserta track-nya; ringkasan memakai jumlah tugas dan jumlah yang selesai.
- Daftar tugas mobile tetap berupa kartu. Rincian pekerjaan di dalam satu tugas tetap **tabel**, baik desktop maupun mobile, dengan pagination minimalis di akhir tabel.
- Tabel mobile memakai Tanggal dan Rincian pekerjaan. Nama pencatat dan status pada saat update berada dalam kolom rincian. Desktop memakai Tanggal, Rincian pekerjaan, Dicatat oleh, Status tugas.

## Cakupan

Ini acuan visual yang disetujui. Implementasi dan hasil pengujian dijelaskan di [dokumentasi Timesheet](../../../docs/timesheet-hierarchy.md).
