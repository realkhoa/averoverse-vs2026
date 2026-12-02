import { getRestaurantState, RESTAURANT_DISHES } from '@averoverse-restaurant';
import {
  BUILD_ASSET_BY_ID,
  BUILD_CATALOG,
  DEFAULT_OWNED_SURFACES,
  RESALE_REFUND_RATIO,
  SURFACE_CATALOG,
  computeBistroAmbience,
  evaluateRestaurantReadiness,
  normalizeBistroLayout,
  type BuildCatalogTab,
} from '@averoverse-spatial';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Coins,
  Eye,
  Paintbrush,
  RotateCw,
  Save,
  Sparkles,
  Undo2,
  X,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useBistroStore } from '../store/useBistroStore';
import { formatVnd } from './format';

/**
 * @file bistro-3d/src/hud/BuildModeHud.tsx
 * @brief Unified 3D Construction Studio: appliances, storage, counters, tables, partitions, surfaces,
 *        65% resale, live Open/Close Readiness Checklist, and Anti-Inflation Ambience.
 */

const BUILD_TABS: Array<{ id: BuildCatalogTab | 'surfaces'; label: string }> = [
  { id: 'kitchen', label: 'Bếp & Máy' },
  { id: 'storage', label: 'Kho & Vườn' },
  { id: 'service', label: 'Quầy & POS' },
  { id: 'seating', label: 'Bàn & Ghế' },
  { id: 'structure', label: 'Vách & Sàn' },
  { id: 'decor', label: 'Decor' },
  { id: 'surfaces', label: 'Màu Sàn/Tường' },
];

export function BuildModeHud() {
  const buildMode = useBistroStore((s) => s.buildMode);
  const draftLayout = useBistroStore((s) => s.draftLayout);
  const selectedBuildTarget = useBistroStore((s) => s.selectedBuildTarget);
  const buildRotation = useBistroStore((s) => s.buildRotation);
  const showDebugPaths = useBistroStore((s) => s.showDebugPaths);
  const gardenState = useBistroStore((s) => s.gardenState);
  const actionBusy = useBistroStore((s) => s.actionBusy);
  const exitBuildMode = useBistroStore((s) => s.exitBuildMode);
  const setSelectedBuildTarget = useBistroStore((s) => s.setSelectedBuildTarget);
  const rotateBuildTarget = useBistroStore((s) => s.rotateBuildTarget);
  const storeSelectedItem = useBistroStore((s) => s.storeSelectedItem);
  const resetDraftToDefault = useBistroStore((s) => s.resetDraftToDefault);
  const saveDraftLayoutToServer = useBistroStore((s) => s.saveDraftLayoutToServer);
  const dispatchRestaurantAction = useBistroStore((s) => s.dispatchRestaurantAction);
  const toggleDebugPaths = useBistroStore((s) => s.toggleDebugPaths);

  const [tab, setTab] = useState<BuildCatalogTab | 'surfaces'>('kitchen');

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
  const waiters = restaurant.staffRoster.filter((s) => s.role === 'waiter' && s.assigned).length;

  const readiness = useMemo(
    () =>
      evaluateRestaurantReadiness(activeLayout, {
        activeMenuHasFood: menuKinds.hasFood,
        activeMenuHasDrink: menuKinds.hasDrink,
        assignedChefs: chefs,
        assignedWaiters: waiters,
      }),
    [activeLayout, menuKinds.hasFood, menuKinds.hasDrink, chefs, waiters],
  );

  const ambience = useMemo(
    () => computeBistroAmbience(activeLayout, undefined, readiness.validation.metrics),
    [activeLayout, readiness.validation.metrics],
  );

  const placedCountByAsset = useMemo(() => {
    const map: Record<string, number> = {};
    for (const it of activeLayout.items) {
      map[it.assetId] = (map[it.assetId] ?? 0) + 1;
    }
    return map;
  }, [activeLayout.items]);

  if (!buildMode) return null;

  const ownedAssets = restaurant.ownedAssets ?? {};
  const ownedSurfaces = new Set([
    ...DEFAULT_OWNED_SURFACES,
    ...(restaurant.ownedSurfaces ?? []),
  ]);

  const selectedPlacedSpec =
    selectedBuildTarget?.kind === 'placed_item'
      ? BUILD_ASSET_BY_ID[
          activeLayout.items.find((x) => x.uid === selectedBuildTarget.uid)?.assetId ?? ''
        ]
      : null;

  return (
    <>
      {/* Top-Right Compact Readiness Checklist Card (positioned below TopTelemetryBar without overlap) */}
      <aside className="pointer-events-auto fixed right-3 top-16 z-30 hidden md:block w-64 folio-shell rounded-2xl p-1">
        <div className="folio-page rounded-xl p-2.5 space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between border-b pb-1" style={{ borderColor: 'var(--paper-line)' }}>
            <span className="font-display font-extrabold">
              {readiness.canOpen ? '✅ Đủ điều kiện Mở cửa' : '📋 Điều kiện Mở cửa'}
            </span>
            <span
              className="font-num text-[10px] font-bold"
              style={{ color: readiness.canOpen ? 'var(--herb)' : 'var(--wax)' }}
            >
              {readiness.canOpen ? 'READY' : `Thiếu ${readiness.hardMissingCount}`}
            </span>
          </div>
          <div className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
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
              💨 Ám mùi bếp (-{ambience.smokePenaltyPoints} Amb): Hãy tách bếp xa bàn hoặc đặt Hút mùi / Vách lửng!
            </div>
          )}
        </div>
      </aside>

      {/* Bottom Construction Dock */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2 p-2.5 sm:p-3.5 safe-bottom">
        {/* Action Pill Strip */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 max-w-5xl">
          <div
            className="flex items-center gap-2 rounded-2xl border-2 px-3 py-1.5 text-xs font-extrabold shadow-lg"
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: 'var(--gold)',
            }}
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span className="font-num">
              {ambience.score}/100 ({ambience.tierName})
            </span>
            <span className="opacity-75 font-num text-[10px]">
              {readiness.capacities.tableCount} bàn · {readiness.capacities.fridgeCapacityKg}kg kho ·{' '}
              {readiness.capacities.stoveSlots} slot bếp · Bảo trì {formatVnd(ambience.upkeepPerCycleVnd)}/c
            </span>
          </div>

          <button
            type="button"
            onClick={rotateBuildTarget}
            className="game-btn flex items-center gap-1 rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold"
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: 'var(--hud-pill-border)',
            }}
            title="Nhấn phím R để xoay"
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span>Xoay ({buildRotation}°)</span>
          </button>

          {selectedPlacedSpec && (
            <button
              type="button"
              onClick={storeSelectedItem}
              className="game-btn flex items-center gap-1 rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold text-white"
              style={{ background: 'var(--wax)', borderColor: 'var(--wood-border)' }}
              title="Phím tắt X: Cất vào kho"
            >
              <Archive className="h-3.5 w-3.5" />
              <span>Cất kho ({selectedPlacedSpec.name.split('(')[0].trim()})</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleDebugPaths}
            className="game-btn flex items-center gap-1 rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold"
            style={{
              background: showDebugPaths ? 'var(--ceramic)' : 'var(--hud-pill-bg)',
              color: showDebugPaths ? '#fff' : 'var(--hud-pill-text)',
              borderColor: 'var(--hud-pill-border)',
            }}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>A* Path</span>
          </button>

          <button
            type="button"
            onClick={resetDraftToDefault}
            className="game-btn flex items-center gap-1 rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold"
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: 'var(--hud-pill-border)',
            }}
          >
            <Undo2 className="h-3.5 w-3.5" />
            <span>Mặc định</span>
          </button>

          <button
            type="button"
            disabled={actionBusy || !readiness.validation.valid}
            onClick={() => void saveDraftLayoutToServer(false)}
            className="game-btn flex items-center gap-1 rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold"
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: 'var(--gold)',
            }}
          >
            <Save className="h-3.5 w-3.5" />
            <span>Lưu (Đóng)</span>
          </button>

          <button
            type="button"
            disabled={actionBusy || !readiness.canOpen}
            onClick={() => void saveDraftLayoutToServer(true)}
            className="game-btn flex items-center gap-1 rounded-xl border-2 px-3 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-40"
            style={{ background: 'var(--herb)', borderColor: 'var(--wood-border)' }}
            title={readiness.canOpen ? 'Lưu bố cục và Mở cửa đón khách' : 'Cần đủ Checklist bắt buộc'}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Lưu & Mở Cửa</span>
          </button>

          <button
            type="button"
            onClick={exitBuildMode}
            className="game-btn flex items-center gap-1 rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold"
            style={{
              background: 'var(--wood-dark)',
              color: '#fff',
              borderColor: 'var(--hud-pill-border)',
            }}
          >
            <X className="h-3.5 w-3.5" />
            <span>Đóng</span>
          </button>
        </div>

        {/* BFS Collision Errors */}
        {!readiness.validation.valid && (
          <div
            className="pointer-events-auto flex items-center gap-2 rounded-xl border-2 px-3 py-1.5 text-[11px] font-bold text-white shadow-lg"
            style={{ background: 'var(--wax)', borderColor: 'var(--wood-border)' }}
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{readiness.validation.errors[0]}</span>
          </div>
        )}

        {/* Unified Construction Catalog Strip */}
        <div className="pointer-events-auto folio-shell w-full max-w-5xl rounded-2xl p-1.5">
          <div className="folio-page rounded-xl p-2 space-y-2">
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b pb-1.5"
              style={{ borderColor: 'var(--paper-line)' }}
            >
              <div className="flex flex-wrap items-center gap-1">
                {BUILD_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className="rounded-lg border px-2 py-1 text-[11px] font-extrabold"
                    style={{
                      background: tab === t.id ? 'var(--gold)' : 'var(--paper-card)',
                      color: tab === t.id ? 'var(--gold-text)' : 'var(--ink-main)',
                      borderColor: 'var(--paper-line)',
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="text-[10px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                {selectedBuildTarget
                  ? 'Click lên ô sàn 14×11 để đặt · R xoay · X cất kho'
                  : 'Click thiết bị/bàn trên sàn 3D để di chuyển hoặc cất kho'}
              </div>
            </div>

            <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
              {tab !== 'surfaces' &&
                BUILD_CATALOG.filter((item) => item.tab === tab).map((item) => {
                  const owned = ownedAssets[item.id] ?? 0;
                  const placed = placedCountByAsset[item.id] ?? 0;
                  const avail = Math.max(0, owned - placed);
                  const canBuy = gardenState.balanceVnd >= item.priceVnd;
                  const isSelectedNew =
                    selectedBuildTarget?.kind === 'new_asset' &&
                    selectedBuildTarget.assetId === item.id;
                  const resalePrice = Math.round(item.priceVnd * RESALE_REFUND_RATIO);

                  return (
                    <div
                      key={item.id}
                      className="paper-card w-48 shrink-0 rounded-xl p-2 flex flex-col justify-between gap-1.5"
                      style={{
                        borderColor: isSelectedNew ? 'var(--ceramic)' : 'var(--paper-line)',
                      }}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className="font-display text-[11px] font-extrabold truncate"
                            style={{ color: 'var(--ink-main)' }}
                          >
                            {item.name}
                          </span>
                          <span className="font-num text-[9px] font-bold shrink-0" style={{ color: 'var(--gold-deep)' }}>
                            {item.width}×{item.depth}m
                          </span>
                        </div>
                        <div className="text-[10px] truncate" style={{ color: 'var(--ink-muted)' }}>
                          {item.description}
                        </div>
                        <div className="font-num text-[10px] font-bold mt-0.5" style={{ color: 'var(--gold-deep)' }}>
                          +{item.ambiencePoints} Amb · Có {owned} (Đặt {placed})
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={actionBusy || !canBuy}
                          onClick={() =>
                            void dispatchRestaurantAction({ type: 'buy_asset', assetId: item.id })
                          }
                          className="flex-1 rounded-lg border px-1.5 py-1 text-[10px] font-extrabold text-white disabled:opacity-40"
                          style={{ background: 'var(--gold-deep)', borderColor: 'var(--wood-border)' }}
                        >
                          Mua {formatVnd(item.priceVnd)}
                        </button>
                        {avail > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedBuildTarget({ kind: 'new_asset', assetId: item.id })
                              }
                              className="rounded-lg border px-2 py-1 text-[10px] font-extrabold text-white"
                              style={{ background: 'var(--ceramic)', borderColor: 'var(--wood-border)' }}
                            >
                              Đặt ({avail})
                            </button>
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() =>
                                void dispatchRestaurantAction({ type: 'sell_asset', assetId: item.id })
                              }
                              title={`Bán hoàn 65% (+${formatVnd(resalePrice)})`}
                              className="rounded-lg border px-1.5 py-1 text-[10px] font-extrabold"
                              style={{
                                background: 'var(--paper-card)',
                                color: 'var(--wax)',
                                borderColor: 'var(--paper-line)',
                              }}
                            >
                              <Coins className="h-3 w-3" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}

              {tab === 'surfaces' &&
                SURFACE_CATALOG.map((surf) => {
                  const owned = ownedSurfaces.has(surf.id);
                  const active = activeLayout.surfaces[surf.slot] === surf.id;
                  const canBuy = gardenState.balanceVnd >= surf.priceVnd;
                  return (
                    <div
                      key={surf.id}
                      className="paper-card w-44 shrink-0 rounded-xl p-2 flex flex-col justify-between gap-1.5"
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className="h-6 w-6 rounded border shrink-0"
                          style={{
                            background: `linear-gradient(135deg, ${surf.primaryHex} 50%, ${surf.secondaryHex} 50%)`,
                            borderColor: 'var(--paper-line)',
                          }}
                        />
                        <div className="min-w-0">
                          <div className="text-[11px] font-extrabold truncate" style={{ color: 'var(--ink-main)' }}>
                            {surf.name}
                          </div>
                          <div className="font-num text-[10px]" style={{ color: 'var(--gold-deep)' }}>
                            +{surf.ambiencePoints} Amb
                          </div>
                        </div>
                      </div>
                      {active ? (
                        <div
                          className="flex items-center justify-center gap-1 rounded-lg py-1 text-[10px] font-extrabold"
                          style={{ color: 'var(--herb)', background: 'var(--herb-soft)' }}
                        >
                          <CheckCircle2 className="h-3 w-3" /> Đang dùng
                        </div>
                      ) : owned ? (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            void dispatchRestaurantAction({ type: 'apply_surface', surfaceId: surf.id })
                          }
                          className="flex items-center justify-center gap-1 rounded-lg border py-1 text-[10px] font-extrabold text-white"
                          style={{ background: 'var(--ceramic)', borderColor: 'var(--wood-border)' }}
                        >
                          <Paintbrush className="h-3 w-3" /> Áp dụng
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={actionBusy || !canBuy}
                          onClick={() =>
                            void dispatchRestaurantAction({ type: 'buy_surface', surfaceId: surf.id })
                          }
                          className="rounded-lg border py-1 text-[10px] font-extrabold text-white disabled:opacity-40"
                          style={{ background: 'var(--gold-deep)', borderColor: 'var(--wood-border)' }}
                        >
                          Mua {formatVnd(surf.priceVnd)}
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
