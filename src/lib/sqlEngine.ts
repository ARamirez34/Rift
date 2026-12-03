import type { SqlJsStatic } from 'sql.js';

let promise: Promise<SqlJsStatic> | null = null;

/** Lazily loads SQLite (WebAssembly, ~270 KB gzipped). Cached for offline use by the service worker. */
export function loadSql(): Promise<SqlJsStatic> {
  promise ??= (async () => {
    const [{ default: init }, { default: wasmUrl }] = await Promise.all([
      import('sql.js'),
      import('sql.js/dist/sql-wasm.wasm?url'),
    ]);
    return init({ locateFile: () => wasmUrl });
  })();
  promise.catch(() => (promise = null));
  return promise;
}
