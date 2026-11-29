import './features/install/controller';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import '@fontsource-variable/inter';
import { router } from './app/routes';
import './app/asset-recovery';
import './styles/base.css';
import './styles/sizes.css';
import './styles/shell.css';
import './styles/loading.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: false,
    },
  },
});

if (window.__rkAssets) {
  window.__rkAssets.destination = () => {
    const target = router.state.navigation.location ?? router.state.location;
    return target.pathname + target.search + target.hash;
  };
  window.__rkAssets.canReload = () => queryClient.isMutating() === 0 &&
    !document.querySelector('[data-voice-open="true"]');
}

async function mount() {
  if (window.__rkAssets && !await window.__rkAssets.boot()) return;
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
  window.__rkAssets?.ready();
}
void mount();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
