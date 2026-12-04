import { getRestaurantState, RESTAURANT_DISHES } from '@averoverse-restaurant';
import {
  BISTRO_EXPANSION_TIERS,
  BUILD_ASSET_BY_ID,
  BUILD_CATALOG,
  computeBuildCommitPlan,
  RESALE_REFUND_RATIO,
  SURFACE_CATALOG,
  WALL_EDGE_CATALOG,
  computeBistroAmbience,
  evaluateRestaurantReadiness,
  getLayoutGridSize,
  normalizeBistroLayout,
  type BuildAssetSpec,
  type BuildCatalogTab,
  type SurfaceCatalogItem,
  type WallEdgeSpec,
} from '@averoverse-spatial';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Coins,
  Eye,
  Loader2,
  Maximize2,
  Package,
  Receipt,
  Redo2,
  RotateCw,
  Save,
  Sparkles,
  Undo2,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  getBaselineOwnedAssets,
  isBuildDraftDirty,
  useBistroStore,
} from '../store/useBistroStore';
import { BuildItemAvatar, SurfaceItemAvatar, WallEdgeItemAvatar } from './BuildItemAvatar';
import { BuildThumbnailStudio } from './BuildThumbnailStudio';
import { formatVnd, formatVndCompact } from './format';

/**
 * @file bistro-3d/src/hud/BuildModeHud.tsx
 * @brief Unified 3D Construction Studio: product-card shop, hover detail specs,
 *        local surface staging, 65% resale, live Readiness Checklist, and Ambience score.
 */

type HoveredShopTooltip =
  | {
      kind: 'asset';
      item: BuildAssetSpec;
      owned: number;
      placed: number;
      avail: number;
      resalePrice: number;
      centerX: number;
      topY: number;
    }
  | {
      kind: 'surface';
      surf: SurfaceCatalogItem;
      owned: number;
      placed: number;
      avail: number;
      resalePrice: number;
      centerX: number;
      topY: number;
    }
  | {
      kind: 'wall_edge';
      wall: WallEdgeSpec;
      owned: number;
      placed: number;
      avail: number;
      resalePrice: number;
      centerX: number;
      topY: number;
    };

type ShopHudTab = BuildCatalogTab | 'surfaces' | 'inventory';

const BUILD_TABS: Array<{ id: ShopHudTab; label: string }> = [
  { id: 'kitchen', label: 'Bếp & Máy' },
  { id: 'storage', label: 'Kho & Vườn' },
  { id: 'service', label: 'Quầy & POS' },
  { id: 'seating', label: 'Bàn & Ghế' },
  { id: 'structure', label: 'Vách & Sàn' },
  { id: 'decor', label: 'Decor' },
  { id: 'surfaces', label: 'Gạch & Tường' },
  { id: 'inventory', label: 'Kho' },
];

function computeClampedAnchor(
  el: HTMLElement,
  dockEl: HTMLElement | null,
): { centerX: number; topY: number } {
  const rect = el.getBoundingClientRect();
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const centerX = Math.max(136, Math.min(vw - 136, rect.left + rect.width / 2));
  const dockTop = dockEl ? dockEl.getBoundingClientRect().top : rect.top;
  return { centerX, topY: Math.min(rect.top, dockTop) };
}

function cardHighlightStyle(selected: boolean): CSSProperties {
  if (!selected) return { borderColor: 'var(--paper-line)' };
  return {
    borderColor: 'var(--gold)',
    boxShadow: 'inset 0 0 0 1px var(--gold), 0 0 10px rgba(235, 161, 49, 0.28)',
    background: 'rgba(235, 161, 49, 0.11)',
  };
}

export function BuildModeHud() {
  const buildMode = useBistroStore((s) => s.buildMode);
  const draftLayout = useBistroStore((s) => s.draftLayout);
  const draftBaselineLayout = useBistroStore((s) => s.draftBaselineLayout);
  const draftPendingSales = useBistroStore((s) => s.draftPendingSales);
  const draftTargetExpansionLevel = useBistroStore((s) => s.draftTargetExpansionLevel);
  const draftHistoryPast = useBistroStore((s) => s.draftHistoryPast);
  const draftHistoryFuture = useBistroStore((s) => s.draftHistoryFuture);
  const buildSaveStatus = useBistroStore((s) => s.buildSaveStatus);
  const buildSaveErrors = useBistroStore((s) => s.buildSaveErrors);
  const buildExitConfirmOpen = useBistroStore((s) => s.buildExitConfirmOpen);
  const selectedBuildTarget = useBistroStore((s) => s.selectedBuildTarget);
  const gardenState = useBistroStore((s) => s.gardenState);
  const exitBuildMode = useBistroStore((s) => s.exitBuildMode);
  const setBuildExitConfirmOpen = useBistroStore((s) => s.setBuildExitConfirmOpen);
  const clearBuildSaveErrors = useBistroStore((s) => s.clearBuildSaveErrors);
  const setSelectedBuildTarget = useBistroStore((s) => s.setSelectedBuildTarget);
  const rotateBuildTarget = useBistroStore((s) => s.rotateBuildTarget);
  const storeSelectedItem = useBistroStore((s) => s.storeSelectedItem);
  const undoBuildDraft = useBistroStore((s) => s.undoBuildDraft);
  const redoBuildDraft = useBistroStore((s) => s.redoBuildDraft);
  const stageSellAsset = useBistroStore((s) => s.stageSellAsset);
  const unstageSellAsset = useBistroStore((s) => s.unstageSellAsset);
  const stageExpandFloor = useBistroStore((s) => s.stageExpandFloor);
  const saveDraftLayoutToServer = useBistroStore((s) => s.saveDraftLayoutToServer);
  const wallViewMode = useBistroStore((s) => s.wallViewMode);
  const cycleWallViewMode = useBistroStore((s) => s.cycleWallViewMode);

  const [tab, setTab] = useState<ShopHudTab>('kitchen');
  const [hoveredTooltip, setHoveredTooltip] = useState<HoveredShopTooltip | null>(null);
  const [readinessOpen, setReadinessOpen] = useState(false);
  const [billOpen, setBillOpen] = useState(false);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const [scrollBounds, setScrollBounds] = useState({ left: false, right: false });

  const updateScrollBounds = useCallback(() => {
    const el = carouselRef.current;
    if (!el) {
      setScrollBounds({ left: false, right: false });
      return;
    }
    setScrollBounds({
      left: el.scrollLeft > 2,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2,
    });
  }, []);

  useEffect(() => {
    const el = carouselRef.current;
    if (el) el.scrollLeft = 0;
    const raf = requestAnimationFrame(updateScrollBounds);
    window.addEventListener('resize', updateScrollBounds);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateScrollBounds);
    };
  }, [tab, buildMode, updateScrollBounds]);

  const scrollStripBy = useCallback((deltaX: number) => {
    setHoveredTooltip(null);
    carouselRef.current?.scrollBy({ left: deltaX, behavior: 'smooth' });
  }, []);

  const restaurant = useMemo(
    () => getRestaurantState(gardenState.restaurant),
    [gardenState.restaurant],
  );

  const activeLayout = useMemo(
    () =>
      draftLayout ??
      normalizeBistroLayout(restaurant.layout, {
        tableCount: restaurant.tableCount,
        stoveTier: restaurant.stoveTier,
        drinkBarTier: restaurant.drinkBarTier,
        fridgeCapacity: restaurant.fridgeCapacity,
      }),
    [
      draftLayout,
      restaurant.layout,
      restaurant.tableCount,
      restaurant.stoveTier,
      restaurant.drinkBarTier,
      restaurant.fridgeCapacity,
    ],
  );

  const menuKinds = useMemo(() => {
    let hasFood = false;
    let hasDrink = false;
    for (const id of restaurant.activeMenu) {
      const sp = RESTAURANT_DISHES[id];
      if (!sp) continue;
      if (sp.itemKind === 'drink') hasDrink = true;
      else hasFood = true;
    }
    return { hasFood, hasDrink };
  }, [restaurant.activeMenu]);

  const chefs = restaurant.staffRoster.filter((s) => s.role === 'chef' && s.assigned).length;
  const baristas = restaurant.staffRoster.filter((s) => s.role === 'barista' && s.assigned).length;
  const waiters = restaurant.staffRoster.filter((s) => s.role === 'waiter' && s.assigned).length;

  const readiness = useMemo(
    () =>
      evaluateRestaurantReadiness(activeLayout, {
        activeMenuHasFood: menuKinds.hasFood,
        activeMenuHasDrink: menuKinds.hasDrink,
        assignedChefs: chefs,
        assignedBaristas: baristas,
        assignedWaiters: waiters,
      }),
    [activeLayout, menuKinds.hasFood, menuKinds.hasDrink, chefs, baristas, waiters],
  );

  const ambience = useMemo(
    () => computeBistroAmbience(activeLayout, undefined, readiness.validation.metrics),
    [activeLayout, readiness.validation.metrics],
  );

  const baselineOwnedAssets = useMemo(
    () => getBaselineOwnedAssets(restaurant),
    [restaurant],
  );

  const currentExpansionLevel = useMemo(
    () => getLayoutGridSize(draftBaselineLayout ?? restaurant.layout).expansionLevel,
    [draftBaselineLayout, restaurant.layout],
  );

  const commitPlan = useMemo(
    () =>
      computeBuildCommitPlan({
        baselineOwnedAssets,
        draftLayout: activeLayout,
        pendingSales: draftPendingSales,
        currentExpansionLevel,
        targetExpansionLevel: draftTargetExpansionLevel,
        currentBalanceVnd: gardenState.balanceVnd,
        playerLevel: restaurant.level,
      }),
    [
      baselineOwnedAssets,
      activeLayout,
      draftPendingSales,
      currentExpansionLevel,
      draftTargetExpansionLevel,
      gardenState.balanceVnd,
      restaurant.level,
    ],
  );

  const isDirty = useMemo(
    () =>
      isBuildDraftDirty({
        draftLayout,
        draftBaselineLayout,
        draftPendingSales,
        draftTargetExpansionLevel,
      }),
    [draftLayout, draftBaselineLayout, draftPendingSales, draftTargetExpansionLevel],
  );

  useEffect(() => {
    if (commitPlan.lineItems.length === 0) {
      setBillOpen(false);
    }
  }, [commitPlan.lineItems.length]);

  if (!buildMode) return null;

  const isSaving = buildSaveStatus === 'saving';
  const canRotateTarget =
    selectedBuildTarget?.kind === 'placed_item' || selectedBuildTarget?.kind === 'new_asset';

  const warehouseEntries: Array<
    | { kind: 'asset'; item: BuildAssetSpec; owned: number; placed: number; avail: number; stagedSell: number }
    | { kind: 'surface'; surf: SurfaceCatalogItem; owned: number; placed: number; avail: number; stagedSell: number }
    | { kind: 'wall_edge'; wall: WallEdgeSpec; owned: number; placed: number; avail: number; stagedSell: number }
  > = [];
  for (const wall of WALL_EDGE_CATALOG) {
    const owned = baselineOwnedAssets[wall.id] ?? 0;
    const placed = commitPlan.placedById[wall.id] ?? 0;
    const avail = commitPlan.warehouseAvailableById[wall.id] ?? 0;
    const stagedSell = draftPendingSales[wall.id] ?? 0;
    if (avail > 0 || stagedSell > 0) {
      warehouseEntries.push({ kind: 'wall_edge', wall, owned, placed, avail, stagedSell });
    }
  }
  for (const item of BUILD_CATALOG) {
    const owned = baselineOwnedAssets[item.id] ?? 0;
    const placed = commitPlan.placedById[item.id] ?? 0;
    const avail = commitPlan.warehouseAvailableById[item.id] ?? 0;
    const stagedSell = draftPendingSales[item.id] ?? 0;
    if (avail > 0 || stagedSell > 0) {
      warehouseEntries.push({ kind: 'asset', item, owned, placed, avail, stagedSell });
    }
  }
  for (const surf of SURFACE_CATALOG) {
    const owned = baselineOwnedAssets[surf.id] ?? 0;
    const placed = commitPlan.placedById[surf.id] ?? 0;
    const avail = commitPlan.warehouseAvailableById[surf.id] ?? 0;
    const stagedSell = draftPendingSales[surf.id] ?? 0;
    if (avail > 0 || stagedSell > 0) {
      warehouseEntries.push({ kind: 'surface', surf, owned, placed, avail, stagedSell });
    }
  }
  const warehouseTotalCount = warehouseEntries.reduce((acc, e) => acc + e.avail, 0);

  const selectedPlacedSpec =
    selectedBuildTarget?.kind === 'placed_item'
      ? BUILD_ASSET_BY_ID[
          activeLayout.items.find((x) => x.uid === selectedBuildTarget.uid)?.assetId ?? ''
        ]
      : null;

  const hasReadinessAlert =
    !readiness.canOpen || !readiness.validation.valid || ambience.smokePenaltyPoints > 0;
  const showReadinessExpanded = hasReadinessAlert || readinessOpen;

  return (
    <>
      <BuildThumbnailStudio activeTab={tab} />
      {/* Top-Right Compact Readiness Checklist: collapsed pill when READY, auto-expanded on issues */}
      <aside className="pointer-events-auto fixed right-3 top-14 z-30 hidden sm:block">
        {!showReadinessExpanded ? (
          <button
            type="button"
            onClick={() => setReadinessOpen(true)}
            className="flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-[11px] font-extrabold shadow-lg transition hover:brightness-110 active:scale-95"
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: 'var(--herb)',
            }}
            title="Xem chi tiết điều kiện Mở cửa"
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: '#4ade80' }} />
            <span className="whitespace-nowrap">Đủ điều kiện</span>
            <ChevronDown className="h-3.5 w-3.5 opacity-75" />
          </button>
        ) : (
          <div className="w-60 folio-shell rounded-2xl p-1">
            <div className="folio-page rounded-xl p-2 space-y-1.5 text-[11px]">
              <div
                className="flex items-center justify-between gap-1 border-b pb-1"
                style={{ borderColor: 'var(--paper-line)' }}
              >
                <span className="font-display font-extrabold truncate">
                  {readiness.canOpen ? '✅ Đủ điều kiện' : '📋 Điều kiện Mở cửa'}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <span
                    className="font-num text-[10px] font-bold"
                    style={{ color: readiness.canOpen ? 'var(--herb)' : 'var(--wax)' }}
                  >
                    {readiness.canOpen ? 'READY' : `Thiếu ${readiness.hardMissingCount}`}
                  </span>
                  {!hasReadinessAlert && (
                    <button
                      type="button"
                      onClick={() => setReadinessOpen(false)}
                      aria-label="Thu gọn điều kiện mở cửa"
                      className="rounded p-0.5 transition hover:bg-black/10"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                {readiness.checks.map((chk) => (
                  <div key={chk.id} className="flex items-start gap-1.5 leading-tight">
                    {chk.passed ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" style={{ color: 'var(--herb)' }} />
                    ) : chk.required ? (
                      <XCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" style={{ color: 'var(--wax)' }} />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" style={{ color: 'var(--gold-deep)' }} />
                    )}
                    <div className="min-w-0">
                      <div className="font-bold truncate" style={{ color: 'var(--ink-main)' }}>
                        {chk.label}
                      </div>
                      <div className="text-[10px] truncate" style={{ color: 'var(--ink-muted)' }}>
                        {chk.detail}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {ambience.smokePenaltyPoints > 0 && (
                <div
                  className="rounded-lg border px-2 py-1 text-[10px] font-bold"
                  style={{ borderColor: 'var(--wax)', background: 'var(--wax-soft)', color: 'var(--wax)' }}
                >
                  💨 Ám mùi bếp (-{ambience.smokePenaltyPoints} Amb): Tách bếp xa bàn hoặc đặt Hút mùi / Vách lửng!
                </div>
              )}
            </div>
          </div>
        )}
      </aside>

      {/* Bottom Construction Dock */}
      <div
        ref={dockRef}
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center gap-1.5 p-2 sm:p-2.5 safe-bottom"
      >
        {/* Single-Row Action Pill Strip */}
        <div className="pointer-events-auto no-scrollbar flex flex-nowrap items-center justify-center gap-1.5 max-w-full overflow-x-auto px-1">
          <div
            className="flex min-h-[36px] items-center gap-1.5 rounded-xl border-2 px-2.5 py-1 text-[11px] font-extrabold shadow-lg whitespace-nowrap shrink-0"
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: 'var(--gold)',
            }}
            title={`${ambience.score}/100 (${ambience.tierName}) · ${readiness.capacities.tableCount} bàn · ${readiness.capacities.fridgeCount} tủ (∞) · ${readiness.capacities.stoveSlots} slot bếp · Bảo trì ${formatVnd(ambience.upkeepPerCycleVnd)}/c`}
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-300 shrink-0" />
            <span className="font-num">{ambience.score}/100</span>
            <span className="opacity-45">·</span>
            <span className="font-num opacity-90 text-[10.5px]">
              {readiness.capacities.tableCount} bàn · {readiness.capacities.stoveSlots} bếp
            </span>
            <span className="hidden lg:inline opacity-75 font-num text-[10px]">
              · Bảo trì {formatVnd(ambience.upkeepPerCycleVnd)}/c
            </span>
          </div>

          <button
            type="button"
            disabled={isSaving || draftHistoryPast.length === 0}
            onClick={undoBuildDraft}
            aria-label="Hoàn tác"
            title="Hoàn tác (Ctrl+Z)"
            className="game-btn flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border-2 px-2 text-[11px] font-extrabold disabled:opacity-35 shrink-0"
            style={{
              background: 'var(--paper-card)',
              color: 'var(--ink-main)',
              borderColor: 'var(--paper-line)',
            }}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={isSaving || draftHistoryFuture.length === 0}
            onClick={redoBuildDraft}
            aria-label="Làm lại"
            title="Làm lại (Ctrl+Y)"
            className="game-btn flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border-2 px-2 text-[11px] font-extrabold disabled:opacity-35 shrink-0"
            style={{
              background: 'var(--paper-card)',
              color: 'var(--ink-main)',
              borderColor: 'var(--paper-line)',
            }}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          {canRotateTarget && (
            <button
              type="button"
              disabled={isSaving}
              onClick={rotateBuildTarget}
              className="game-btn flex min-h-[36px] items-center gap-1 rounded-xl border-2 px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap shrink-0 disabled:opacity-45"
              style={{
                background: 'var(--paper-card)',
                color: 'var(--ink-main)',
                borderColor: 'var(--gold)',
              }}
              title="Phím tắt R: Xoay 90°"
            >
              <RotateCw className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--gold-deep)' }} />
              <span>Xoay</span>
            </button>
          )}

          {selectedPlacedSpec && (
            <button
              type="button"
              disabled={isSaving}
              onClick={storeSelectedItem}
              className="game-btn flex min-h-[36px] items-center gap-1 rounded-xl border-2 px-2.5 py-1 text-[11px] font-extrabold text-white whitespace-nowrap shrink-0 disabled:opacity-45"
              style={{ background: 'var(--wax)', borderColor: 'var(--wood-border)' }}
              title={`Phím tắt X: Cất ${selectedPlacedSpec.name} vào kho`}
            >
              <Archive className="h-3.5 w-3.5 shrink-0" />
              <span>Cất kho</span>
            </button>
          )}

          <button
            type="button"
            onClick={cycleWallViewMode}
            className="game-btn flex min-h-[36px] items-center gap-1 rounded-xl border-2 px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap shrink-0"
            style={{
              background: 'var(--paper-card)',
              color: 'var(--ink-main)',
              borderColor: 'var(--gold)',
            }}
            title="Chế độ hiển thị tường (Tự làm mờ mặt trước / Hiện rõ / Làm mờ hết)"
          >
            <Eye className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--gold-deep)' }} />
            <span>
              Tường:{' '}
              {wallViewMode === 'cutaway'
                ? 'Tự mờ'
                : wallViewMode === 'full'
                  ? 'Rõ'
                  : 'Mờ hết'}
            </span>
          </button>

          {(() => {
            const nextTier = BISTRO_EXPANSION_TIERS[draftTargetExpansionLevel + 1];
            if (!nextTier) return null;
            const canAfford = commitPlan.projectedBalanceVnd >= nextTier.costVnd;
            const meetsLevel = restaurant.level >= nextTier.requiredLevel;
            return (
              <button
                type="button"
                disabled={isSaving || !canAfford || !meetsLevel}
                onClick={() => stageExpandFloor()}
                className="game-btn flex min-h-[36px] items-center gap-1 rounded-xl border-2 px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap shrink-0 disabled:opacity-45"
                style={{
                  background: 'var(--paper-card)',
                  color: 'var(--ink-main)',
                  borderColor: 'var(--gold)',
                }}
                title={`Xem trước mở rộng lên ${nextTier.width}×${nextTier.height}m trong nháp (Yêu cầu Lv.${nextTier.requiredLevel} & ${formatVnd(nextTier.costVnd)} khi Lưu)`}
              >
                <Maximize2 className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ceramic)' }} />
                <span>
                  Mở rộng {nextTier.width}×{nextTier.height} ({formatVndCompact(nextTier.costVnd)})
                </span>
              </button>
            );
          })()}

          {commitPlan.lineItems.length > 0 && (
            <button
              type="button"
              onClick={() => setBillOpen((v) => !v)}
              className="game-btn flex min-h-[36px] items-center gap-1 rounded-xl border-2 px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap shrink-0"
              style={{
                background: billOpen ? 'var(--gold)' : 'var(--hud-pill-bg)',
                color: billOpen ? 'var(--gold-text)' : 'var(--hud-pill-text)',
                borderColor: 'var(--gold)',
              }}
              title="Xem chi tiết hóa đơn mua thêm / bán hoàn 65% trước khi Lưu"
            >
              <Receipt className="h-3.5 w-3.5 shrink-0" />
              <span className="font-num">Hóa đơn ({commitPlan.lineItems.length})</span>
            </button>
          )}

          <button
            type="button"
            disabled={isSaving || !readiness.validation.valid || commitPlan.projectedBalanceVnd < 0}
            onClick={() => void saveDraftLayoutToServer()}
            className="game-btn flex min-h-[36px] items-center gap-1 rounded-xl border-2 px-3 py-1 text-[11px] font-extrabold text-white disabled:opacity-40 whitespace-nowrap shrink-0"
            style={{
              background: 'var(--herb)',
              borderColor: 'var(--wood-border)',
            }}
            title="Gửi bản thiết kế lên server kiểm tra & lưu (tự mở lại quán nếu đủ điều kiện)"
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="font-num">
              {isSaving
                ? 'Đang lưu...'
                : commitPlan.netDeltaVnd === 0
                  ? isDirty
                    ? 'Lưu (0đ)'
                    : 'Lưu'
                  : commitPlan.netDeltaVnd > 0
                    ? `Lưu (+${formatVndCompact(commitPlan.netDeltaVnd)})`
                    : `Lưu (-${formatVndCompact(Math.abs(commitPlan.netDeltaVnd))})`}
            </span>
          </button>

          {buildExitConfirmOpen && isDirty ? (
            <div
              className="flex min-h-[36px] items-center gap-1 rounded-xl border-2 px-2 py-0.5 text-[11px] font-extrabold shrink-0"
              style={{
                background: 'var(--hud-pill-bg)',
                color: 'var(--hud-pill-text)',
                borderColor: 'var(--wax)',
              }}
            >
              <span className="whitespace-nowrap">Hủy nháp?</span>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  setHoveredTooltip(null);
                  setBillOpen(false);
                  exitBuildMode();
                }}
                className="rounded-lg px-2 py-0.5 text-white hover:brightness-110"
                style={{ background: 'var(--wax)' }}
              >
                Bỏ
              </button>
              <button
                type="button"
                onClick={() => setBuildExitConfirmOpen(false)}
                className="rounded-lg bg-white/15 px-2 py-0.5 hover:bg-white/25"
              >
                Giữ
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                setHoveredTooltip(null);
                setBillOpen(false);
                if (isDirty) {
                  setBuildExitConfirmOpen(true);
                } else {
                  exitBuildMode();
                }
              }}
              className="game-btn flex min-h-[36px] items-center gap-1 rounded-xl border-2 px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap shrink-0 disabled:opacity-40"
              style={{
                background: 'var(--wood-dark)',
                color: '#fff',
                borderColor: 'var(--hud-pill-border)',
              }}
            >
              <X className="h-3.5 w-3.5 shrink-0" />
              <span>Đóng</span>
            </button>
          )}
        </div>

        {/* Bill Summary Popover (expandable on demand) */}
        {billOpen && commitPlan.lineItems.length > 0 && (
          <div className="pointer-events-auto folio-shell w-full max-w-md rounded-2xl p-1 shadow-2xl">
            <div className="folio-page rounded-xl p-2.5 space-y-2 text-[11px]">
              <div
                className="flex items-center justify-between border-b pb-1"
                style={{ borderColor: 'var(--paper-line)' }}
              >
                <span className="font-display font-extrabold">🧾 Hóa đơn dự kiến khi Lưu</span>
                <button
                  type="button"
                  onClick={() => setBillOpen(false)}
                  className="rounded p-0.5 hover:bg-black/10"
                  aria-label="Đóng hóa đơn"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                {commitPlan.lineItems.map((line) => (
                  <div key={`${line.kind}-${line.id}`} className="flex items-center justify-between gap-2">
                    <span className="truncate font-bold" style={{ color: 'var(--ink-main)' }}>
                      {line.kind === 'sell' ? '💰 Bán ' : line.kind === 'expand' ? '🏗️ ' : '🛒 Mua '}
                      {line.name}
                      {line.kind !== 'expand' ? ` ×${line.qty}` : ''}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className="font-num font-extrabold"
                        style={{ color: line.kind === 'sell' ? 'var(--herb)' : 'var(--wax)' }}
                      >
                        {line.kind === 'sell' ? `+${formatVnd(line.totalVnd)}` : `-${formatVnd(line.totalVnd)}`}
                      </span>
                      {line.kind === 'sell' && (
                        <button
                          type="button"
                          onClick={() => unstageSellAsset(line.id)}
                          className="rounded border px-1.5 py-0.5 text-[9px] font-extrabold hover:brightness-95"
                          style={{
                            borderColor: 'var(--paper-line)',
                            background: 'var(--paper-card)',
                            color: 'var(--ink-main)',
                          }}
                        >
                          Hoàn tác
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div
                className="border-t pt-1.5 flex items-center justify-between font-num text-[11px] font-extrabold"
                style={{ borderColor: 'var(--paper-line)' }}
              >
                <span>Ví: {formatVnd(gardenState.balanceVnd)}</span>
                <span
                  style={{
                    color: commitPlan.projectedBalanceVnd < 0 ? 'var(--wax)' : 'var(--herb)',
                  }}
                >
                  Sau lưu: {formatVnd(commitPlan.projectedBalanceVnd)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Server Save Reject Errors / BFS Collision Errors / Balance Shortage */}
        {buildSaveErrors.length > 0 ? (
          <div
            className="pointer-events-auto flex items-center gap-2 rounded-xl border-2 px-3 py-1 text-[11px] font-bold text-white shadow-lg max-w-xl"
            style={{ background: 'var(--wax)', borderColor: 'var(--wood-border)' }}
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {buildSaveErrors[0]}
              {buildSaveErrors.length > 1 ? ` (+${buildSaveErrors.length - 1} lỗi)` : ''}
            </span>
            <button
              type="button"
              onClick={clearBuildSaveErrors}
              aria-label="Ẩn thông báo lỗi"
              className="rounded bg-black/20 p-0.5 hover:bg-black/35 shrink-0"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ) : !readiness.validation.valid ? (
          <div
            className="pointer-events-auto flex items-center gap-2 rounded-xl border-2 px-3 py-1 text-[11px] font-bold text-white shadow-lg"
            style={{ background: 'var(--wax)', borderColor: 'var(--wood-border)' }}
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>{readiness.validation.errors[0]}</span>
          </div>
        ) : commitPlan.projectedBalanceVnd < 0 ? (
          <div
            className="pointer-events-auto flex items-center gap-2 rounded-xl border-2 px-3 py-1 text-[11px] font-bold text-white shadow-lg"
            style={{ background: 'var(--wax)', borderColor: 'var(--wood-border)' }}
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              Thiếu {formatVnd(Math.abs(commitPlan.projectedBalanceVnd))} để hoàn tất bản nháp (hãy cất bớt hoặc bán đồ).
            </span>
          </div>
        ) : null}

        {/* Unified Construction Catalog Strip */}
        <div className="pointer-events-auto folio-shell w-full max-w-5xl rounded-2xl p-1">
          <div className="folio-page rounded-xl p-1.5 space-y-1.5">
            <div
              className="flex items-center justify-between gap-2 border-b pb-1"
              style={{ borderColor: 'var(--paper-line)' }}
            >
              <div className="no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto">
                {BUILD_TABS.map((t) => {
                  const isInv = t.id === 'inventory';
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setHoveredTooltip(null);
                        setTab(t.id);
                      }}
                      className="flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-extrabold whitespace-nowrap shrink-0"
                      style={{
                        background:
                          tab === t.id
                            ? isInv
                              ? 'var(--ceramic)'
                              : 'var(--gold)'
                            : 'var(--paper-card)',
                        color:
                          tab === t.id
                            ? isInv
                              ? '#fff'
                              : 'var(--gold-text)'
                            : 'var(--ink-main)',
                        borderColor: 'var(--paper-line)',
                      }}
                    >
                      {isInv && <Package className="h-3 w-3 shrink-0" />}
                      <span>
                        {t.label}
                        {isInv && warehouseTotalCount > 0 ? ` (${warehouseTotalCount})` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="hidden xl:block shrink-0 text-[10px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                {selectedBuildTarget
                  ? 'Chạm để đặt · R xoay · Esc hủy'
                  : tab === 'inventory'
                    ? 'Đặt từ kho (0đ) · Bán hoàn 65%'
                    : 'Chạm chọn đặt · Hover xem thông số'}
              </div>
            </div>

            <div className="flex items-stretch gap-1">
              <button
                type="button"
                disabled={!scrollBounds.left}
                onClick={() => scrollStripBy(-300)}
                aria-label="Cuộn danh sách sang trái"
                className="flex w-6 shrink-0 items-center justify-center rounded-lg border transition disabled:opacity-25 hover:brightness-105 active:scale-95"
                style={{
                  background: 'var(--paper-card)',
                  color: 'var(--ink-main)',
                  borderColor: 'var(--paper-line)',
                }}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <div
                ref={carouselRef}
                onScroll={() => {
                  setHoveredTooltip(null);
                  updateScrollBounds();
                }}
                onWheel={(e) => {
                  const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
                  if (delta !== 0) {
                    setHoveredTooltip(null);
                    e.currentTarget.scrollLeft += delta;
                  }
                }}
                className="no-scrollbar flex flex-1 items-stretch gap-1.5 overflow-x-auto px-0.5 py-0.5 touch-pan-x"
              >
              {tab === 'structure' &&
                WALL_EDGE_CATALOG.map((wall) => {
                  const owned = baselineOwnedAssets[wall.id] ?? 0;
                  const placed = commitPlan.placedById[wall.id] ?? 0;
                  const avail = commitPlan.warehouseAvailableById[wall.id] ?? 0;
                  const toBuy = commitPlan.toBuyById[wall.id] ?? 0;
                  const stagedSell = draftPendingSales[wall.id] ?? 0;
                  const canBuy =
                    avail > 0 || stagedSell > 0 || commitPlan.projectedBalanceVnd >= wall.priceVnd;
                  const isSelectedEdge =
                    selectedBuildTarget?.kind === 'wall_edge' &&
                    selectedBuildTarget.mode !== 'warehouse' &&
                    selectedBuildTarget.wallAssetId === wall.id;
                  const resalePrice = Math.round(wall.priceVnd * RESALE_REFUND_RATIO);

                  return (
                    <button
                      key={wall.id}
                      type="button"
                      onClick={() =>
                        setSelectedBuildTarget({
                          kind: 'wall_edge',
                          wallAssetId: wall.id,
                          mode: 'buy',
                        })
                      }
                      onMouseEnter={(e) => {
                        const { centerX, topY } = computeClampedAnchor(e.currentTarget, dockRef.current);
                        setHoveredTooltip({
                          kind: 'wall_edge',
                          wall,
                          owned,
                          placed,
                          avail,
                          resalePrice,
                          centerX,
                          topY,
                        });
                      }}
                      onMouseLeave={() =>
                        setHoveredTooltip((curr) =>
                          curr?.kind === 'wall_edge' && curr.wall.id === wall.id ? null : curr,
                        )
                      }
                      className="paper-card w-[138px] h-[132px] shrink-0 rounded-xl p-1.5 flex flex-col justify-between text-left cursor-pointer transition hover:brightness-[1.04] active:scale-[0.98]"
                      style={cardHighlightStyle(isSelectedEdge)}
                    >
                      <div
                        className="relative flex h-14 w-full shrink-0 items-center justify-center rounded-lg border"
                        style={{
                          background: 'rgba(120, 53, 15, 0.08)',
                          borderColor: 'var(--paper-line)',
                        }}
                      >
                        <WallEdgeItemAvatar wall={wall} />
                        <span
                          className="absolute left-1 top-1 rounded px-1 py-0.5 text-[8px] font-extrabold uppercase tracking-wide"
                          style={{
                            background: 'rgba(14, 116, 144, 0.16)',
                            color: '#0e7490',
                          }}
                        >
                          Mép 1m
                        </span>
                        {isSelectedEdge && (
                          <span
                            className="absolute right-1 top-1 rounded px-1 py-0.5 text-[8px] font-extrabold shadow"
                            style={{ background: 'var(--gold)', color: 'var(--gold-text)' }}
                          >
                            Vẽ
                          </span>
                        )}
                      </div>

                      <div
                        className="font-display text-[11px] font-extrabold leading-[13px] line-clamp-2 h-[26px] overflow-hidden"
                        style={{ color: 'var(--ink-main)' }}
                      >
                        {wall.name}
                      </div>

                      <div
                        className="flex h-7 w-full shrink-0 items-center justify-between gap-1 rounded-lg border px-1.5"
                        style={{
                          background: 'var(--paper-bg)',
                          borderColor: 'var(--paper-line)',
                        }}
                      >
                        <span
                          className="font-num text-[10.5px] font-extrabold truncate"
                          style={{
                            color:
                              avail > 0 || stagedSell > 0
                                ? 'var(--herb)'
                                : canBuy
                                  ? 'var(--gold-deep)'
                                  : 'var(--wax)',
                          }}
                        >
                          {avail > 0
                            ? '0đ (Kho)'
                            : stagedSell > 0
                              ? 'Hoàn kho 0đ'
                              : formatVnd(wall.priceVnd)}
                        </span>
                        <span
                          className="font-num text-[9.5px] font-bold shrink-0"
                          style={{
                            color:
                              avail > 0
                                ? 'var(--herb)'
                                : toBuy > 0
                                  ? 'var(--ceramic)'
                                  : 'var(--ink-muted)',
                          }}
                        >
                          {avail > 0 ? `Kho ${avail}` : toBuy > 0 ? `+${toBuy} mua` : 'SL 0'}
                        </span>
                      </div>
                    </button>
                  );
                })}

              {tab !== 'surfaces' &&
                tab !== 'inventory' &&
                BUILD_CATALOG.filter((item) => item.tab === tab).map((item) => {
                  const owned = baselineOwnedAssets[item.id] ?? 0;
                  const placed = commitPlan.placedById[item.id] ?? 0;
                  const avail = commitPlan.warehouseAvailableById[item.id] ?? 0;
                  const toBuy = commitPlan.toBuyById[item.id] ?? 0;
                  const stagedSell = draftPendingSales[item.id] ?? 0;
                  const canBuy =
                    avail > 0 || stagedSell > 0 || commitPlan.projectedBalanceVnd >= item.priceVnd;
                  const isSelectedBuy =
                    selectedBuildTarget?.kind === 'new_asset' &&
                    selectedBuildTarget.mode === 'buy' &&
                    selectedBuildTarget.assetId === item.id;
                  const resalePrice = Math.round(item.priceVnd * RESALE_REFUND_RATIO);

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        setSelectedBuildTarget({
                          kind: 'new_asset',
                          assetId: item.id,
                          mode: 'buy',
                        })
                      }
                      onMouseEnter={(e) => {
                        const { centerX, topY } = computeClampedAnchor(e.currentTarget, dockRef.current);
                        setHoveredTooltip({
                          kind: 'asset',
                          item,
                          owned,
                          placed,
                          avail,
                          resalePrice,
                          centerX,
                          topY,
                        });
                      }}
                      onMouseLeave={() =>
                        setHoveredTooltip((curr) =>
                          curr?.kind === 'asset' && curr.item.id === item.id ? null : curr,
                        )
                      }
                      className="paper-card w-[138px] h-[132px] shrink-0 rounded-xl p-1.5 flex flex-col justify-between text-left cursor-pointer transition hover:brightness-[1.04] active:scale-[0.98]"
                      style={cardHighlightStyle(isSelectedBuy)}
                    >
                      {/* 1. Avatar 3D model */}
                      <div
                        className="relative flex h-14 w-full shrink-0 items-center justify-center rounded-lg border"
                        style={{
                          background: 'rgba(120, 53, 15, 0.08)',
                          borderColor: 'var(--paper-line)',
                        }}
                      >
                        <BuildItemAvatar item={item} />
                        {isSelectedBuy && (
                          <span
                            className="absolute left-1 top-1 rounded px-1 py-0.5 text-[8px] font-extrabold shadow"
                            style={{ background: 'var(--gold)', color: 'var(--gold-text)' }}
                          >
                            Đang đặt
                          </span>
                        )}
                      </div>

                      {/* 2. Tên sản phẩm */}
                      <div
                        className="font-display text-[11px] font-extrabold leading-[13px] line-clamp-2 h-[26px] overflow-hidden"
                        style={{ color: 'var(--ink-main)' }}
                      >
                        {item.name}
                      </div>

                      {/* 3. Giá & Số lượng */}
                      <div
                        className="flex h-7 w-full shrink-0 items-center justify-between gap-1 rounded-lg border px-1.5"
                        style={{
                          background: 'var(--paper-bg)',
                          borderColor: 'var(--paper-line)',
                        }}
                      >
                        <span
                          className="font-num text-[10.5px] font-extrabold truncate"
                          style={{
                            color:
                              avail > 0 || stagedSell > 0
                                ? 'var(--herb)'
                                : canBuy
                                  ? 'var(--gold-deep)'
                                  : 'var(--wax)',
                          }}
                        >
                          {avail > 0
                            ? '0đ (Kho)'
                            : stagedSell > 0
                              ? 'Hoàn kho 0đ'
                              : formatVnd(item.priceVnd)}
                        </span>
                        <span
                          className="font-num text-[9.5px] font-bold shrink-0"
                          style={{
                            color:
                              avail > 0
                                ? 'var(--herb)'
                                : toBuy > 0
                                  ? 'var(--ceramic)'
                                  : 'var(--ink-muted)',
                          }}
                        >
                          {avail > 0 ? `Kho ${avail}` : toBuy > 0 ? `+${toBuy} mua` : 'SL 0'}
                        </span>
                      </div>
                    </button>
                  );
                })}

              {tab === 'surfaces' &&
                SURFACE_CATALOG.map((surf) => {
                  const owned = baselineOwnedAssets[surf.id] ?? 0;
                  const placed = commitPlan.placedById[surf.id] ?? 0;
                  const avail = commitPlan.warehouseAvailableById[surf.id] ?? 0;
                  const toBuy = commitPlan.toBuyById[surf.id] ?? 0;
                  const stagedSell = draftPendingSales[surf.id] ?? 0;
                  const canBuy =
                    avail > 0 || stagedSell > 0 || commitPlan.projectedBalanceVnd >= surf.priceVnd;
                  const isWall = surf.slot === 'wallStyle';
                  const resalePrice = Math.round(surf.priceVnd * RESALE_REFUND_RATIO);
                  const isSelectedBuy =
                    selectedBuildTarget?.kind === 'surface_unit' &&
                    selectedBuildTarget.mode === 'buy' &&
                    selectedBuildTarget.surfaceId === surf.id;

                  return (
                    <button
                      key={surf.id}
                      type="button"
                      onClick={() =>
                        setSelectedBuildTarget({
                          kind: 'surface_unit',
                          surfaceId: surf.id,
                          mode: 'buy',
                        })
                      }
                      onMouseEnter={(e) => {
                        const { centerX, topY } = computeClampedAnchor(e.currentTarget, dockRef.current);
                        setHoveredTooltip({
                          kind: 'surface',
                          surf,
                          owned,
                          placed,
                          avail,
                          resalePrice,
                          centerX,
                          topY,
                        });
                      }}
                      onMouseLeave={() =>
                        setHoveredTooltip((curr) =>
                          curr?.kind === 'surface' && curr.surf.id === surf.id ? null : curr,
                        )
                      }
                      className="paper-card w-[138px] h-[132px] shrink-0 rounded-xl p-1.5 flex flex-col justify-between text-left cursor-pointer transition hover:brightness-[1.04] active:scale-[0.98]"
                      style={cardHighlightStyle(isSelectedBuy)}
                    >
                      {/* 1. Real 3D Tile / Wallpaper Panel Avatar */}
                      <div
                        className="relative flex h-14 w-full shrink-0 items-center justify-center rounded-lg border"
                        style={{
                          background: 'rgba(120, 53, 15, 0.08)',
                          borderColor: 'var(--paper-line)',
                        }}
                      >
                        <SurfaceItemAvatar surf={surf} />
                        <span
                          className="absolute left-1 top-1 rounded px-1 py-0.5 text-[8px] font-extrabold uppercase tracking-wide"
                          style={{
                            background: isWall ? 'var(--wine-soft)' : 'var(--ceramic-soft)',
                            color: isWall ? 'var(--wine)' : 'var(--ceramic)',
                          }}
                        >
                          {isWall ? 'Tường' : 'Ô 1×1'}
                        </span>
                        {isSelectedBuy && (
                          <span
                            className="absolute right-1 top-1 rounded px-1 py-0.5 text-[8px] font-extrabold shadow"
                            style={{ background: 'var(--gold)', color: 'var(--gold-text)' }}
                          >
                            Đặt
                          </span>
                        )}
                      </div>

                      {/* 2. Tên */}
                      <div
                        className="font-display text-[11px] font-extrabold leading-[13px] line-clamp-2 h-[26px] overflow-hidden"
                        style={{ color: 'var(--ink-main)' }}
                      >
                        {surf.name}
                      </div>

                      {/* 3. Giá & Số lượng */}
                      <div
                        className="flex h-7 w-full shrink-0 items-center justify-between gap-1 rounded-lg border px-1.5"
                        style={{
                          background: 'var(--paper-bg)',
                          borderColor: 'var(--paper-line)',
                        }}
                      >
                        <span
                          className="font-num text-[10.5px] font-extrabold truncate"
                          style={{
                            color:
                              avail > 0 || stagedSell > 0
                                ? 'var(--herb)'
                                : canBuy
                                  ? 'var(--gold-deep)'
                                  : 'var(--wax)',
                          }}
                        >
                          {avail > 0
                            ? '0đ (Kho)'
                            : stagedSell > 0
                              ? 'Hoàn kho 0đ'
                              : formatVnd(surf.priceVnd)}
                        </span>
                        <span
                          className="font-num text-[9.5px] font-bold shrink-0"
                          style={{
                            color:
                              avail > 0
                                ? 'var(--herb)'
                                : toBuy > 0
                                  ? 'var(--ceramic)'
                                  : 'var(--ink-muted)',
                          }}
                        >
                          {avail > 0 ? `Kho ${avail}` : toBuy > 0 ? `+${toBuy} mua` : 'SL 0'}
                        </span>
                      </div>
                    </button>
                  );
                })}

              {tab === 'inventory' &&
                (warehouseEntries.length === 0 ? (
                  <div
                    className="flex h-[132px] w-full items-center justify-center text-xs font-bold"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    Kho đang trống · Dùng “Cất kho” (phím X) trên vật thể để cất vào đây hoặc bán hoàn 65%.
                  </div>
                ) : (
                  warehouseEntries.map((entry) => {
                    const id =
                      entry.kind === 'asset'
                        ? entry.item.id
                        : entry.kind === 'surface'
                          ? entry.surf.id
                          : entry.wall.id;
                    const name =
                      entry.kind === 'asset'
                        ? entry.item.name
                        : entry.kind === 'surface'
                          ? entry.surf.name
                          : entry.wall.name;
                    const priceVnd =
                      entry.kind === 'asset'
                        ? entry.item.priceVnd
                        : entry.kind === 'surface'
                          ? entry.surf.priceVnd
                          : entry.wall.priceVnd;
                    const resalePrice = Math.round(priceVnd * RESALE_REFUND_RATIO);
                    const isSelectedWarehouse =
                      (entry.kind === 'asset' &&
                        selectedBuildTarget?.kind === 'new_asset' &&
                        selectedBuildTarget.mode !== 'buy' &&
                        selectedBuildTarget.assetId === id) ||
                      (entry.kind === 'surface' &&
                        selectedBuildTarget?.kind === 'surface_unit' &&
                        selectedBuildTarget.mode === 'warehouse' &&
                        selectedBuildTarget.surfaceId === id) ||
                      (entry.kind === 'wall_edge' &&
                        selectedBuildTarget?.kind === 'wall_edge' &&
                        selectedBuildTarget.mode === 'warehouse' &&
                        selectedBuildTarget.wallAssetId === id);

                    return (
                      <div
                        key={`inv-${id}`}
                        onMouseEnter={(e) => {
                          const { centerX, topY } = computeClampedAnchor(e.currentTarget, dockRef.current);
                          if (entry.kind === 'asset') {
                            setHoveredTooltip({
                              kind: 'asset',
                              item: entry.item,
                              owned: entry.owned,
                              placed: entry.placed,
                              avail: entry.avail,
                              resalePrice,
                              centerX,
                              topY,
                            });
                          } else if (entry.kind === 'surface') {
                            setHoveredTooltip({
                              kind: 'surface',
                              surf: entry.surf,
                              owned: entry.owned,
                              placed: entry.placed,
                              avail: entry.avail,
                              resalePrice,
                              centerX,
                              topY,
                            });
                          } else {
                            setHoveredTooltip({
                              kind: 'wall_edge',
                              wall: entry.wall,
                              owned: entry.owned,
                              placed: entry.placed,
                              avail: entry.avail,
                              resalePrice,
                              centerX,
                              topY,
                            });
                          }
                        }}
                        onMouseLeave={() =>
                          setHoveredTooltip((curr) =>
                            curr &&
                            ((curr.kind === 'asset' && curr.item.id === id) ||
                              (curr.kind === 'surface' && curr.surf.id === id) ||
                              (curr.kind === 'wall_edge' && curr.wall.id === id))
                              ? null
                              : curr,
                          )
                        }
                        className="paper-card w-[138px] h-[132px] shrink-0 rounded-xl p-1.5 flex flex-col justify-between gap-1 transition hover:brightness-[1.03]"
                        style={cardHighlightStyle(isSelectedWarehouse)}
                      >
                        {/* Click card region to place directly from warehouse (0đ, no Đặt button needed) */}
                        <button
                          type="button"
                          disabled={entry.avail <= 0}
                          onClick={() =>
                            setSelectedBuildTarget(
                              entry.kind === 'asset'
                                ? { kind: 'new_asset', assetId: id, mode: 'warehouse' }
                                : entry.kind === 'surface'
                                  ? { kind: 'surface_unit', surfaceId: id, mode: 'warehouse' }
                                  : { kind: 'wall_edge', wallAssetId: id, mode: 'warehouse' },
                            )
                          }
                          className="flex flex-1 flex-col justify-between gap-1 text-left cursor-pointer min-h-0 disabled:opacity-65"
                        >
                          <div
                            className="relative flex h-12 w-full shrink-0 items-center justify-center rounded-lg border"
                            style={{
                              background: 'rgba(120, 53, 15, 0.08)',
                              borderColor: 'var(--paper-line)',
                            }}
                          >
                            {entry.kind === 'asset' ? (
                              <BuildItemAvatar item={entry.item} />
                            ) : entry.kind === 'surface' ? (
                              <SurfaceItemAvatar surf={entry.surf} />
                            ) : (
                              <WallEdgeItemAvatar wall={entry.wall} />
                            )}
                            {entry.avail > 0 && (
                              <span
                                className="font-num absolute right-1 top-1 rounded-full px-1.5 py-0.2 text-[9px] font-extrabold text-white shadow"
                                style={{ background: 'var(--ceramic)' }}
                              >
                                ×{entry.avail}
                              </span>
                            )}
                            {entry.stagedSell > 0 && (
                              <span
                                className="font-num absolute left-1 top-1 rounded-full px-1.5 py-0.2 text-[9px] font-extrabold text-white shadow"
                                style={{ background: 'var(--wax)' }}
                              >
                                Bán ×{entry.stagedSell}
                              </span>
                            )}
                          </div>

                          <div
                            className="font-display text-[11px] font-extrabold leading-[13px] line-clamp-1 overflow-hidden"
                            style={{ color: 'var(--ink-main)' }}
                          >
                            {name}
                          </div>
                        </button>

                        {/* Warehouse Staged Sell / Undo controls */}
                        {entry.stagedSell > 0 && entry.avail > 0 ? (
                          <div className="flex h-6 w-full shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={(e) => {
                                e.stopPropagation();
                                stageSellAsset(id);
                              }}
                              className="flex h-full flex-1 items-center justify-center gap-0.5 rounded-lg border text-[9.5px] font-extrabold text-white disabled:opacity-40"
                              style={{ background: 'var(--wax)', borderColor: 'var(--wood-border)' }}
                              title={`Bán thêm 1 (${formatVnd(resalePrice)})`}
                            >
                              <Coins className="h-2.5 w-2.5 shrink-0" />
                              <span>+1</span>
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={(e) => {
                                e.stopPropagation();
                                unstageSellAsset(id);
                              }}
                              className="flex h-full flex-1 items-center justify-center rounded-lg border text-[9.5px] font-extrabold disabled:opacity-40"
                              style={{
                                background: 'var(--paper-card)',
                                color: 'var(--ink-main)',
                                borderColor: 'var(--paper-line)',
                              }}
                              title="Hủy bán 1 món này"
                            >
                              Hủy ({entry.stagedSell})
                            </button>
                          </div>
                        ) : entry.stagedSell > 0 ? (
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={(e) => {
                              e.stopPropagation();
                              unstageSellAsset(id);
                            }}
                            className="flex h-6 w-full shrink-0 items-center justify-center gap-1 rounded-lg border text-[10px] font-extrabold disabled:opacity-40"
                            style={{
                              background: 'var(--paper-card)',
                              color: 'var(--ink-main)',
                              borderColor: 'var(--paper-line)',
                            }}
                          >
                            <span>Hoàn tác bán ({entry.stagedSell})</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isSaving || entry.avail <= 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              stageSellAsset(id);
                            }}
                            className="flex h-6 w-full shrink-0 items-center justify-center gap-1 rounded-lg border text-[10px] font-extrabold text-white disabled:opacity-40"
                            style={{ background: 'var(--wax)', borderColor: 'var(--wood-border)' }}
                          >
                            <Coins className="h-3 w-3 shrink-0" />
                            <span className="truncate">Bán +{formatVnd(resalePrice)}</span>
                          </button>
                        )}
                      </div>
                    );
                  })
                ))}
              </div>

              <button
                type="button"
                disabled={!scrollBounds.right}
                onClick={() => scrollStripBy(300)}
                aria-label="Cuộn danh sách sang phải"
                className="flex w-6 shrink-0 items-center justify-center rounded-lg border transition disabled:opacity-25 hover:brightness-105 active:scale-95"
                style={{
                  background: 'var(--paper-card)',
                  color: 'var(--ink-main)',
                  borderColor: 'var(--paper-line)',
                }}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Hover Product Detail Tooltip (anchored cleanly above the entire bottom dock) */}
      {hoveredTooltip && (
        <div
          className="pointer-events-none fixed z-40 w-60 -translate-x-1/2 rounded-xl border-2 p-2 shadow-2xl space-y-1"
          style={{
            left: hoveredTooltip.centerX,
            bottom:
              (typeof window !== 'undefined' ? window.innerHeight : 800) -
              hoveredTooltip.topY +
              8,
            background: 'var(--hud-pill-bg)',
            color: 'var(--hud-pill-text)',
            borderColor: 'var(--gold)',
          }}
        >
          {hoveredTooltip.kind === 'asset' ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="font-display text-xs font-extrabold leading-snug text-amber-100">
                  {hoveredTooltip.item.name}
                </div>
                <span className="font-num shrink-0 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                  {hoveredTooltip.item.width}×{hoveredTooltip.item.depth}m
                </span>
              </div>
              <p className="text-[11px] leading-snug text-amber-50/85">
                {hoveredTooltip.item.description}
              </p>
              <div className="flex flex-wrap gap-1 pt-0.5 text-[10px] font-bold">
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-200">
                  ✨ +{hoveredTooltip.item.ambiencePoints} Amb
                </span>
                {typeof hoveredTooltip.item.workSlots === 'number' && (
                  <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-sky-200">
                    ⚙️ {hoveredTooltip.item.workSlots} slot
                  </span>
                )}
                {typeof hoveredTooltip.item.capacityKg === 'number' && (
                  <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-cyan-200">
                    🧊 +{hoveredTooltip.item.capacityKg} kg
                  </span>
                )}
                {hoveredTooltip.item.speedBonus && hoveredTooltip.item.speedBonus > 1 && (
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-200">
                    ⚡ {Math.round(hoveredTooltip.item.speedBonus * 100)}% tốc độ
                  </span>
                )}
                {hoveredTooltip.item.blocksKitchenSmoke && (
                  <span className="rounded bg-teal-500/20 px-1.5 py-0.5 text-teal-200">
                    💨 Chắn mùi bếp
                  </span>
                )}
                {hoveredTooltip.item.auraEffect && (
                  <span className="rounded bg-violet-500/25 px-1.5 py-0.5 text-violet-200">
                    {hoveredTooltip.item.auraEffect.label}
                  </span>
                )}
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-amber-100/90">
                  {hoveredTooltip.item.walkable ? '🚶 Đi xuyên' : '🧱 Đặt sàn'}
                </span>
              </div>
              <div className="border-t border-white/15 pt-1 flex items-center justify-between text-[10px] text-amber-100/80 font-num">
                <span>
                  Tồn kho {hoveredTooltip.avail} · Đặt {hoveredTooltip.placed}
                </span>
                <span>Bán hoàn 65%: +{formatVnd(hoveredTooltip.resalePrice)}</span>
              </div>
            </>
          ) : hoveredTooltip.kind === 'surface' ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="font-display text-xs font-extrabold leading-snug text-amber-100">
                  {hoveredTooltip.surf.name}
                </div>
                <span className="font-num shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                  ✨ +{hoveredTooltip.surf.ambiencePoints} Amb
                </span>
              </div>
              <p className="text-[11px] leading-snug text-amber-50/85">
                {hoveredTooltip.surf.description}
              </p>
              <div className="flex flex-wrap gap-1 pt-0.5 text-[10px] font-bold">
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-amber-100/90">
                  {hoveredTooltip.surf.slot === 'wallStyle'
                    ? '🧻 Mảng giấy dán tường 1m'
                    : hoveredTooltip.surf.slot === 'kitchenTile'
                      ? '🧱 Viên gạch lát bếp 1×1m'
                      : '🧱 Viên gạch lát sàn 1×1m'}
                </span>
              </div>
              <div className="border-t border-white/15 pt-1 flex items-center justify-between text-[10px] text-amber-100/80 font-num">
                <span>
                  Tồn kho {hoveredTooltip.avail} · Đang lát {hoveredTooltip.placed}
                </span>
                <span>Bán hoàn 65%: +{formatVnd(hoveredTooltip.resalePrice)}</span>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="font-display text-xs font-extrabold leading-snug text-amber-100">
                  {hoveredTooltip.wall.name}
                </div>
                <span className="font-num shrink-0 rounded bg-sky-500/25 px-1.5 py-0.5 text-[10px] font-bold text-sky-200">
                  Mép ô 1m
                </span>
              </div>
              <p className="text-[11px] leading-snug text-amber-50/85">
                {hoveredTooltip.wall.description}
              </p>
              <div className="flex flex-wrap gap-1 pt-0.5 text-[10px] font-bold">
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-200">
                  ✨ +{hoveredTooltip.wall.ambiencePoints} Amb
                </span>
                {hoveredTooltip.wall.blocksKitchenSmoke && (
                  <span className="rounded bg-teal-500/20 px-1.5 py-0.5 text-teal-200">
                    💨 Chắn mùi bếp
                  </span>
                )}
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-amber-100/90">
                  {hoveredTooltip.wall.blocksMovement ? '🧱 Chặn đi qua' : '🚪 Cho đi xuyên'}
                </span>
              </div>
              <div className="border-t border-white/15 pt-1 flex items-center justify-between text-[10px] text-amber-100/80 font-num">
                <span>
                  Tồn kho {hoveredTooltip.avail} · Đang đặt {hoveredTooltip.placed}
                </span>
                <span>Bán hoàn 65%: +{formatVnd(hoveredTooltip.resalePrice)}</span>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
