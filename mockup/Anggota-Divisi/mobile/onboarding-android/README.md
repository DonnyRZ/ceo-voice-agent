# Onboarding Android — disetujui

Enam gambar terpisah dibuat menggunakan OpenAI ImageGen pada 28 November 2026. Satu gambar berisi satu mockup, bukan gabungan layar. Disetujui pemilik pada 28 November 2026; lihat [implementasi registrasi](../../../../docs/member-registration.md). Desktop memakai [rancangan yang diperbarui](../../desktop/15-registrasi.png).

| Urutan | Layar | Gambar |
| --- | --- | --- |
| 0 | Login dengan pintu masuk registrasi | [Login](00-login.png) |
| 1 | Data akun, Simpan dan lanjut | [Data akun](01-data-akun.png) |
| 2 | Pilihan Android/iPhone, Android dipilih | [Perangkat](02-pilih-perangkat.png) |
| 3 | Panduan dan tombol pemasangan Android | [Pasang aplikasi](03-pasang-aplikasi.png) |
| 4 | Menunggu hasil pemasangan | [Menunggu pemasangan](04-menunggu-pemasangan.png) |
| 5 | Terpasang, petunjuk ikon dan pilihan browser | [Aplikasi terpasang](05-aplikasi-terpasang.png) |

Alur yang disetujui: Login → Daftar Anggota Divisi → Simpan dan lanjut → kirim/verifikasi email → Lanjutkan → pilih Android → Lanjutkan → Pasang aplikasi → konfirmasi browser → menunggu hasil → cari ikon aplikasi di HP atau pilih Lanjut di browser. Tombol Sebelumnya mengembalikan pengguna ke langkah sebelumnya dengan data tetap dipertahankan. Kata sandi tidak dipersistenkan di penyimpanan browser.

Pada login, pengguna yang belum punya akun mendapatkan tombol Daftar Anggota Divisi. Pada data akun, pengguna yang sudah punya akun tetap bisa memilih Masuk. Indikator onboarding memakai empat langkah: Data akun, Verifikasi, Perangkat, Pasang; pemasangan memiliki kondisi siap, menunggu, dan selesai.

## Batas perilaku yang harus dipertahankan

- Pemasangan PWA memerlukan dukungan browser dan konfirmasi pengguna. Tombol Android atau Pasang aplikasi tidak boleh mengklaim dapat memasang secara diam-diam.
- Indikator menunggu adalah representasi statis animasi loading. Tidak ada persentase, durasi pasti, atau kemajuan unduhan yang dikarang.
- Revisi visual: kartu menunggu hanya memakai spinner sebagai visual utama, tanpa tile logo aplikasi atau tulisan Ruang Kerja di atas spinner. Logo pada header halaman tetap dipertahankan.
- Status selesai hanya boleh ditampilkan berdasarkan bukti pemasangan yang tersedia. Perilaku dan event aktual browser perlu diuji saat implementasi; gambar tidak membuktikan dukungan browser tersebut.
- Revisi selesai disetujui pemilik pada 29 November 2026: gunakan kalimat “Ruang Kerja sudah terpasang di HP Anda” dan petunjuk mencari ikon di layar utama/daftar aplikasi. Tombol “Lanjut di browser” adalah pilihan eksplisit memakai browser pada tab yang sama. Tombol pembuka aplikasi, petunjuk alternatif bersyarat, serta tindakan Lihat cara membuka sudah dihapus; tidak ada upaya membuka tab baru atau jalur versi lama.
- Pembatalan pemasangan, browser tidak mendukung, dan kegagalan memerlukan penanganan saat alur implementasi ditentukan. Jangan menahan pengguna pada loading tanpa jalan kembali.
- Rangkaian khusus iPhone kini tersedia dalam [dokumentasi onboarding iPhone](../onboarding-iphone/README.md). Jalur Android pada folder ini tetap dipertahankan.
- Akun mobile aktif hanya setelah email egiresources.com terverifikasi dan langkah akhir pemasangan/pembukaan aplikasi diselesaikan. Verifikasi email saja tidak memberikan akses data divisi.

Warna, ikon, dan tipografi mengikuti bahasa desain Ruang Kerja. Ukuran implementasi nantinya mengikuti [standar UI](../../../../docs/ui-consistency.md); ukuran raster ImageGen bukan hasil pengukuran CSS. Status pengujian dan batas browser dicatat pada dokumentasi implementasi.

Verifikasi email wajib diselesaikan sebelum halaman pilihan perangkat. Lihat [mockup langkah verifikasi](../registration-verification/README.md).

Revisi navigasi disetujui pemilik pada 28 November 2026: Sebelumnya di kiri dan Lanjutkan/Pasang aplikasi di kanan dalam satu baris horizontal, lebar serta tinggi setara. Gambar terkait telah diganti; versi bertumpuk tidak lagi menjadi referensi aktif. Kirim ulang email dan status tetap berada di luar pasangan navigasi.
