// Inlined before the entry bundle: this must not depend on React, CSS, or imports.
(() => {
  const key = 'rk-asset-recovery';
  const failed = new Set();
  const edited = new Set();
  let active;
  let changedOnly = false;
  let mounted = false;
  let entryFailed = false;
  let state = 'idle';
  const asset = (value) => {
    try {
      const url = new URL(value, location.href);
      return url.origin === location.origin && url.pathname.startsWith('/assets/') ? url.href : null;
    } catch { return null; }
  };
  const entry = () => asset(document.querySelector('script[type="module"][src]')?.src);
  function styleLoaded(link) {
    link.media = 'all';
    link.dataset.rkStyleReady = '1';
  }
  function display(screen, next) {
    screen.dataset.state = next;
    const image = screen.querySelector('[data-rk-art]');
    if (next === 'failed' && image && !image.getAttribute('src')) image.src = image.dataset.rkArt;
  }
  function update(next) {
    state = next;
    for (const screen of document.querySelectorAll('[data-rk-recovery]')) display(screen, next);
  }
  async function request(url, html = false) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(url, {
        cache: 'no-store', credentials: 'same-origin', signal: controller.signal,
        headers: html ? { Accept: 'text/html' } : { Range: 'bytes=0-1023' },
      });
      const mime = response.headers.get('content-type') || '';
      const valid = html ? mime.includes('text/html') : new URL(url).pathname.endsWith('.css')
        ? mime.includes('text/css') : /(?:text|application)\/javascript/.test(mime);
      if (!response.ok || !valid || new URL(response.url).origin !== location.origin) throw Error('asset unavailable');
      const text = await response.text();
      if (!text.trim()) throw Error('empty asset');
      return text;
    } finally { clearTimeout(timer); }
  }
  function reserve(next) {
    // Fail closed when storage is unavailable. Only public asset URLs are stored.
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
    const recent = saved && saved.until > Date.now() && Array.isArray(saved.entries)
      ? saved : { until: Date.now() + 300000, entries: [] };
    if (recent.entries.includes(next) || recent.entries.length >= 2) return false;
    recent.entries.push(next);
    sessionStorage.setItem(key, JSON.stringify(recent));
    return true;
  }
  function hasEdits() {
    for (const element of edited) {
      if (!element.isConnected) edited.delete(element);
    }
    // Password managers may populate a control without a trusted input event.
    for (const control of document.querySelectorAll('input,textarea,select')) {
      if (control.value && (control.type === 'password' || /password/.test(control.autocomplete || '') ||
        ('defaultValue' in control && control.value !== control.defaultValue))) edited.add(control);
    }
    return edited.size > 0;
  }
  async function attempt(manual) {
    try {
      update('checking');
      const html = await request(new URL('/', location.origin).href, true);
      const fresh = new DOMParser().parseFromString(html, 'text/html');
      const next = asset(fresh.querySelector('script[type="module"][src]')?.getAttribute('src'));
      if (!next) return false;
      if (changedOnly && next === entry()) return false;
      const styles = [...fresh.querySelectorAll('link[rel="stylesheet"]')].map((link) => asset(link.getAttribute('href')));
      if (!styles.length || styles.some((url) => !url)) return false;
      // Same-release transient failures may recover too, but never reload into
      // an asset still missing. A new entry replaces the obsolete lazy graph.
      const targets = new Set([next, ...styles, ...(next === entry() ? failed : [])]);
      await Promise.all([...targets].map((url) => request(url)));
      if (!manual && (hasEdits() || !window.__rkAssets.canReload() || !reserve(next))) return false;
      // Lazy imports can fail before React Router commits browser history.
      const destination = new URL(window.__rkAssets.destination(), location.href);
      if (destination.origin !== location.origin) return false;
      if (destination.pathname === location.pathname && destination.search === location.search) {
        if (destination.hash !== location.hash) history.replaceState(history.state, '', destination.href);
        location.reload();
      } else location.assign(destination.href);
      return true;
    } catch { return false; }
  }
  function recover(url, manual = false, requireChanged = false) {
    // Remember control nodes, never their values, before asynchronous probes.
    if (!manual) hasEdits();
    const target = asset(url);
    if (target) failed.add(target);
    if (active) {
      if (!requireChanged) changedOnly = false;
      return active;
    }
    changedOnly = requireChanged;
    active = attempt(manual).then((reloading) => {
      if (!reloading) update('failed');
      return reloading;
    }).finally(() => { active = null; });
    return active;
  }
  window.__rkAssets = {
    recover, canReload: () => true, destination: () => location.href,
    async boot() {
      if (!entryFailed) await Promise.all([...document.querySelectorAll('link[data-rk-entry-style]')].map((link) => {
        if (link.dataset.rkStyleReady === '1') return;
        return new Promise((resolve) => {
          const finish = (event) => {
            if (event.type === 'load') styleLoaded(link);
            else { entryFailed = true; void recover(link.href); }
            link.removeEventListener('load', finish);
            link.removeEventListener('error', finish);
            resolve();
          };
          link.addEventListener('load', finish, { once: true });
          link.addEventListener('error', finish, { once: true });
        });
      }));
      if (!entryFailed) return true;
      await active;
      return false;
    },
    ready() { mounted = true; clearTimeout(deadline); },
    render(host, loading = false) {
      const template = document.getElementById('rk-recovery-template');
      if (!template) return;
      host.replaceChildren(template.content.cloneNode(true));
      const screen = host.querySelector('[data-rk-recovery]');
      display(screen, loading || state === 'checking' ? 'checking' : 'failed');
    },
  };
  addEventListener('input', (event) => {
    for (const element of edited) if (!element.isConnected) edited.delete(element);
    if (event.isTrusted && event.target instanceof HTMLElement) edited.add(event.target);
  }, true);
  document.addEventListener('load', (event) => {
    if (event.target instanceof HTMLLinkElement && event.target.hasAttribute('data-rk-entry-style')) {
      styleLoaded(event.target);
    }
  }, true);
  document.addEventListener('error', (event) => {
    const element = event.target;
    if (element instanceof HTMLImageElement && element.matches('.rk-recovery-art')) element.hidden = true;
    const target = element instanceof HTMLScriptElement ? asset(element.src)
      : element instanceof HTMLLinkElement && ['stylesheet', 'modulepreload'].includes(element.rel) ? asset(element.href) : null;
    if (target) {
      if (!mounted) entryFailed = true;
      void recover(target);
    }
  }, true);
  // Delegation works on the static HTML even if DOMContentLoaded never fires.
  addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('[data-rk-retry]')) void recover(undefined, true);
  });
  addEventListener('vite:preloadError', (event) => {
    const match = String(event.payload?.message || '').match(/https?:\/\/[^\s'"<>]+\/assets\/[^\s'"<>]+/);
    if (match && asset(match[0])) void recover(match[0]);
    // Native import errors do not consistently include a URL across browsers.
    // Unknown failures can upgrade a release, but cannot mask same-build code errors.
    else void recover(undefined, false, true);
  });
  addEventListener('online', () => {
    if (failed.size && state === 'failed') void recover();
  });
  addEventListener('DOMContentLoaded', () => {
    if (!mounted) window.__rkAssets.render(document.getElementById('root'), state !== 'failed');
  });
  const deadline = setTimeout(() => {
    if (!mounted) {
      for (const link of document.querySelectorAll('link[data-rk-entry-style]')) {
        if (link.dataset.rkStyleReady !== '1') { entryFailed = true; failed.add(asset(link.href)); }
      }
      void recover(entry());
    }
  }, 15000);
})();
