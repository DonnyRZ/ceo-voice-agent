const reloadMarker = 'rk-preload-reloaded-entry';

/** A tab can outlive both asset versions retained by the deployment gateway. */
async function reloadNewRelease(entryUrl: string) {
  try {
    const response = await fetch(new URL('/', window.location.origin), {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { Accept: 'text/html' },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return;
    const document = new DOMParser().parseFromString(await response.text(), 'text/html');
    const src = document.querySelector('script[type="module"][src]')?.getAttribute('src');
    if (!src) return;
    const next = new URL(src, response.url);
    const marker = `${reloadMarker}:${next.href}`;
    if (next.origin !== window.location.origin || !next.pathname.startsWith('/assets/') ||
        next.href === entryUrl || sessionStorage.getItem(marker)) return;

    // If storage is unavailable, preserve the original error rather than risk a reload loop.
    // Only a public bundle URL is stored; no form values, credentials, or session data.
    sessionStorage.setItem(marker, '1');
    window.location.reload();
  } catch {
    // Offline, unchanged/broken releases and failed checks retain the original import error.
  }
}

export function installPreloadRecovery(entryUrl: string) {
  let checking = false;
  window.addEventListener('vite:preloadError', () => {
    if (checking) return;
    checking = true;
    // Do not preventDefault: a persistent asset failure must remain a real route error.
    void reloadNewRelease(entryUrl).finally(() => { checking = false; });
  });
}
