# Percakapan CEO: kontrak dan risiko implementasi

Tujuan: satu sesi GPT Live yang dapat menyapa, berpindah topik, melakukan lookup
internal, menjawab follow-up, menolak permintaan di luar cakupan secara natural,
dan berakhir secara jelas. Tidak ada parser kata kunci untuk memilih intent.
UI baru, pipeline CI/CD, dan production berada di luar perubahan ini.

## Keputusan sistem

Gunakan audio WebRTC native GPT Live. Client delegation resmi tetap menghubungkan
backend dengan interpreter Luna yang sudah mengembalikan permintaan terstruktur
dan SQL baca terotorisasi. Hapus jalur pembacaan verbatim, verifikasi kecocokan
gelombang/transkrip, dan unduhan WAV per jawaban; jangan simpan sebagai fallback.
Perubahan ke Responses delegation beserta tool dan metering token native memerlukan
evaluasi tersendiri. Migrasi bersamaan akan memperluas risiko tanpa diperlukan
untuk memperoleh percakapan native dan memperbaiki konteks.

GPT Live menentukan kebutuhan delegasi dari makna dan konteks. Percakapan sosial
dan penolakan di luar cakupan berlangsung tanpa kueri database. Delegasi hanya
membaca data internal; tidak menyediakan web search atau SQL bebas. Backend
mempertahankan validasi identitas, cakupan, tanggal, parameter, budget, dan RLS.

## Matriks kegagalan yang harus dicegah

| Risiko | Penanganan dan bukti yang diperlukan |
|---|---|
| Sapaan sunyi karena tidak ada delegasi | Audio native dapat diputar tanpa giliran database; uji sapaan tanpa panggilan Luna. |
| Audio terus mute setelah interupsi | Provider mengelola full duplex; jangan menyegel playback berdasarkan VAD lokal. |
| Autoplay ditolak | Tangkap penolakan play, catat sebab, gunakan tombol Putar audio yang sudah tersedia. |
| Preferensi audio dimatikan | Hormati preferensi dan catat disabled, jangan melaporkan playback berhasil. |
| Native stream terlambat/berganti track | Pasang srcObject, playsInline dan lifecycle track yang benar; bersihkan saat akhir sesi. |
| Delegasi tidak mendapat transkrip | Batas waktu perakitan dan hasil gagal yang eksplisit; log offset, batas giliran dan sebab. |
| Query/model menggantung | Pertahankan deadline retrieval yang ada, batasi seluruh giliran, abaikan hasil terlambat. |
| ACK commentary hilang/ditolak | Catat event/turn yang terkait, hentikan penantian berbatas dan tampilkan kondisi gagal yang tersedia. |
| Commentary diterima tetapi tidak ada respons | Watchdog giliran berbatas; jangan membiarkan loading satu menit. |
| Koreksi memutar hasil lama | Abort pekerjaan yang dibatalkan dan abaikan hasil/ACK dari generasi lama. |
| Delegasi ganda karena replay | Deduplicasi event dan ID delegasi, maksimal satu eksekusi untuk satu giliran. |
| Standby dianggap sesi baru | Pertahankan session ID dan riwayat; idle tidak menghapus konteks percakapan. |
| Follow-up A setelah B kehilangan rujukan | Sertakan riwayat user/assistant dan rujukan pekerjaan yang sudah terbukti, dengan validasi model terstruktur. |
| Salah proyek/divisi/tanggal atau data tidak tersedia | Validasi parameter dan baca database; minta klarifikasi tanpa menebak. |
| Permintaan di luar cakupan memakai tool | Instruksi semantik dan kontrak backend read-only; uji parafrasa dan instruksi tersisip. |
| Log terputus/tidak dapat dikorelasikan | Session ID, turn, urutan, waktu UTC, provider error terpilah, statistik audio dan telemetry browser. |
| Log mengandung rahasia atau membebani audio | Jangan simpan key, SDP, cookie, header, atau PCM mentah; batasi payload/antrean dan agregasi metrik. |
| Gangguan singkat jaringan menjadi sesi baru berbayar | Tidak membuka sesi otomatis; bedakan putus kontrol/media dan batasi pemulihan koneksi. |
| Riwayat lama atau implementasi lama menjadi fallback | Pertahankan catatan tes historis, hapus jalur eksekusi lama serta referensi yang khusus melayaninya. |

## Validasi

Uji normal dan fault injection melalui unit/backend/database serta browser lokal
desktop/mobile: sapaan, lookup, follow-up, perpindahan topik, interupsi, preferensi,
autoplay, gagal model/database/provider, timeout, pencabutan akses, dan akhir sesi.
Catat latency per tahap; tidak ada klaim bahwa health HTTP membuktikan voice.
Rilis hanya melalui PR develop dengan checks/proteksi yang berlaku. Pengujian
provider berbayar tetap manual, berbatas budget, dan di luar pipeline deployment.
Pemilik menguji performa staging; riwayat uji harus siap dibaca per sesi.

Referensi resmi: [GPT Live prompting](https://developers.openai.com/api/docs/guides/live-prompting),
[client delegation](https://developers.openai.com/api/docs/guides/live-delegation),
[WebRTC](https://developers.openai.com/api/docs/guides/voice-webrtc?api=live).

## Kontrak runtime dan batas waktu

POST pembukaan sesi menyertakan `playback: "webrtc"`. Klien WAV lama ditolak
sebelum membuka sesi provider berbayar (409); tidak ada fallback WAV. Sesi yang
sudah hidup pada slot lama tetap dilayani slot itu sampai selesai melalui routing
blue-green yang sudah ada. Buka aplikasi versi rilis baru sebelum uji pemilik.

Retrieval tetap memakai deadline konfigurasi staging (6 detik), ACK commentary
maksimal 2 detik, dan seluruh giliran delegasi maksimal 15 detik. Jika commentary
atau audio provider tidak kembali, sesi berakhir dengan kondisi gagal yang jelas,
bukan loading tanpa batas. Timer tidak mengulang kueri atau membuka sesi baru.
Standby provider mempunyai batas bawah efektif 15 detik agar pekerjaan retrieval
normal tidak diputus oleh konfigurasi idle yang lebih pendek. Batas maksimum sesi
dan ledger anggaran tetap memakai konfigurasi yang ada.

Gangguan SSE dapat pulih selama 3,5 detik di browser/4 detik di backend. Gangguan
WebRTC sementara mendapat 4 detik sebelum sesi ditutup. Autoplay ditolak atau
promise play yang masih tertahan 4 detik setelah speech menampilkan tombol Putar
audio yang sudah ada. Tidak ada timer audio pada stream standby yang memang diam.
Interupsi audio dimiliki provider; aplikasi membatalkan pekerjaan/hasil lama tanpa
mematikan track native secara permanen. Preferensi suara hanya mematikan output.

Audio native dapat memparafrasakan hasil terverifikasi database. Validasi backend
menjaga operasi/parameter/otorisasi SQL; instruksi model menjaga cara menyampaikan
fakta dan cakupan. Ini tidak menjamin model selalu patuh. Evaluasi suara nyata
harus memeriksa penambahan fakta, salah rujukan, dan penolakan di luar cakupan.

## Membaca bukti sesi staging

Gunakan image/checkout rilis yang sama dengan container aktif. Pastikan
`AI_VOICE_TEST_HISTORY_ENABLED=true` pada proses container aktif; file env saja
bukan bukti proses telah memakai nilainya. Riwayat uji berisi transkrip dan fakta
perusahaan sehingga aksesnya hanya untuk operator database, bukan endpoint publik.
Jangan menyalin laporan lengkap ke PR atau chat.

CLI yang tersedia dengan koneksi admin staging melalui environment privat:

```bash
npm run voice:history -- --limit 10
npm run voice:history -- UUID_SESI
```

Di image runtime, gunakan modul terkompilasi
`build/backend/modules/ai/voice/history/report.js` dengan `listVoiceTests` atau
`readVoiceTest` melalui koneksi admin staging yang dimuat secara privat. Jangan
memasang npm/dependency pengujian di VPS. Simpan ekspor hanya bila diperlukan,
mode 0600 di folder operator 0700; jangan masukkan kredensial ke argumen/log.

Urutkan penelusuran berikut pada session ID dan waktu UTC yang sama (WIB = UTC+7):

1. Cocokkan `session_attempt` (model/playback), `session_opened` (provider ID),
   revision image, slot dan container aktif. Ambil bukti sebelum restart/deploy.
2. `transcript` user/assistant, `delegation_received`, `turn_input`: apakah ucapan
   diterima dan delegasi menggunakan pertanyaan yang lengkap? Sapaan tanpa
   delegasi sah; tidak harus ada kueri database.
3. Metrik retrieval per tahap, `commentary_sent`, `commentary_ack`: apakah hasil
   terotorisasi selesai dan diterima? Periksa `turn_cancelled`, `provider_error`
   dan `control_error` beserta sebabnya.
4. `speech`, `audio_observed`: apakah provider menghasilkan frame bersuara?
   Catat rentang provider, peak, frames/gaps dan alasan akhir. Ini metadata,
   bukan PCM/WAV yang disimpan atau izin memutar audio.
5. `browser_audio`: bedakan `media_ready`, `playback_disabled`,
   `playback_blocked`, `playback_failed`, dan `playback_started` dengan
   `receivedAudio=true` (statistik RTP + player aktif). Event terakhir ini bukan
   bukti volume speaker fisik; dukungan stats browser yang tidak lengkap juga
   bukan bukti mikrofon gagal.
6. Periksa `hasSequenceGaps`, peringatan antrean/penulisan riwayat serta flag
   history sebelum menyimpulkan event tidak terjadi. Kegagalan logging tidak
   boleh menghentikan percakapan. Telemetry dibatasi 240 event per sesi,
   metadata speech terakhir 32, riwayat percakapan dan topik juga berbatas.

Uji pemilik: satu sesi berisi halo → status proyek A → proyek B → kembali ke A →
koreksi/divisi/periode → permintaan luar cakupan → terima kasih → permintaan
menutup sesi. Periksa speaker HP, kelengkapan jawaban, ketepatan fakta dan waktu
akhir pertanyaan sampai fakta pertama terdengar. Sertakan jam WIB dan session ID
untuk investigasi, tanpa password/key. Tidak ada perubahan CI/CD atau production.

## Hasil pengujian implementasi (29 November 2026)

- Unit backend/retrieval/lifecycle: 146 kasus dalam 21 file; mencakup sapaan tanpa
  delegasi, riwayat dua pihak, recall topik terotorisasi, duplikasi, koreksi,
  kegagalan retrieval, ACK hilang, watchdog, pencabutan akses dan penutupan suara.
- Frontend: 37 kasus dalam 8 file, termasuk penolakan play dan promise lama yang
  tidak boleh mematikan track pengganti.
- Browser lokal: 26 kasus desktop/mobile lulus. API dan kontrol provider memakai
  fixture. Kasus media memakai dua RTCPeerConnection Chromium sungguhan, RTP audio,
  captureStream dan deteksi urutan frekuensi, termasuk keluaran sembilan detik.
  Ini tidak memakai OpenAI berbayar, akun CEO nyata, mikrofon atau speaker HP.
- Alat pilot: 27 tes lulus. Typecheck, build frontend dan build server lulus.
- Integrasi PostgreSQL/RLS dan smoke image diverifikasi oleh required checks PR;
  Docker lokal tidak tersedia pada pemeriksaan ini. Hasil CI dan versi staging
  harus diperiksa sebelum menyatakan rilis berhasil.

Tidak ada klaim jaminan 100% atau pencapaian target latency provider dari fixture.
Pengujian pemilik pada perangkat nyata diperlukan untuk menilai percakapan natural,
ketepatan delegasi semantik, kualitas suara, serta distribusi waktu respons aktual.
