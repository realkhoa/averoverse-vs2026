/**
 * Vite environment typing.
 *
 * Merges with `vite/client`: only the variables this app actually reads are
 * declared, so a typo in `import.meta.env.VITE_...` is a type error instead of
 * a silent `undefined` in production.
 */
interface ImportMetaEnv {
  /** Base URL of the API Worker. Empty string = same origin. */
  readonly VITE_API_BASE?: string;
  /** WebSocket base URL. Empty string = derive from the current origin. */
  readonly VITE_WS_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
