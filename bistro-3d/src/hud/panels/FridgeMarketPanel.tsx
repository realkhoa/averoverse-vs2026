import {
  ALL_RESTAURANT_INGREDIENT_IDS,
  getFridgeUsedCount,
  getRestaurantBaselineSummary,
  getRestaurantIngredientCatalog,
  getRestaurantState,
} from '@averoverse-restaurant';
import { Sprout } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useBistroStore } from '../../store/useBistroStore';
import { formatVnd, getMarketStatusBadge } from '../format';

/**
 * @file bistro-3d/src/hud/panels/FridgeMarketPanel.tsx
 * @brief Fridge capacity gauge, 0đ Farm Bin transfer voucher, Auto-Restock toggle, and live Market price cards.
 */

export function FridgeMarketPanel() {
  const activeGarden = useBistroStore((s) => s.visitingState ?? s.gardenState);
  const visitingOwner = useBistroStore((s) => s.visitingOwner);
  const marketByItem = useBistroStore((s) => s.marketByItem);
  const actionBusy = useBistroStore((s) => s.actionBusy);
  const dispatchRestaurantAction = useBistroStore((s) => s.dispatchRestaurantAction);
  const setActiveDrawer = useBistroStore((s) => s.setActiveDrawer);
  const [onlyMenu, setOnlyMenu] = useState(false);

  const isReadOnly = Boolean(visitingOwner);
  const restaurant = useMemo(
    () => getRestaurantState(activeGarden.restaurant),
    [activeGarden.restaurant],
  );
  const baseline = useMemo(() => getRestaurantBaselineSummary(restaurant), [restaurant]);
  const catalog = useMemo(() => getRestaurantIngredientCatalog(restaurant), [restaurant]);
  const fridgeUsed = useMemo(() => getFridgeUsedCount(restaurant.fridge), [restaurant.fridge]);
  const cookableBinItems = useMemo(
    () => activeGarden.shippingBin.filter((it) => ALL_RESTAURANT_INGREDIENT_IDS.has(it.cropId)),
    [activeGarden.shippingBin],
  );
  const filteredCatalog = useMemo(
    () => (onlyMenu ? catalog.filter((e) => e.inActiveMenu) : catalog),
    [catalog, onlyMenu],
  );
  const totalBaselineTarget = useMemo(
    () => catalog.reduce((sum, e) => sum + (e.inActiveMenu ? e.targetQty : 0), 0),
    [catalog],
  );
  const fridgeFull = fridgeUsed >= restaurant.fridgeCapacity;
  const fillPct = Math.min(100, Math.round((fridgeUsed / Math.max(1, restaurant.fridgeCapacity)) * 100));

  return (
    <div className="space-y-3 text-xs">
      {/* Top 2-Card Summary: Farm Voucher + Fridge Gauge */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div
          className="paper-card rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--herb)' }}
        >
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 font-display text-sm font-extrabold" style={{ color: 'var(--herb)' }}>
              <Sprout className="h-4 w-4" />
              <span>Giao Nông Sản Từ Vườn (0 đ)</span>
            </div>
            <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              Shipping Bin hiện có <strong>{cookableBinItems.length}</strong> lô nấu ăn được.
            </div>
          </div>
          <button
            type="button"
            disabled={isReadOnly || actionBusy || cookableBinItems.length === 0}
            onClick={() => void dispatchRestaurantAction({ type: 'transfer_from_garden' })}
            className="game-btn rounded-xl border-2 px-3 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-40"
            style={{ background: 'var(--herb)', borderColor: 'var(--wood-border)' }}
          >
            Chuyển ngay
          </button>
        </div>

        <div className="paper-card rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span>🧊 Dung tích Tủ Lạnh</span>
            <span className="font-num" style={{ color: fridgeFull ? 'var(--wax)' : 'var(--ceramic)' }}>
              {fridgeUsed} / {restaurant.fridgeCapacity} kg
            </span>
          </div>
          <div
            className="h-3 w-full overflow-hidden rounded-full border"
            style={{ background: 'var(--paper-bg)', borderColor: 'var(--paper-line)' }}
          >
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${fillPct}%`,
                background: fridgeFull ? 'var(--wax)' : 'var(--ceramic)',
              }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]" style={{ color: 'var(--ink-muted)' }}>
            <span>
              Baseline:{' '}
              {baseline.settledCycles > 0 || baseline.avgServedPerCycle > 0
                ? `${baseline.avgServedPerCycle} món/cycle`
                : '10 suất/món'}{' '}
              (Mục tiêu {Math.round(totalBaselineTarget * 10) / 10}kg)
            </span>
            {totalBaselineTarget > restaurant.fridgeCapacity && (
              <button
                type="button"
                onClick={() => setActiveDrawer('upgrades')}
                className="font-bold underline"
                style={{ color: 'var(--wax)' }}
              >
                Mở rộng tủ →
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Controls Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2" style={{ borderColor: 'var(--paper-line)' }}>
        <label
          className="paper-card flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1 text-[11px] font-bold"
        >
          <input
            type="checkbox"
            className="accent-amber-600"
            disabled={isReadOnly || actionBusy}
            checked={Boolean(restaurant.autoRestockFromMarket)}
            onChange={() => void dispatchRestaurantAction({ type: 'toggle_auto_restock' })}
          />
          <span>Tự nhập Market khi sắp hết (tính Dư mua)</span>
        </label>

        <button
          type="button"
          onClick={() => setOnlyMenu((v) => !v)}
          className="game-btn rounded-xl border-2 px-3 py-1 text-[11px] font-extrabold"
          style={{
            background: onlyMenu ? 'var(--gold)' : 'var(--paper-card)',
            color: onlyMenu ? 'var(--gold-text)' : 'var(--ink-main)',
            borderColor: 'var(--wood-border)',
          }}
        >
          {onlyMenu ? '✓ Đang lọc: Nguyên liệu Menu' : 'Hiện tất cả nguyên liệu'}
        </button>
      </div>

      {/* Market Ingredient Cards */}
      <div className="space-y-2">
        {filteredCatalog.map((entry) => {
          const mkt = marketByItem[entry.itemId];
          const buyPrice = mkt?.buyPriceVnd ?? 50_000;
          const unitLabel =
            entry.itemId === 'chicken_egg' || entry.itemId === 'duck_egg' ? 'quả' : 'kg';
          const statusStamp = mkt ? getMarketStatusBadge(mkt.status, mkt.floorStreak) : null;

          return (
            <div
              key={entry.itemId}
              className="paper-card rounded-2xl p-2.5 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="min-w-[190px] flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-xs">{mkt?.itemName ?? entry.itemId}</strong>
                  {entry.inActiveMenu && (
                    <span
                      className="rounded px-1.5 py-0.2 text-[9px] font-extrabold"
                      style={{
                        background: 'var(--gold)',
                        color: 'var(--gold-text)',
                      }}
                    >
                      MENU
                    </span>
                  )}
                  {statusStamp && (
                    <span className="wax-stamp" style={{ color: statusStamp.colorVar }}>
                      {statusStamp.label}
                    </span>
                  )}
                </div>
                <div className="text-[10px] truncate max-w-md" style={{ color: 'var(--ink-muted)' }}>
                  {entry.usedByDishes.join(', ')}
                </div>
                <div className="flex flex-wrap items-center gap-3 font-num text-[10px]">
                  <span
                    className="font-bold"
                    style={{ color: entry.isShortage ? 'var(--wax)' : 'var(--herb)' }}
                  >
                    Tồn: {entry.inFridge}
                    {entry.targetQty > 0 ? ` / ${entry.targetQty}` : ''} {unitLabel}
                  </span>
                  {mkt && (
                    <span style={{ color: 'var(--ink-muted)' }}>
                      Dư mua/bán:{' '}
                      <strong style={{ color: 'var(--ceramic)' }}>{Math.round(mkt.boughtCurrentCycle)}</strong> /{' '}
                      <strong style={{ color: 'var(--herb)' }}>{Math.round(mkt.soldCurrentCycle)}</strong>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="font-num text-xs font-extrabold" style={{ color: 'var(--gold-deep)' }}>
                  {formatVnd(buyPrice)}/{unitLabel}
                </span>
                <div className="flex items-center gap-1">
                  {[1, 5, 10].map((qty) => (
                    <button
                      key={qty}
                      type="button"
                      disabled={
                        isReadOnly ||
                        actionBusy ||
                        fridgeFull ||
                        activeGarden.balanceVnd < buyPrice * qty
                      }
                      onClick={() =>
                        void dispatchRestaurantAction({
                          type: 'buy_ingredient',
                          itemId: entry.itemId,
                          qty,
                        })
                      }
                      className="game-btn rounded-xl border-2 px-2.5 py-1 font-num text-[11px] font-extrabold disabled:opacity-35"
                      style={{
                        background: qty === 10 ? 'var(--gold)' : 'var(--paper-bg)',
                        color: qty === 10 ? 'var(--gold-text)' : 'var(--ink-main)',
                        borderColor: 'var(--wood-border)',
                      }}
                    >
                      +{qty}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
