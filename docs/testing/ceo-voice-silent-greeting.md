# Audit sapaan Voice Agent staging

> Catatan historis PR #37. Jalur WAV/verbatim dan sapaan paksa di bawah sudah diganti oleh [percakapan native](ceo-voice-conversation-plan.md); pertahankan catatan ini sebagai bukti insiden, bukan panduan implementasi aktif.

## Bukti insiden 29 November 2026

Jam HP 20.54 WIB adalah 13.54 UTC. Bukti backend dan riwayat database disalin
ke direktori privat root pada VPS sebelum perubahan atau deployment.
Container yang melayani sesi adalah `ceo-stage-blue-app-1`, revisi `a29a069`.

- POST pembukaan sesi pertama berhasil HTTP 201 pada 13:53:33.917 UTC.
- Riwayat uji diaktifkan pada file staging dan container aktif; penulisan riwayat berhasil.
- Transkrip pengguna `Halo` diterima pada 13:54:11.034 UTC; provider menghasilkan
  transkrip assistant `Halo.` pada 13:54:12.148 UTC.
- Transkrip pengguna `Halo` lalu `, halo` diterima pada 13:54:21.828–22.377 UTC;
  transkrip assistant `Ya.` menyusul pada 13:54:22.549 UTC.
- Tidak ada `delegation_received`, `turn_input`, `commentary_sent`, `commentary_ack`,
  `playback`, `browser_playback`, `playback_stopped`, maupun `provider_error` pada sesi tersebut.
  Tidak ada permintaan endpoint WAV. Sesi diakhiri pada 13:54:22.605 UTC.
- Sesi kedua berhasil HTTP 201 pada 13:54:28.248 UTC dan diakhiri 13:54:35.169 UTC;
  tidak ada transkrip tersimpan pada sesi kedua. Ini tidak membuktikan kegagalan mikrofon.

Titik pertama yang gagal adalah handoff sapaan. Kebijakan delegasi lama menyebut
permintaan dan timesheet, sedangkan aplikasi hanya memutar WAV setelah backend
menentukan teks jawaban dan memverifikasi hasil provider. Provider menjawab sapaan
secara mandiri sehingga tidak pernah ada giliran backend untuk mengizinkan playback.
Transkrip assistant membuktikan respons teks provider, bukan keberhasilan audio di speaker.
Riwayat lama tidak menyimpan frame PCM di luar verifikasi sehingga keluaran PCM mandiri
tidak dapat dibuktikan secara retrospektif.

## Perbaikan

- Kebijakan GPT Live secara eksplisit mendelegasikan seluruh giliran, termasuk sapaan
  dan pemeriksaan suara. Backchannel mandiri dilarang; verifikasi audio tetap wajib.
- Interpreter terstruktur mengenali sapaan sebagai klarifikasi `greeting`. Backend
  mengonfirmasi ucapan diterima dan menanyakan informasi timesheet yang diperlukan,
  tanpa parser kata kunci, kueri fakta, atau perubahan pada konteks pilihan sebelumnya.
- Jika provider membalas secara mandiri lalu kembali standby tanpa handoff, sesi ditutup
  melalui kondisi gagal yang sudah tersedia dan dicatat sebagai `missing_delegation`.
  Sesi idle dan interupsi pengguna tanpa balasan mandiri tetap dapat standby. Delegasi yang sedang menunggu transkrip
  tetap mengikuti aturan pembatalan yang sudah ada.

Tidak mengaktifkan remote track mentah, melewati pemeriksaan isi, mengubah preferensi
audio pengguna, atau menambah pipeline/workflow.

## Validasi

Tes backend mencakup sapaan terdelegasi sampai commentary/ACK, PCM terverifikasi, WAV,
dan telemetry browser; larangan output mandiri; deteksi handoff yang hilang; sesi idle;
konteks pilihan; serta pertanyaan timesheet yang diawali sapaan. Tes deterministik
tidak membuktikan model mengikuti prompt baru atau speaker mobile mengeluarkan suara.

Verifikasi staging setelah rilis harus mencatat sesi baru dari browser mobile:
`Halo, halo` dan satu pertanyaan timesheet. Cocokkan transkrip, delegasi, hasil/ACK,
verdict audio, GET WAV, dan `browser_playback`; konfirmasikan suara benar-benar terdengar.
Jika gagal, periksa `playback_stopped`, preferensi suara, dan penolakan autoplay.
Jangan menyatakan selesai hanya dari status Mendengarkan atau health check.

Rujukan kontrak provider: [Prompting GPT Live](https://developers.openai.com/api/docs/guides/live-prompting)
dan [client delegation](https://developers.openai.com/api/docs/guides/live-delegation).
