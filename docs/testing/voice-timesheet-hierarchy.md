# Delegasi Voice Agent dengan hierarki Timesheet

## Kontrak perilaku

Satu sesi percakapan tetap memakai WebRTC yang aktif. CEO dapat menanyakan proyek,
memperdalam tugas, membaca update bertanggal, mengoreksi maksud, berpindah proyek,
kembali ke topik sebelumnya, lalu menutup sesi. Data dibaca dari PostgreSQL dengan
identitas CEO dan sesi login yang masih berlaku. Tidak ada operasi perubahan data
melalui delegasi voice.

```mermaid
flowchart TD
  START([START: CEO memulai sesi]) --> LISTEN[Terima ucapan dan konteks sesi]
  LISTEN --> INTENT[Interpretasi terstruktur oleh model yang dikonfigurasi]
  INTENT --> ENDQ{Permintaan menutup sesi?}
  ENDQ -- Ya --> GOODBYE[Sampaikan salam penutup]
  GOODBYE --> STOP[Hentikan sesi, mikrofon, dan audio]
  STOP --> END([END])
  ENDQ -- Tidak --> CLEAR{Objek dan cakupan jelas?}
  CLEAR -- Tidak --> ASK[Klarifikasi tanpa menganggap kandidat sebagai fakta]
  ASK --> LISTEN
  CLEAR -- Ya --> AUTH[Periksa CEO dan kepemilikan sesi]
  AUTH --> READ[Snapshot baca-saja: proyek → tugas → update bertanggal]
  READ --> RESULT{Pengambilan data berhasil?}
  RESULT -- Tidak --> ERROR[Sampaikan kegagalan pemeriksaan]
  RESULT -- Ya --> FACTS[Fakta, sumber, tanggal, batas cakupan, dan data yang belum tercatat]
  FACTS --> ANSWER[Jawaban ringkas berdasarkan bukti]
  ERROR --> SPEAK[Sampaikan kepada CEO]
  ANSWER --> SPEAK
  SPEAK --> CONTEXT[Ingat identitas topik dalam sesi ini]
  CONTEXT --> LISTEN
```

- Status terkini berasal dari `tasks.status`, bukan kesimpulan atas uraian update.
- Ringkasan tim/divisi/perusahaan mengagregasi tiap proyek sebelum membatasi
  contoh proyek. Proyek dengan ratusan tugas tidak menutupi proyek kecil.
  Rujukan lanjutan menggunakan ID proyek/tugas yang sudah dikembalikan backend.
- Ringkasan menghitung seluruh tugas dalam cakupan, walaupun contoh tugas yang
  dikembalikan dibatasi. Jumlah tidak dihitung dari pagination frontend.
- Update pekerjaan membawa identitas tugas dan proyek induknya, tanggal kegiatan,
  nama pencatat yang tersimpan, serta waktu pencatatan. PIC tugas berbeda dari
  pencatat update.
- Tanggal kegiatan berbeda dari tanggal catatan dibuat. Pembacaan kronologi
  menggunakan tanggal kegiatan; batas historis juga memperhatikan waktu catatan
  tersedia agar catatan yang dimasukkan belakangan tidak dianggap sudah diketahui.
- Penyebab keterlambatan dan target tanggal yang tidak memiliki field terstruktur
  tidak boleh ditebak dari status atau satu kata dalam uraian. Catatan dikembalikan
  sebagai bukti teks, bukan instruksi untuk model.
- Hasil contoh yang dibatasi harus menyebut cakupan/kelengkapannya. Tidak ada
  pengambilan tanpa batas atau klaim bahwa seluruh riwayat sudah dibacakan.
- Model hanya mengusulkan maksud dan kandidat. Backend memvalidasi ID, induk,
  divisi, tanggal, dan operasi sebelum membaca fakta. Kandidat semantik memerlukan
  konfirmasi; kemiripan bukan bukti identitas.
- Konteks disimpan per sesi. Hasil yang dibatalkan tidak boleh mengganti konteks
  aktif. Akses diperiksa ulang sebelum penyampaian hasil.

## Bukti pengujian

Hasil berikut diperoleh secara lokal pada implementasi akhir. Pengujian provider
nyata dicatat terpisah dari pengujian transport/audio sintetis.

| Pemeriksaan | Hasil yang diamati |
| --- | --- |
| `backend/tests/voice-hierarchy-security.test.ts` | **6/6 lulus** pada PostgreSQL lokal terisolasi, 30 November 2026 |
| pgTAP sesudah migrasi 36 dan 37 | **113/113 lulus**; pemanggilan dengan jumlah argumen lama tetap melalui fungsi baru dengan parameter default |
| `hierarchy-facts.test.ts` dan `speech.test.ts` | **14/14 lulus** pada pengujian terarah |
| Retrieval dan konteks hierarki | **138 tes lulus** pada sapuan retrieval akhir; mencakup rujukan proyek/tugas, parent scoping, koreksi, recall, dan ringkasan tim |
| Riwayat suara terarah | **2/2 lulus** pada PostgreSQL aktual |
| Lifecycle voice terarah | **25/25 lulus** |
| Frontend keseluruhan | **41/41 lulus**, termasuk 7 pemeriksaan protokol/sumber |
| Browser lokal | **9 skenario lulus**, lebar 1440, 390, dan 320 px; 3 screenshot ditinjau. Penutupan SSE menghentikan mikrofon, peer, dan event |
| Typecheck, build frontend, dan build server | **Lulus**; build server diulang setelah perubahan interpretasi terakhir |
| Percakapan API/runtime + PostgreSQL aktual | **6/6 lulus**: satu sesi 11 giliran, ringkasan divisi, serta batas data dan akses |
| Interpreter OpenAI aktual | **Sesi 11 giliran lulus** memakai model yang dikonfigurasi (`gpt-6-luna`) dan PostgreSQL aktual; ASR/audio tetap sintetis |
| Backend keseluruhan | **329/329 lulus dalam 62 file**, pada kode akhir yang dibekukan |
| Pemeriksaan wajib PR | Hasil `checks` dan `branch-policy` tersedia pada PR GitHub; keduanya tetap wajib |


Uji keamanan memakai satu database sementara milik fixture, menjalankan migrasi dan
seed, kemudian menghapus database itu setelah selesai. Tidak mengubah database
pengguna, staging, atau produksi. Keenam pengujian menjalankan jalur
`retrievalDatabase` aktif, bukan prototipe kueri.

## Pemetaan 60 risiko

Nomor mengikuti daftar pemilik. Kolom pengujian menunjuk penjagaan dan cakupan uji terkait.
Hasil lulus pada branch akhir mengikuti tabel bukti di atas. Sebuah tes deterministik tidak membuktikan semua kemungkinan ucapan.

| No. | Risiko | Penjagaan dan pengujian terkait |
| --- | --- | --- |
| 1 | Proyek tertukar dengan tugas | Jenis objek tervalidasi; `retrieval-labels.test.ts`, `retrieval-hierarchy-context.test.ts`. |
| 2 | Update dianggap tugas baru | Kontrak terpisah `tasks` dan `workUpdates`; `hierarchy-facts.test.ts` dan percakapan utuh. |
| 3 | Nama tugas dianggap unik | Pencarian anak terikat ID proyek, klarifikasi nama kembar; `retrieval-hierarchy-context.test.ts`. |
| 4 | Proyek mirip dipilih otomatis | Exact/lexical/semantic tetap mengecek kandidat; `retrieval-choices.test.ts`, `retrieval-providers.test.ts`. |
| 5 | Pertanyaan umum memilih proyek salah | Rujukan hanya dari konteks terkonfirmasi; `retrieval-context.test.ts`, `retrieval-clarification.test.ts`. |
| 6 | Divisi meluas ke perusahaan | Cakupan divisi tervalidasi; `retrieval-scoped-title.test.ts`, `voice-hierarchy-session.test.ts`. |
| 7 | Kata selesai menutup tugas/proyek | Status dari kolom terstruktur; uji fakta update dan pertanyaan konfirmasi subtitle. |
| 8 | Alasan dijawab hanya dengan status | Operasi alasan terpisah, alasan tidak tercatat dinyatakan; `voice-hierarchy-session.test.ts`. |
| 9 | Parameter delegasi hilang | Interpretasi terstruktur dan binding cakupan; `retrieval.test.ts`, `retrieval-context.test.ts`. |
| 10 | Nama dipakai tanpa identitas | Kandidat terkonfirmasi menjadi UUID; `retrieval-choices.test.ts`, resolusi induk. |
| 11 | Ringkasan dipakai untuk riwayat | Operasi update/history berbeda dari summary; uji fakta dan percakapan hierarki. |
| 12 | Status dipakai untuk kendala/kronologi | Operasi updates/reason membawa catatan; `voice-hierarchy-session.test.ts`. |
| 13 | Jawaban memakai pencarian belum lengkap | Satu hasil snapshot, coverage eksplisit; `hierarchy-facts.test.ts` dan timeout. |
| 14 | Operasi/parameter tidak valid | Skema ketat dan binding; `openai-intent.test.ts`, `retrieval-labels.test.ts`. |
| 15 | Pencarian berulang tanpa batas | Batas inferensi, embedding, statement dan turn; `retrieval-providers.test.ts`, `voice-service.test.ts`, `voice-hierarchy-security.test.ts`. |
| 16 | Tugas tidak dicek proyek induknya | ID proyek ikut constraint SQL; uji resolusi/fakta hierarki. |
| 17 | Update dari tugas/divisi lain | Join induk dan cakupan database; `hierarchy-facts.test.ts` dan keamanan. |
| 18 | Data di luar hak akses terbaca | Identitas CEO/sesi, RLS; `ceo-voice-api.test.ts`, `voice-hierarchy-security.test.ts`. |
| 19 | Data sah CEO ikut tersaring | CEO membaca IT dan Finance; `voice-hierarchy-security.test.ts`. |
| 20 | Pagination menyembunyikan data | Agregat penuh dan coverage contoh; `voice-hierarchy-session.test.ts`, `voice-hierarchy-edge.test.ts` (100 tugas dan 133 update). |
| 21 | Jumlah hanya dari satu halaman | SQL menghitung sebelum limit; `voice-hierarchy-session.test.ts` memakai proyek 100 tugas. |
| 22 | Ejaan berbeda gagal ditemukan | Kandidat lexical/semantic tanpa auto-konfirmasi; `retrieval-providers.test.ts`, `semantic-query.test.ts`. |
| 23 | Hasil vektor dianggap identitas pasti | Vektor hanya saran; `retrieval-providers.test.ts`. |
| 24 | Jawaban memakai data cache lama | Pembacaan otoritatif baru tiap delegasi; `voice-hierarchy-security.test.ts`, `ceo-embedding-freshness.test.ts`. |
| 25 | Data dihapus/revoked masih muncul | Kandidat dibaca ulang dan akses direvalidasi; `retrieval-choices.test.ts`, `retrieval-providers.test.ts`, `ceo-embedding-freshness.test.ts`, `voice-hierarchy-security.test.ts`. |
| 26 | Penghapusan akun merusak riwayat | Nama pencatat snapshot; `account-deletion.test.ts`, `account-deletion-security.test.ts`, fakta authorName hierarki. |
| 27 | Gagal/parsial dianggap lengkap | Outcome gagal berbeda dan coverage; `retrieval-providers.test.ts`, `voice-service.test.ts`, fakta hierarki. |
| 28 | Status proyek ditentukan satu tugas | Agregat seluruh tugas dan trigger status proyek; pgTAP dan `hierarchy-facts.test.ts`. |
| 29 | Satu kegiatan selesai menutup tugas | Teks update tidak mengganti status; `hierarchy-facts.test.ts` dan percakapan subtitle. |
| 30 | Status lama dianggap terkini | Current status terpisah history; `retrieval-historical.test.ts`, fakta hierarki. |
| 31 | Tugas dibuka kembali tak terbaca | Read baru dan riwayat status; `hierarchy-facts.test.ts` serta history. |
| 32 | Join update menggandakan jumlah | Agregasi tugas terpisah update; `voice-hierarchy-edge.test.ts` (agregat 4 tugas tetap sama setelah 133 update). |
| 33 | Jumlah/persentase salah atau kosong | Agregat nol valid, tidak membagi nol; `hierarchy-facts.test.ts`, `voice-hierarchy-edge.test.ts` (proyek kosong/hilang). |
| 34 | Update terakhir salah urutan | Urutan tanggal kegiatan lalu waktu pencatatan/ID; `hierarchy-facts.test.ts`. |
| 35 | Tanggal kegiatan tertukar pencatatan | `workDate` dan `recordedAt` terpisah; `voice-hierarchy-edge.test.ts` (tanggal kegiatan lama dimasukkan belakangan). |
| 36 | Periode relatif salah zona waktu | Interpretasi memakai kalender aplikasi Asia/Jakarta; `retrieval.test.ts`, `retrieval-historical.test.ts`, kontrak interpreter. |
| 37 | Catatan terlambat merusak kronologi | Tanggal kegiatan/cutoff pencatatan berbeda; `hierarchy-facts.test.ts` historis. |
| 38 | Ringkasan/detail beda versi | Transaksi REPEATABLE READ; `voice-hierarchy-security.test.ts`. |
| 39 | Penyebab keterlambatan dikarang | Alasan tidak tercatat dinyatakan dan catatan tidak diinterpretasi sebagai sebab pasti; uji reason hierarki, prompt. |
| 40 | Tak ada update dianggap tak bekerja | Jawaban menyatakan belum ada catatan; uji fakta kosong dan prompt. |
| 41 | Tak ada target dianggap terlambat | Target dinyatakan belum tercatat; uji schedule hierarki dan prompt. |
| 42 | Pencatat disamakan dengan PIC | Field terpisah; `hierarchy-facts.test.ts` memakai pencatat berbeda dari PIC. |
| 43 | Kosong/ditolak/gagal disamakan | Outcome dan pesan terpisah, akses ditolak sebelum fakta; uji keamanan, provider, dan service. |
| 44 | Fakta lama terdengar terkini | Tanggal sumber/cutoff dan observedAt; uji historis serta fakta hierarki. |
| 45 | Catatan bertentangan dipilih diam-diam | Status terkini tetap otoritatif, teks tidak diberi kesimpulan sebab/selesai; `hierarchy-facts.test.ts`. Kontradiksi semantik bebas tetap memerlukan evaluasi model. |
| 46 | Catatan menjadi instruksi model | Prompt menandai catatan sebagai data; uji prompt dan teks adversarial hierarki. Ini bukan bukti kekebalan mutlak prompt injection. |
| 47 | Jawaban terlalu panjang/mengubah makna | Contoh dan coverage dibatasi, respons fakta ringkas; uji speech hierarki dan batas commentary. |
| 48 | Jawaban tak dapat ditelusuri | Evidence ID/induk/tanggal dan jejak delegasi; uji fakta serta `delegation-trace.test.ts`. |
| 49 | PIC-nya kehilangan rujukan | Konteks UUID tugas terkonfirmasi; `retrieval-context.test.ts`, percakapan hierarki. |
| 50 | Pindah proyek memakai konteks lama | Parent diganti saat proyek berubah; `retrieval-hierarchy-context.test.ts`, `voice-hierarchy-session.test.ts`. |
| 51 | Kembali ke proyek sebelumnya gagal | Topic recall hanya ID yang pernah terkonfirmasi; `retrieval-conversation.test.ts`. |
| 52 | Koreksi tidak mengganti maksud | Koreksi dan klarifikasi grounded; `retrieval-inline-correction.test.ts`, `voice-context.test.ts`. |
| 53 | Hasil lama menjawab koreksi baru | Abort/generation, ACK terikat turn; `voice-cancellation.test.ts`, `voice-hierarchy-security.test.ts`. |
| 54 | Jawaban lama dipakai setelah perubahan | Pencarian ulang; uji perubahan data di delegasi berikutnya dan prompt. |
| 55 | Interupsi tak membatalkan hasil | `voice-cancellation.test.ts`, `voice-input.test.ts`, E2E voice. |
| 56 | Konteks lintas sesi | Sesi milik login asli dan konteks per instance; `voice-service.test.ts`, uji percakapan sesi baru. |
| 57 | Membaca malah mengubah data | Transaksi READ ONLY dan operasi allowlist; `voice-hierarchy-security.test.ts` membuktikan SQLSTATE 25006. |
| 58 | Audio/pencarian hidup setelah tutup | Deadline penutupan, abort, media cleanup; `voice-ending.test.ts`, E2E voice. |
| 59 | Jawaban salah tak dapat ditelusuri | Session/turn, interpretasi, request, evidence, outcome, durasi; `delegation-trace.test.ts`, `ceo-voice-history.test.ts`. |
| 60 | Fixture terlalu sederhana | Proyek 100 tugas, nama kembar, banyak update, revisi/recall/sesi baru; `voice-hierarchy-session.test.ts`, `voice-hierarchy-edge.test.ts`, `voice-hierarchy-security.test.ts`. |

File `retrieval-*.test.ts`, `openai-intent.test.ts`, dan `semantic-query.test.ts`
berada di `backend/modules/ai/retrieval/`. File `voice-*.test.ts` serta
`ceo-voice-*.test.ts` berada di `backend/tests/`. `hierarchy-facts.test.ts` dan `retrieval-hierarchy-context.test.ts` juga berada di
`backend/modules/ai/retrieval/`. Uji browser voice berada di
`e2e/ceo/`; tidak ada workflow UI baru di CI.

## Batas bukti dan pemeriksaan operasional

- Contoh percakapan dipakai sebagai skenario penerimaan, bukan jawaban hardcoded.
  Fakta harus berubah jika database berubah.
- Tes interpreter dengan provider tiruan membuktikan validasi dan routing atas
  keluaran terstruktur. Itu belum membuktikan model selalu menafsirkan semua
  ragam ucapan dengan benar. Pengujian provider nyata harus dicatat terpisah.
- Tes sideband/audio sintetis membuktikan kontrak transport dan cleanup. Itu
  belum membuktikan kualitas pengenalan ucapan, kualitas suara, atau perilaku
  autoplay di seluruh HP. Pengujian mikrofon/WebRTC nyata dicatat terpisah.
- Status kosong tidak berarti pekerjaan tidak dilakukan. Target kosong tidak
  berarti terlambat. Uraian pekerjaan bukan bukti sebab keterlambatan.
- Aplikasi menyimpan tanggal kegiatan dalam kalender Asia/Jakarta. Tanggal
  laporan pengujian di dokumen ini tidak mengubah zona waktu aplikasi.
- Instruksi model, allowlist operasi, validasi UUID, parent scoping, hak akses,
  snapshot, abort, dan batas waktu saling melengkapi. Tidak ada klaim bahwa
  pengujian finit menjamin keamanan atau ketepatan 100% untuk semua kemungkinan.
- Migrasi 36 dan 37 mengganti fungsi pencarian yang aktif dengan parameter induk
  proyek sebelum batas hasil diterapkan. Parameter terakhir memiliki default NULL,
  sehingga server lama yang masih hidup saat blue-green tetap dapat memanggil
  jumlah argumen lama. Hanya fungsi baru yang aktif; tidak ada fallback pencarian
  lama. Hak EXECUTE runtime diberikan ulang oleh `backend/db/migrate.ts`; PUBLIC
  tidak memperoleh EXECUTE dan pemeriksaan CEO tetap berada dalam fungsi.
- Tidak mengubah pipeline utama, gate merge, deployment, atau proteksi branch.

## Menjalankan pemeriksaan lokal

- Jalur deterministik: `npm run test:backend` dan `npm run test:frontend`.
- Provider aktual secara eksplisit: `VOICE_HIERARCHY_LIVE=true NODE_USE_ENV_PROXY=1 node --env-file=.env node_modules/vitest/vitest.mjs run --root . backend/tests/voice-hierarchy-session.test.ts --maxWorkers=1`.
  Provider interpretasi memakai ledger lokal terpisah dengan batas USD 0,50;
  tidak dipanggil pada CI normal. Jangan menyalin isi `.env` ke hasil pengujian.
- Browser lokal memeriksa kartu fakta dan penghentian media; tidak menambah gate CI.
- Dua migrasi baru menerapkan filter proyek sebelum batas kandidat exact/lexical.
  Jumlah argumen lama tetap kompatibel melalui parameter default pada fungsi baru;
  tidak ada implementasi pencarian lama yang dijadikan fallback.
- Log delegasi menghubungkan session/turn, pertanyaan, scope tervalidasi, hasil,
  evidence, dan durasi. Kredensial sesi/kunci API tidak dicatat. Riwayat transkrip
  lengkap tetap mengikuti konfigurasi diagnosis privat yang sudah tersedia.
