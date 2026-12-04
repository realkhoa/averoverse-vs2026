import {
  ALL_RESTAURANT_INGREDIENT_IDS,
  RESTAURANT_DISHES,
} from '@averoverse-restaurant';
import { useEffect, useMemo } from 'react';
import {
  isBuildDraftDirty,
  selectActiveRestaurant,
  useBistroStore,
  type BistroDrawerTab,
} from '../store/useBistroStore';

/**
 * @file bistro-3d/src/hud/BottomDock.tsx
 * @brief Tactile 3D Chef Hotbar (keys 1-6) + contextual bottom-left alert badges + keyboard shortcuts.
 */

export const HOTBAR_ITEMS: Array<{
  id: Exclude<BistroDrawerTab, null>;
  keyHint: string;
  emoji: string;
  label: string;
}> = [
  { id: 'fridge', keyHint: '1', emoji: '🧊', label: 'Kho & Chợ' },
  { id: 'menu', keyHint: '2', emoji: '📜', label: 'Thực Đơn' },
  { id: 'staff', keyHint: '3', emoji: '👥', label: 'Nhân Sự' },
  { id: 'upgrades', keyHint: '4', emoji: '📌', label: 'Nhiệm Vụ' },
  { id: 'roi', keyHint: '5', emoji: '📒', label: 'Kế Toán' },
  { id: 'social', keyHint: '6', emoji: '⭐', label: 'Sổ Khách' },
];

export function BottomDock() {
  const restaurant = useBistroStore(selectActiveRestaurant);
  const shippingBin = useBistroStore((s) => (s.visitingState ?? s.gardenState).shippingBin);
  const activeDrawer = useBistroStore((s) => s.activeDrawer);
  const setActiveDrawer = useBistroStore((s) => s.setActiveDrawer);
  const setSelectedTableIndex = useBistroStore((s) => s.setSelectedTableIndex);
  const setSelectedStationUid = useBistroStore((s) => s.setSelectedStationUid);
  const authModalOpen = useBistroStore((s) => s.authModalOpen);
  const setAuthModalOpen = useBistroStore((s) => s.setAuthModalOpen);
  const cozyMode = useBistroStore((s) => s.cozyMode);
  const setCozyMode = useBistroStore((s) => s.setCozyMode);
  const running = useBistroStore((s) => s.running);
  const setRunning = useBistroStore((s) => s.setRunning);
  const resetCameraView = useBistroStore((s) => s.resetCameraView);
  const visitingOwner = useBistroStore((s) => s.visitingOwner);
  const buildMode = useBistroStore((s) => s.buildMode);
  const enterBuildMode = useBistroStore((s) => s.enterBuildMode);
  const rotateBuildTarget = useBistroStore((s) => s.rotateBuildTarget);
  const storeSelectedItem = useBistroStore((s) => s.storeSelectedItem);
  const undoBuildDraft = useBistroStore((s) => s.undoBuildDraft);
  const redoBuildDraft = useBistroStore((s) => s.redoBuildDraft);
  const saveDraftLayoutToServer = useBistroStore((s) => s.saveDraftLayoutToServer);
  const setBuildExitConfirmOpen = useBistroStore((s) => s.setBuildExitConfirmOpen);
  const setSelectedBuildTarget = useBistroStore((s) => s.setSelectedBuildTarget);
  const exitBuildMode = useBistroStore((s) => s.exitBuildMode);

  const cookableMenuCount = useMemo(
    () =>
      restaurant.activeMenu.filter((dishId) => {
        const spec = RESTAURANT_DISHES[dishId];
        if (!spec) return false;
        return Object.entries(spec.ingredients).every(
          ([k, req]) => (restaurant.fridge[k] ?? 0) >= req,
        );
      }).length,
    [restaurant.activeMenu, restaurant.fridge],
  );
  const binCount = useMemo(
    () => shippingBin.filter((it) => ALL_RESTAURANT_INGREDIENT_IDS.has(it.cropId)).length,
    [shippingBin],
  );
  const claimableQuests = useMemo(
    () => restaurant.quests.filter((q) => !q.claimed && q.progress >= q.target).length,
    [restaurant.quests],
  );

  // Keyboard shortcuts for game-native desktop play
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Escape') {
        if (authModalOpen) {
          setAuthModalOpen(false);
        } else if (buildMode) {
          const st = useBistroStore.getState();
          if (st.selectedBuildTarget) {
            setSelectedBuildTarget(null);
          } else if (st.buildExitConfirmOpen) {
            setBuildExitConfirmOpen(false);
          } else if (isBuildDraftDirty(st)) {
            setBuildExitConfirmOpen(true);
          } else {
            exitBuildMode();
          }
        } else if (activeDrawer) {
          setActiveDrawer(null);
        } else {
          setSelectedTableIndex(null);
          setSelectedStationUid(null);
        }
        return;
      }
      if (authModalOpen) return;

      if (buildMode) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) redoBuildDraft();
          else undoBuildDraft();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
          e.preventDefault();
          redoBuildDraft();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault();
          void saveDraftLayoutToServer();
          return;
        }
        if (e.key === 'r' || e.key === 'R') {
          rotateBuildTarget();
        } else if (e.key === 'x' || e.key === 'X' || e.key === 'Delete' || e.key === 'Backspace') {
          if (e.key === 'Backspace') e.preventDefault();
          storeSelectedItem();
        }
        return;
      }

      const hotbarMatch = HOTBAR_ITEMS.find((it) => it.keyHint === e.key);
      if (hotbarMatch) {
        setActiveDrawer(hotbarMatch.id);
        return;
      }
      if ((e.key === 'b' || e.key === 'B') && !visitingOwner) {
        enterBuildMode();
      } else if (e.code === 'Space') {
        e.preventDefault();
        setRunning(!running);
      } else if (e.key === 'h' || e.key === 'H') {
        setCozyMode(!cozyMode);
      } else if (e.key === 'r' || e.key === 'R') {
        resetCameraView();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeDrawer,
    authModalOpen,
    buildMode,
    cozyMode,
    enterBuildMode,
    exitBuildMode,
    redoBuildDraft,
    resetCameraView,
    rotateBuildTarget,
    storeSelectedItem,
    running,
    saveDraftLayoutToServer,
    setActiveDrawer,
    setAuthModalOpen,
    setBuildExitConfirmOpen,
    setCozyMode,
    setRunning,
    setSelectedBuildTarget,
    setSelectedStationUid,
    setSelectedTableIndex,
    undoBuildDraft,
    visitingOwner,
  ]);

  if (cozyMode || buildMode) return null;

  const badgeFor = (id: Exclude<BistroDrawerTab, null>): { text: string; bg: string } | null => {
    if (id === 'fridge') {
      if (cookableMenuCount === 0) return { text: '!', bg: 'var(--wax)' };
      if (binCount > 0) return { text: `+${binCount}`, bg: 'var(--herb)' };
      return null;
    }
    if (id === 'upgrades' && claimableQuests > 0) {
      return { text: String(claimableQuests), bg: 'var(--herb)' };
    }
    return null;
  };

  return (
    <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between gap-2 p-2.5 sm:p-3.5 safe-bottom">
      {/* Bottom-Left Contextual Alerts */}
      <div className="pointer-events-auto hidden lg:flex flex-col items-start gap-1.5 w-52">
        {cookableMenuCount === 0 && (
          <button
            type="button"
            onClick={() => setActiveDrawer('fridge')}
            className="game-btn rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold text-white"
            style={{ background: 'var(--wax)', borderColor: 'var(--wood-border)' }}
          >
            ⚠️ Hết nguyên liệu nấu!
          </button>
        )}
        {binCount > 0 && (
          <button
            type="button"
            onClick={() => setActiveDrawer('fridge')}
            className="game-btn rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold text-white"
            style={{ background: 'var(--herb)', borderColor: 'var(--wood-border)' }}
          >
            🌱 {binCount} lô từ Vườn (0đ)
          </button>
        )}
        {(restaurant.flowerDecorCyclesLeft ?? 0) > 0 && (
          <div
            className="rounded-xl border-2 px-2.5 py-1 text-[10px] font-bold"
            style={{
              background: 'var(--hud-pill-bg)',
              color: '#fbcfe8',
              borderColor: 'var(--hud-pill-border)',
            }}
          >
            🌸 {restaurant.flowerDecorName ?? 'Hoa tươi'} ({restaurant.flowerDecorCyclesLeft}c · +15% Tip)
          </div>
        )}
      </div>

      {/* Bottom-Center: Tactile Chef Hotbar */}
      <div
        className="pointer-events-auto mx-auto flex items-center gap-1 sm:gap-1.5 rounded-2xl border-2 p-1.5 max-w-full overflow-x-auto"
        style={{
          background: 'var(--wood-dark)',
          borderColor: 'var(--hud-pill-border)',
          boxShadow: '0 10px 26px rgba(0, 0, 0, 0.5)',
        }}
      >
        {HOTBAR_ITEMS.map((item) => {
          const isActive = activeDrawer === item.id;
          const badge = badgeFor(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveDrawer(item.id)}
              className={`hotbar-key ${isActive ? 'active' : ''} relative flex flex-col items-center justify-center rounded-xl border-2 px-2.5 sm:px-3.5 py-1.5 min-w-[54px] sm:min-w-[76px] shrink-0`}
              style={{
                background: isActive ? 'var(--gold)' : 'var(--hud-pill-bg)',
                color: isActive ? 'var(--gold-text)' : 'var(--hud-pill-text)',
                borderColor: isActive ? 'var(--wood-border)' : 'var(--hud-pill-border)',
              }}
            >
              <span className="hidden sm:block absolute top-1 left-1.5 font-num text-[9px] opacity-55">
                {item.keyHint}
              </span>
              {badge && (
                <span
                  className="absolute top-0.5 right-1 rounded-full px-1 font-num text-[9px] font-extrabold leading-[14px] text-white shadow-sm"
                  style={{ background: badge.bg }}
                >
                  {badge.text}
                </span>
              )}
              <span className="text-base sm:text-lg leading-none">{item.emoji}</span>
              <span className="mt-0.5 font-display text-[10px] font-bold whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}

        {/* 3D Build & Decor Mode Button (B) */}
        {!visitingOwner && (
          <button
            type="button"
            onClick={enterBuildMode}
            className="hotbar-key relative flex flex-col items-center justify-center rounded-xl border-2 px-2.5 sm:px-3.5 py-1.5 min-w-[54px] sm:min-w-[76px] shrink-0"
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: 'var(--gold)',
            }}
          >
            <span className="hidden sm:block absolute top-1 left-1.5 font-num text-[9px] opacity-55">
              B
            </span>
            <span className="text-base sm:text-lg leading-none">🏗️</span>
            <span className="mt-0.5 font-display text-[10px] font-bold whitespace-nowrap">
              Xây Dựng
            </span>
          </button>
        )}
      </div>

      {/* Bottom-Right Shortcut Hint */}
      <div className="hidden lg:block w-52 text-right font-num text-[10px] opacity-65">
        1-6 sổ · B xây dựng · Esc đóng
      </div>
    </nav>
  );
}
