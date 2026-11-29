# Perubahan nama

Anggota Divisi menyimpan nama sendiri melalui `PATCH /api/account/profile` dengan body `{ "name": "Nama lengkap" }`. Endpoint memerlukan sesi aktif, origin yang sah, dan hanya menerima satu field nama (trim, 1–120 karakter). ID target berasal dari sesi; email, peran, dan divisi tidak bisa ditulis melalui endpoint ini.

Nama profil dan membership divisi aktif diperbarui dalam satu transaksi. Versi akses bertambah agar formulir Superadmin yang dibuka sebelumnya tidak menimpa perubahan nama baru. ID akun, kredensial, sesi, penugasan, status pekerjaan, dan snapshot riwayat tidak berubah. Nama lama pada membership divisi terdahulu tetap merupakan catatan historis, mengikuti perilaku perubahan nama Superadmin yang sudah ada.

Superadmin menggunakan `PATCH /api/admin/users/:id` yang sudah mendukung field `name`. Kolom baru di detail pengguna memakai validasi dan pengecekan versi yang sama. Tidak ada fitur edit email baru dalam perubahan ini. CEO dan akun Superadmin sendiri tetap menggunakan tampilan Akun yang sudah ada; Superadmin mengubah nama melalui detail pengguna.

UI mengikuti [mockup yang disetujui](../mockup/README.md#edit-nama--disetujui-29-november-2026). Spinner mengikuti permintaan simpan nyata; gagal simpan mempertahankan input dan identitas terakhir yang berhasil disimpan.
