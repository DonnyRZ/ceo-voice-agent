import { useLayoutEffect, useRef } from 'react';
import './asset-recovery';

/** Uses the same approved, self-contained screen as an entry bundle failure. */
export function RouteFailure({ loading = false }: { loading?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (host.current) window.__rkAssets?.render(host.current, loading);
  }, [loading]);
  return <div ref={host} />;
}

export function RouteLoading() { return <RouteFailure loading />; }
