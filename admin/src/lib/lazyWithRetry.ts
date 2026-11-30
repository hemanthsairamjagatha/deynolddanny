import { lazy, ComponentType, LazyExoticComponent } from 'react';

type ComponentImport<T extends ComponentType<any>> = () => Promise<{ default: T }>;

/**
 * Wraps dynamic component imports with automatic retry and chunk-mismatch recovery.
 * When a new deployment occurs or transient network issues occur, dynamic imports throw
 * "Failed to fetch dynamically imported module" or "Loading chunk failed".
 * This utility catches such chunk errors, retries the import, and if still failing,
 * automatically reloads the page once to pull down the newly deployed bundle.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  componentImport: ComponentImport<T>,
  retries = 2,
  interval = 300
): LazyExoticComponent<T> {
  return lazy(() =>
    new Promise<{ default: T }>((resolve, reject) => {
      const attempt = (remainingRetries: number) => {
        componentImport()
          .then((module) => {
            // Succeeded: clear any previous reload flag for this route
            try {
              if (typeof window !== 'undefined') {
                sessionStorage.removeItem('admin_chunk_reload_' + window.location.pathname);
              }
            } catch {
              // ignore storage errors
            }
            resolve(module);
          })
          .catch((error: unknown) => {
            const errStr = String(error ?? '');
            const isChunkError =
              /Failed to fetch dynamically imported module/i.test(errStr) ||
              /Loading chunk [\d]+ failed/i.test(errStr) ||
              /error loading dynamically imported module/i.test(errStr) ||
              /Importing a module script failed/i.test(errStr) ||
              /NetworkError when attempting to fetch resource/i.test(errStr);

            if (remainingRetries > 0) {
              setTimeout(() => {
                attempt(remainingRetries - 1);
              }, interval);
              return;
            }

            if (isChunkError && typeof window !== 'undefined') {
              const reloadKey = 'admin_chunk_reload_' + window.location.pathname;
              const hasReloaded = sessionStorage.getItem(reloadKey);
              if (!hasReloaded) {
                sessionStorage.setItem(reloadKey, 'true');
                console.warn('[Commerce OS] New deployment or chunk mismatch detected. Reloading page...');
                window.location.reload();
                return;
              }
            }

            reject(error);
          });
      };

      attempt(retries);
    })
  );
}
