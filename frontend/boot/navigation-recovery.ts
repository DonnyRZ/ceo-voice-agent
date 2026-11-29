import { readFileSync } from 'node:fs';

/** Anonymous document only: the invitation destination stays in the browser URL. */
export function navigationRecoveryDocument() {
  const screen = readFileSync(new URL('./recovery.html', import.meta.url), 'utf8')
    .replace('data-state="checking"', 'data-state="failed"')
    .replace('data-rk-art=', 'src=');
  const styles = readFileSync(new URL('./recovery.css', import.meta.url), 'utf8');
  return `<!doctype html><html lang="id"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#00675c"><title>Ruang Kerja — Sambungkan kembali</title>
<style>html { container: app-viewport / inline-size; } body { margin: 0; }${styles}</style>
</head><body>${screen}<script>
document.querySelector('[data-rk-retry]').addEventListener('click', function () {
  document.querySelector('[data-rk-recovery]').dataset.state = 'checking';
  location.reload();
});
</script></body></html>`;
}
