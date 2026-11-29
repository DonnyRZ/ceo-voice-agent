# Klarifikasi Voice Agent: kontinuitas divisi dan proyek

Audit 29 November 2026 (UTC), dari sesi staging `2f1662f6…` pada revision
`6e522d649a3e6907d2a903d13271007686d206d8`. Fokus perubahan ini adalah detail
permintaan yang diberikan dalam beberapa jawaban, tanpa mengubah UI, data
perusahaan, jalur audio, CI/CD, atau production.

## Bukti dan akar masalah

Sesi berlangsung 16:54:05–17:00:35 UTC, yaitu 23:54 WIB hingga 00:00 WIB pada
hari berikutnya. Urutan riwayat utuh: 12 delegasi, 52 pengamatan speech dan
52 sampel penerimaan audio browser, tanpa provider/control error atau kegagalan
playback. Transkrip pengguna memuat divisi dan nama proyek, tetapi
`commentary_sent` backend meminta detail yang sama berulang kali. Saat detail
digabung dalam satu ucapan, pencarian berhasil. Ekspor lengkap tetap privat di
folder audit operator pada VPS, mode direktori 0700/file 0600.

Ada beberapa penyebab yang saling memperkuat:

- `retainPending` hanya mempertahankan request yang sudah lengkap, sehingga
  klarifikasi yang mengenali sebagian informasi tidak menyimpannya sebagai tugas
  yang sedang dilengkapi. Riwayat yang diteruskan ke Luna juga dipotong lagi
  menjadi enam pesan walaupun session assembler sudah menyediakan riwayat berbatas.
- Binding dan pemeriksaan alternatif judul mengharuskan cakupan muncul lagi dalam
  ucapan terbaru. ID divisi yang benar dari konteks bisa ditolak saat pengguna
  hanya menyebut nama proyek atau jenis informasi.
- Nama dari giliran lama diperiksa terhadap kalimat terbaru. Bukti asal judul
  perlu dibawa agar rujukan lama tetap dapat diperiksa tanpa menyembunyikan judul
  resmi yang lebih panjang atau kandidat ambigu.
- Evaluasi provider menemukan kode klarifikasi yang bertentangan dengan field
  yang sudah terisi, permintaan periode tanpa acuan waktu pengguna, serta UUID
  divisi nol. Prompt saja tidak cukup untuk memastikan konsistensi kontrak ini.
- Echo nama lama dapat menyertakan tanda baca akhir dari ucapan asal. Penolakan
  echo ini memicu pertanyaan proyek lagi walaupun nama tersimpan sudah benar.
  Echo hanya dikenali jika variasinya terbukti dalam ucapan asal; judul tersimpan
  dan pemeriksaan seluruh kandidat database tetap dipakai tanpa diubah.

## Perubahan

Simpan tugas parsial dalam konteks sesi, terpisah dari entity database yang sudah
terkonfirmasi. Nama dan scope harus berasal dari ucapan pengguna atau state yang
sudah tervalidasi; saran asisten tidak menjadi fakta pengguna. Lengkapi field pada
jawaban berikutnya, pertahankan konteks melalui standby, dan hapus tugas parsial
ketika hasil sudah diperoleh. Detail yang dikumpulkan GPT Live sebelum delegasi
pertama dapat dibaca dari riwayat pengguna yang berbatas.

Keluaran Luna tetap terstruktur. Schema `divisionId` dibatasi pada ID katalog yang
tersedia dalam permintaan, atau null. Backend tetap memeriksa operasi, directory,
provenance nama, pilihan ambigu, otorisasi dan SQL baca. Tidak ada penggantian ID
salah secara diam-diam atau parser kata kunci untuk intent.

Pertanyaan klarifikasi harus konsisten dengan field yang sudah diketahui. Jika
semua field tersedia, jalankan validasi dan pencarian biasa. Persyaratan konfirmasi
kandidat tetap dipertahankan. Permintaan periode yang belum jelas memerlukan
`periodExcerpt` dari ucapan pengguna; status terkini tidak otomatis memerlukan
periode. Acuan temporal yang memang belum selesai tetap disimpan.

Tidak ada model router tambahan, pemanggilan ulang LLM untuk menulis ulang hasil,
atau jalur audio pengganti. Deadline retrieval, ACK dan giliran tetap mengikuti
implementasi yang sudah berjalan.

Pendekatan ini mengikuti tanggung jawab state pada
[client delegation](https://developers.openai.com/api/docs/guides/live-delegation#keep-the-conversation-context-in-your-application),
[prompting GPT Live](https://developers.openai.com/api/docs/guides/live-prompting),
serta penggunaan enum dan argumen yang sudah diketahui dalam
[function calling](https://developers.openai.com/api/docs/guides/function-calling#best-practices-for-defining-functions)
dan [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

## Evaluasi yang dapat diulang

`scripts/evaluations/ceo-clarification.eval.test.ts` adalah alat evaluasi lokal,
terpisah dari seluruh job CI/deploy. Ia menjalankan retrieval aplikasi dengan
katalog SQL terkontrol, mengumpulkan permintaan Responses, lalu memeriksa hasil
provider berdasarkan hash permintaan. Ia tidak memiliki kunci API dan tidak
mengirim jaringan sendiri. SDK yang berwenang mengevaluasi data permintaan;
kredensial tetap pada lingkungan operator. Jangan menjalankan kode branch PR,
build, Playwright, atau instalasi dependency pada runner VPS.

```bash
CLARIFICATION_COHORT=label-baru node node_modules/vitest/vitest.mjs run \
  --root . scripts/evaluations/ceo-clarification.eval.test.ts --maxWorkers=1
```

Pada Windows PowerShell, set `$env:CLARIFICATION_COHORT='label-baru'` sebelum
menjalankan perintah Node. Artefak berada di `test-results/voice-clarification/`
yang diabaikan Git. Permintaan yang belum dievaluasi ada di `requests.json` dan
`request-envelope.json`; respons SDK disimpan dalam `provider-envelope.json`
dengan `results[id] = { hash, response, durationMs }`. `response` adalah JSON
Responses SDK termasuk usage, tanpa header atau kredensial. Jalankan ulang hingga
seluruh jawaban tersedia. Status pending menghasilkan exit nonzero dan tidak
boleh dianggap sukses. Kegagalan memerlukan perbaikan dan cohort baru; simpan
bukti cohort lama dan ledger biaya, jangan meresetnya.

Setiap cohort berisi 50 percakapan independen: enam urutan pengisian operasi,
divisi dan nama proyek, dua divisi, lima percakapan dengan klarifikasi native
sebelum delegasi pertama, lima tanpa riwayat pendek ketika state sudah tersedia,
dan follow-up pembaruan terakhir. Hanya cohort dengan seluruh 50 kasus selesai,
tanpa pertanyaan ulang field yang sudah diketahui dan dengan fakta/entity/scope
serta operasi follow-up yang benar, boleh dinyatakan lulus.

Simulasi memakai Luna nyata dan database fixture. Ia tidak membuktikan ASR,
pemilihan delegasi GPT Live, kondisi jaringan, atau speaker HP. Bukti ini harus
dibedakan dari uji suara perangkat nyata; tidak ada klaim jaminan mutlak 100%.

Satu cohort juga menemukan respons provider `incomplete`, setelah 49 kasus
lainnya berhasil. Respons tersebut tetap ditolak dan dicatat, tanpa mengekstrak
JSON parsial, menambah retry tersembunyi, atau menghitungnya sebagai lulus.
Pengujian penuh dimulai ulang; kegagalan provider tetap mungkin terjadi dan
ditangani melalui pesan ketidaktersediaan pada giliran tersebut.

## Hasil evaluasi

Cohort final `candidate-v7` menyelesaikan 50/50 percakapan tanpa kegagalan atau
pending, melalui 190 respons Luna nyata. Seluruh detail digabung dan follow-up
pembaruan terakhir tetap memakai entity serta divisi yang benar. Waktu provider
p50 1.613 ms, p95 2.184 ms, maksimum 5.229 ms; ini bukan pengukuran waktu sampai
audio terdengar pada HP.

Total 921 permintaan provider mencakup baseline dan seluruh cohort yang gagal.
Ledger konservatif berdasarkan konfigurasi tarif pengujian mencatat
US$0,322326, tanpa reservasi tugas yang tersisa, di bawah batas pemilik US$1.
Token input cache dihitung dengan tarif input penuh; angka ini bukan tagihan
final provider. Reservasi diagnosis lain yang sudah ada tidak dihapus.

Artefak privat `final-summary.json` memuat hash permintaan, ID respons, usage,
latensi dan checksum laporan kasus. SHA-256 laporan final:
`e0aacf21da03b89bb82262720bb3727b2986e172a0200027d242d978a56f3215`.

Tes retrieval dan sesi suara lokal lulus, termasuk pengujian bukti judul,
kandidat ambigu, koreksi scope, konteks lintas standby, dan penolakan keluaran
provider yang tidak valid. Typecheck, build server, dan pemeriksaan TypeScript
alat evaluasi juga lulus. Tes skrip deployment membutuhkan Linux (`/bin/bash`
dan symlink); percobaan pada Windows terhalang lingkungan tersebut. Pemeriksaan
CI Linux, database dan proteksi branch tetap wajib sebelum merge.
