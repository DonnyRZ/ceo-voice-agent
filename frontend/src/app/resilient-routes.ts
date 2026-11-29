import type { RouteObject } from 'react-router-dom';
import './asset-recovery';

/** Native module imports cannot be aborted, so bound the router's pending UI. */
export function resilientRoutes(routes: RouteObject[]): RouteObject[] {
  return routes.map((route): RouteObject => {
    const lazy = route.lazy;
    const bounded = typeof lazy === 'function' ? async (...args: Parameters<typeof lazy>) => {
      let timer: ReturnType<typeof setTimeout>;
      const deadline = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          void window.__rkAssets?.recover();
          reject(new Error('Route loading deadline exceeded'));
        }, 20_000);
      });
      try { return await Promise.race([lazy(...args), deadline]); }
      finally { clearTimeout(timer!); }
    } : lazy;
    return { ...route, lazy: bounded,
      ...(route.children ? { children: resilientRoutes(route.children) } : {}),
    } as RouteObject;
  });
}
