/**
 * @file src/stock/useStockCollections.ts
 * @brief Shared React hook managing Stock Watchlist Collections ("Bộ sưu tập") with localStorage fallback and Cloudflare D1 sync per account.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AuthUser, StockWatchlistCollection } from '../../shared/types';
import { fetchStockWatchlists, saveStockWatchlists } from '../services/workerApi';

export const DEFAULT_COLLECTION_SYMBOLS = ['FPT', 'VCB', 'HPG', 'SSI', 'MWG'] as const;
const COLLECTIONS_STORAGE_KEY = 'averoverse_stock_collections_v1';
const LEGACY_WATCHLIST_KEY = 'averoverse_stock_watchlist';
const COLLECTIONS_SYNC_EVENT = 'averoverse-stock-collections-changed';

export type WatchlistSyncStatus = 'guest' | 'loading' | 'saving' | 'saved' | 'error';

interface LocalCollectionsPayload {
  activeCollectionId: string;
  collections: StockWatchlistCollection[];
}

/**
 * @brief Normalizes a stock ticker symbol to uppercase alphanumeric (1..6 chars).
 * @param raw Raw ticker string.
 * @return Clean ticker symbol or empty string if invalid.
 */
export function normalizeTickerInput(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

/**
 * @brief Checks whether local collections differ from the unmodified factory default.
 * @param payload Local collections snapshot.
 * @return True if user has added custom collections or modified tickers while offline/guest.
 */
export function hasCustomizedLocalCollections(payload: LocalCollectionsPayload): boolean {
  if (payload.collections.length !== 1) return true;
  const only = payload.collections[0];
  if (only.id !== 'default' || only.name !== 'Mặc định') return true;
  if (only.symbols.length !== DEFAULT_COLLECTION_SYMBOLS.length) return true;
  return only.symbols.some((sym, idx) => sym !== DEFAULT_COLLECTION_SYMBOLS[idx]);
}

/**
 * @brief Loads collections from localStorage, migrating legacy `averoverse_stock_watchlist` if present.
 * @return Validated LocalCollectionsPayload.
 */
function loadLocalCollections(): LocalCollectionsPayload {
  const nowIso = new Date().toISOString();
  try {
    const raw = localStorage.getItem(COLLECTIONS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalCollectionsPayload>;
      if (Array.isArray(parsed.collections) && parsed.collections.length > 0) {
        const validCols = parsed.collections.filter(
          (c): c is StockWatchlistCollection =>
            Boolean(c && typeof c.id === 'string' && typeof c.name === 'string' && Array.isArray(c.symbols)),
        );
        if (validCols.length > 0) {
          const activeId =
            typeof parsed.activeCollectionId === 'string' &&
            validCols.some((c) => c.id === parsed.activeCollectionId)
              ? parsed.activeCollectionId
              : validCols[0].id;
          return { activeCollectionId: activeId, collections: validCols };
        }
      }
    }

    const legacyRaw = localStorage.getItem(LEGACY_WATCHLIST_KEY);
    if (legacyRaw) {
      const legacySymbols = JSON.parse(legacyRaw) as unknown;
      if (Array.isArray(legacySymbols)) {
        const cleanSymbols = Array.from(
          new Set(
            legacySymbols
              .filter((s): s is string => typeof s === 'string')
              .map(normalizeTickerInput)
              .filter(Boolean),
          ),
        );
        if (cleanSymbols.length > 0) {
          return {
            activeCollectionId: 'default',
            collections: [
              { id: 'default', name: 'Mặc định', symbols: cleanSymbols, updatedAt: nowIso },
            ],
          };
        }
      }
    }
  } catch {
    // Fallback to factory default below
  }

  return {
    activeCollectionId: 'default',
    collections: [
      {
        id: 'default',
        name: 'Mặc định',
        symbols: [...DEFAULT_COLLECTION_SYMBOLS],
        updatedAt: nowIso,
      },
    ],
  };
}

/**
 * @brief Persists collections snapshot to localStorage and notifies sibling stock tabs.
 * @param payload Collections payload to persist.
 * @param broadcast When true, dispatches cross-component sync event.
 */
function writeLocalCollections(payload: LocalCollectionsPayload, broadcast = true): void {
  try {
    localStorage.setItem(COLLECTIONS_STORAGE_KEY, JSON.stringify(payload));
    const active =
      payload.collections.find((c) => c.id === payload.activeCollectionId) ?? payload.collections[0];
    if (active) {
      localStorage.setItem(LEGACY_WATCHLIST_KEY, JSON.stringify(active.symbols));
    }
    if (broadcast && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(COLLECTIONS_SYNC_EVENT, { detail: payload }));
    }
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * @brief Shared hook managing named stock collections and automatic D1 synchronization on login.
 * @param currentUser Authenticated user if logged in, or null/undefined in guest mode.
 * @return Active collections state, active ticker list, sync status, and mutation helpers.
 */
export function useStockCollections(currentUser?: AuthUser | null) {
  const [state, setState] = useState<LocalCollectionsPayload>(() => loadLocalCollections());
  const [syncStatus, setSyncStatus] = useState<WatchlistSyncStatus>(() =>
    currentUser ? 'loading' : 'guest',
  );
  const saveTimerRef = useRef<number | null>(null);
  const latestStateRef = useRef(state);
  latestStateRef.current = state;
  const hydratedUserIdRef = useRef<string | null>(null);

  /**
   * @brief Persists updated collections locally and schedules D1 cloud sync when signed in.
   */
  const commitState = useCallback(
    (updater: (prev: LocalCollectionsPayload) => LocalCollectionsPayload) => {
      setState((prev) => {
        const next = updater(prev);
        writeLocalCollections(next, true);

        if (currentUser?.id) {
          setSyncStatus('saving');
          if (saveTimerRef.current !== null) {
            window.clearTimeout(saveTimerRef.current);
          }
          saveTimerRef.current = window.setTimeout(() => {
            saveTimerRef.current = null;
            void saveStockWatchlists(next.activeCollectionId, next.collections)
              .then(() => setSyncStatus('saved'))
              .catch(() => setSyncStatus('error'));
          }, 300);
        }
        return next;
      });
    },
    [currentUser?.id],
  );

  /**
   * @brief Syncs sibling Stock tabs in the same window whenever another tab updates collections.
   */
  useEffect(() => {
    const onExternalUpdate = (evt: Event) => {
      const detail = (evt as CustomEvent<LocalCollectionsPayload>).detail;
      if (!detail || !Array.isArray(detail.collections) || detail.collections.length === 0) return;
      setState(detail);
    };
    window.addEventListener(COLLECTIONS_SYNC_EVENT, onExternalUpdate);
    return () => window.removeEventListener(COLLECTIONS_SYNC_EVENT, onExternalUpdate);
  }, []);

  /**
   * @brief Hydrates saved collections from D1 when user logs in, pushing local custom lists on first D1 init.
   */
  useEffect(() => {
    if (!currentUser?.id) {
      hydratedUserIdRef.current = null;
      setSyncStatus('guest');
      return;
    }

    if (hydratedUserIdRef.current === currentUser.id) return;

    let cancelled = false;
    setSyncStatus('loading');

    void fetchStockWatchlists()
      .then(async ({ watchlists, isNew }) => {
        if (cancelled) return;
        hydratedUserIdRef.current = currentUser.id;
        const localSnapshot = latestStateRef.current;

        if (isNew && hasCustomizedLocalCollections(localSnapshot)) {
          const pushed = await saveStockWatchlists(
            localSnapshot.activeCollectionId,
            localSnapshot.collections,
          );
          if (cancelled) return;
          const nextPayload: LocalCollectionsPayload = {
            activeCollectionId: pushed.activeCollectionId,
            collections: [...pushed.collections],
          };
          setState(nextPayload);
          writeLocalCollections(nextPayload, true);
          setSyncStatus('saved');
          return;
        }

        const remotePayload: LocalCollectionsPayload = {
          activeCollectionId: watchlists.activeCollectionId,
          collections: [...watchlists.collections],
        };
        setState(remotePayload);
        writeLocalCollections(remotePayload, true);
        setSyncStatus('saved');
      })
      .catch(() => {
        if (!cancelled) setSyncStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [currentUser?.id]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const activeCollection = useMemo(
    () =>
      state.collections.find((c) => c.id === state.activeCollectionId) ?? state.collections[0],
    [state.collections, state.activeCollectionId],
  );

  const watchlist = useMemo(
    () => (activeCollection ? [...activeCollection.symbols] : [...DEFAULT_COLLECTION_SYMBOLS]),
    [activeCollection],
  );

  const selectCollection = useCallback(
    (collectionId: string) => {
      commitState((prev) => {
        if (prev.activeCollectionId === collectionId) return prev;
        if (!prev.collections.some((c) => c.id === collectionId)) return prev;
        return { ...prev, activeCollectionId: collectionId };
      });
    },
    [commitState],
  );

  const createCollection = useCallback(
    (rawName: string) => {
      const name = rawName.trim().slice(0, 32);
      if (!name) return null;
      const slugBase =
        name
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 24) || 'list';
      const id = `${slugBase}-${Date.now().toString(36).slice(-4)}`;
      const nowIso = new Date().toISOString();
      const created: StockWatchlistCollection = {
        id,
        name,
        symbols: [],
        updatedAt: nowIso,
      };
      commitState((prev) => ({
        activeCollectionId: id,
        collections: [...prev.collections, created],
      }));
      return id;
    },
    [commitState],
  );

  const renameCollection = useCallback(
    (collectionId: string, rawName: string) => {
      const name = rawName.trim().slice(0, 32);
      if (!name) return;
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        collections: prev.collections.map((c) =>
          c.id === collectionId ? { ...c, name, updatedAt: nowIso } : c,
        ),
      }));
    },
    [commitState],
  );

  const deleteCollection = useCallback(
    (collectionId: string) => {
      commitState((prev) => {
        if (prev.collections.length <= 1) return prev;
        const remaining = prev.collections.filter((c) => c.id !== collectionId);
        const nextActive =
          prev.activeCollectionId === collectionId ? remaining[0].id : prev.activeCollectionId;
        return {
          activeCollectionId: nextActive,
          collections: remaining,
        };
      });
    },
    [commitState],
  );

  const addSymbol = useCallback(
    (rawSymbol: string) => {
      const sym = normalizeTickerInput(rawSymbol);
      if (!sym) return null;
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        collections: prev.collections.map((c) => {
          if (c.id !== prev.activeCollectionId) return c;
          if (c.symbols.includes(sym)) return c;
          return { ...c, symbols: [...c.symbols, sym], updatedAt: nowIso };
        }),
      }));
      return sym;
    },
    [commitState],
  );

  const removeSymbol = useCallback(
    (rawSymbol: string) => {
      const sym = normalizeTickerInput(rawSymbol);
      if (!sym) return;
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        collections: prev.collections.map((c) =>
          c.id === prev.activeCollectionId
            ? { ...c, symbols: c.symbols.filter((s) => s !== sym), updatedAt: nowIso }
            : c,
        ),
      }));
    },
    [commitState],
  );

  const toggleSymbol = useCallback(
    (rawSymbol: string) => {
      const sym = normalizeTickerInput(rawSymbol);
      if (!sym) return;
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        collections: prev.collections.map((c) => {
          if (c.id !== prev.activeCollectionId) return c;
          const exists = c.symbols.includes(sym);
          return {
            ...c,
            symbols: exists ? c.symbols.filter((s) => s !== sym) : [...c.symbols, sym],
            updatedAt: nowIso,
          };
        }),
      }));
    },
    [commitState],
  );

  return {
    collections: state.collections,
    activeCollection,
    activeCollectionId: state.activeCollectionId,
    watchlist,
    syncStatus,
    selectCollection,
    createCollection,
    renameCollection,
    deleteCollection,
    addSymbol,
    removeSymbol,
    toggleSymbol,
  };
}
