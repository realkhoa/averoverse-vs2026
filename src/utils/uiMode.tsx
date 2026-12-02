/**
 * @file src/utils/uiMode.tsx
 * @brief React context and persistence utilities for switching the entire IDE UI between Normal Mode and ASCII Stealth Mode.
 */

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getQueryParam, setQueryParams } from './urlState';

/**
 * @brief Global presentation mode for AveroVerse UI: rich visual IDE (`normal`) or iconless desaturated ASCII (`stealth`).
 */
export type UiMode = 'normal' | 'stealth';

/**
 * @brief Persistent localStorage key storing the user's selected UI mode preference.
 */
export const UI_MODE_STORAGE_KEY = 'averoverse_ui_mode_v1';

export interface UiModeContextValue {
  readonly uiMode: UiMode;
  readonly isStealth: boolean;
  readonly setUiMode: (mode: UiMode) => void;
  readonly toggleUiMode: () => void;
}

const DEFAULT_CONTEXT: UiModeContextValue = {
  uiMode: 'normal',
  isStealth: false,
  setUiMode: () => {},
  toggleUiMode: () => {},
};

const UiModeContext = createContext<UiModeContextValue>(DEFAULT_CONTEXT);

/**
 * @brief Resolves the initial UI mode cleanly from URL query parameters, localStorage, or default fallback.
 * @param queryValue Optional `?ui=` URL parameter value.
 * @param storedValue Optional persisted value read from `localStorage`.
 * @return Validated `UiMode` (`'stealth'` or `'normal'`).
 */
export function resolveInitialUiMode(queryValue?: string | null, storedValue?: string | null): UiMode {
  if (queryValue === 'stealth' || queryValue === 'normal') {
    return queryValue;
  }
  if (storedValue === 'stealth' || storedValue === 'normal') {
    return storedValue;
  }
  return 'normal';
}

/**
 * @brief Safely reads the persisted UI mode from `window.localStorage`.
 * @return Stored mode string or null when unavailable/blocked.
 */
function readStoredUiMode(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(UI_MODE_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * @brief Provides `uiMode`, `isStealth`, `setUiMode`, and `toggleUiMode` while syncing `data-ui-mode`, URL `?ui=`, and storage.
 * @param props React children wrapped by the UI mode context.
 * @return Provider element.
 */
export function UiModeProvider({
  children,
  initialMode,
}: {
  readonly children: ReactNode;
  readonly initialMode?: UiMode;
}) {
  const [uiMode, setUiModeState] = useState<UiMode>(() =>
    initialMode ?? resolveInitialUiMode(getQueryParam('ui'), readStoredUiMode()),
  );

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-ui-mode', uiMode);
    }
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(UI_MODE_STORAGE_KEY, uiMode);
      } catch {
        // Ignore storage quota / private mode restrictions
      }
      setQueryParams({ ui: uiMode === 'stealth' ? 'stealth' : null });
    }
  }, [uiMode]);

  const setUiMode = useCallback((next: UiMode) => {
    setUiModeState(next);
  }, []);

  const toggleUiMode = useCallback(() => {
    setUiModeState((prev) => (prev === 'stealth' ? 'normal' : 'stealth'));
  }, []);

  return (
    <UiModeContext.Provider
      value={{
        uiMode,
        isStealth: uiMode === 'stealth',
        setUiMode,
        toggleUiMode,
      }}
    >
      {children}
    </UiModeContext.Provider>
  );
}

/**
 * @brief Reads the active global UI mode (`normal` vs `stealth`) and toggle controls.
 * @return `UiModeContextValue` containing `uiMode`, `isStealth`, `setUiMode`, and `toggleUiMode`.
 */
export function useUiMode(): UiModeContextValue {
  return useContext(UiModeContext);
}
