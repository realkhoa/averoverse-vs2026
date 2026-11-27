/**
 * @file src/utils/urlState.ts
 * @brief URL query-parameter helpers so Visual Studio 2026 shell and module states survive SPA reloads.
 */

/**
 * @brief Builds an updated query string by applying key-value updates to an existing search string.
 * @param currentSearch Current location search string (with or without leading '?').
 * @param updates Record of parameter updates; null, undefined, or empty string deletes the key.
 * @return Serialized query string without leading '?'.
 */
export function buildQueryString(
  currentSearch: string,
  updates: Record<string, string | null | undefined>,
): string {
  const params = new URLSearchParams(currentSearch);
  for (const [key, val] of Object.entries(updates)) {
    if (val === null || val === undefined || val === '') {
      params.delete(key);
    } else {
      params.set(key, val);
    }
  }
  return params.toString();
}

/**
 * @brief Reads a single query parameter from window.location.search safely.
 * @param key Query parameter name.
 * @return Parameter value or null when missing or outside a browser environment.
 */
export function getQueryParam(key: string): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get(key);
}

/**
 * @brief Updates the browser URL query parameters via history.replaceState without reloading the page.
 * @param updates Record of parameter updates; null, undefined, or empty string removes the parameter.
 */
export function setQueryParams(updates: Record<string, string | null | undefined>): void {
  if (typeof window === 'undefined') return;
  const currentQuery = window.location.search.replace(/^\?/, '');
  const nextQuery = buildQueryString(window.location.search, updates);
  if (nextQuery === currentQuery) return;
  const nextUrl = nextQuery
    ? `${window.location.pathname}?${nextQuery}${window.location.hash}`
    : `${window.location.pathname}${window.location.hash}`;
  window.history.replaceState(null, '', nextUrl);
}
