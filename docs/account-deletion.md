# Penghapusan akun oleh Superadmin

Tombol Hapus akun berada di detail akun pengguna, termasuk akun yang aksesnya telah dicabut. Undangan yang belum diaktifkan tetap dikelola melalui Cabut akses. Desain dialog desktop/mobile dibuat dengan ImageGen dan disetujui pemilik sebelum implementasi.

Penghapusan akun berbeda dari Cabut akses: kredensial dan sesi dihapus, seluruh draft/klaim registrasi terkait dibersihkan, token pemulihan dihapus, serta undangan lama yang belum diaktifkan dibatalkan. Email dibebaskan untuk pendaftaran atau undangan baru. Pengguna yang telah dihapus tidak muncul di daftar/detail pengguna dan tidak dapat login lagi dengan kredensial atau sesi lamanya.

Identitas teknis minimal tetap disimpan untuk foreign key dan audit: `account_access.deleted_at` ditetapkan, status harus revoked, dan email pada profil diganti alamat internal acak pada domain `.invalid`. Alamat ini bukan mailbox atau akun login. Nama membership diberi penanda `(Akun dihapus)`. Nama/email yang sudah tercatat pada audit historis tetap dipertahankan. Tidak ada mekanisme pemulihan identitas terhapus. Pembatasan percobaan registrasi dan pengiriman email tetap berlaku; penghapusan akun tidak mereset penghitung keamanan tersebut.

Timesheet, tugas, proyek, PIC, tanggal, status, versi, dan riwayat perubahan pekerjaan tidak dihapus atau diubah oleh operasi ini. Pekerjaan selesai tetap selesai. Pengguna yang mendaftar lagi dengan email/nama yang sama memperoleh ID baru, memverifikasi email kembali, dan menyelesaikan onboarding yang berlaku. Riwayat PIC lama tidak dipindahkan. Izin membaca pekerjaan bersama dalam divisi tetap mengikuti peran/divisi normal; identitas baru tidak mengambil kepemilikan identitas lama.

## Kontrak dan transaksi

- `DELETE /api/admin/users/:id/account`, body `{ "version": 1 }`, hanya Superadmin dengan sesi dan origin yang sah. Versi wajib positif dan sesuai versi terkini. Respons berhasil `{ "id": "...", "deleted": true }`.
- `DELETE /api/admin/users/:id` tetap berarti Cabut akses; tidak dipakai sebagai fallback penghapusan akun.
- Backend menolak akun sendiri, Superadmin aktif terakhir, target undangan, akun yang sudah dihapus, dan versi usang. Tidak ada mode force atau endpoint untuk memulihkan akun.
- Fungsi database memakai pengecekan otoritas, global authority lock, email locks yang sama dengan registrasi/undangan, serta row lock. Kredensial, sesi, draft, dan perubahan identitas berada pada transaksi yang sama. Jika salah satu tahap gagal, seluruh operasi dibatalkan.
- Trigger mencegah sesi/kredensial yang terlambat masuk menghidupkan kembali identitas yang sudah dihapus. Membership, tugas, proyek, dan audit tetap memiliki referensi yang valid.
- Tombol konfirmasi menampilkan spinner sesuai permintaan nyata, menolak submit ganda, dan tidak bisa ditutup saat proses berlangsung. Kegagalan ditampilkan dan dapat dicoba lagi. Keberhasilan membersihkan cache detail pengguna, menyegarkan data admin, dan kembali ke daftar pengguna.

Migrasi bersifat forward-only karena kredensial yang dihapus tidak dapat dipulihkan. Skema tambahan kompatibel dengan slot aplikasi lama selama blue-green rollout; tidak ada migrasi yang menghapus tabel pekerjaan atau kolom yang dibutuhkan versi sebelumnya.
