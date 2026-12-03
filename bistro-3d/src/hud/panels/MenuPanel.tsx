import {
  computeRestaurantRoiDashboard,
  formatIngredientPortion,
  getDishMasteryInfo,
  getRestaurantState,
  MAX_ACTIVE_MENU,
  RESTAURANT_DISHES,
} from '@averoverse-restaurant';
import { useMemo, useState } from 'react';
import { useBistroStore } from '../../store/useBistroStore';
import { formatVnd } from '../format';

/**
 * @file bistro-3d/src/hud/panels/MenuPanel.tsx
 * @brief La Carte Restaurant Menu with dotted leaders, tilted wax stamps, and tactile toggle/unlock buttons.
 */

export function MenuPanel() {
  const activeGarden = useBistroStore((s) => s.visitingState ?? s.gardenState);
  const visitingOwner = useBistroStore((s) => s.visitingOwner);
  const marketByItem = useBistroStore((s) => s.marketByItem);
  const actionBusy = useBistroStore((s) => s.actionBusy);
  const dispatchRestaurantAction = useBistroStore((s) => s.dispatchRestaurantAction);
  const [filter, setFilter] = useState<'all' | 'active' | 'food' | 'drink'>('all');

  const isReadOnly = Boolean(visitingOwner);
  const restaurant = useMemo(
    () => getRestaurantState(activeGarden.restaurant),
    [activeGarden.restaurant],
  );

  const roiMap = useMemo(() => {
    const prices: Record<string, number> = {};
    for (const [id, snap] of Object.entries(marketByItem)) {
      prices[id] = snap.buyPriceVnd;
    }
    const dash = computeRestaurantRoiDashboard(restaurant, prices);
    return new Map(dash.dishes.map((d) => [d.dishId, d]));
  }, [restaurant, marketByItem]);

  const dishes = useMemo(() => {
    return Object.values(RESTAURANT_DISHES).filter((d) => {
      if (filter === 'active') return restaurant.activeMenu.includes(d.id);
      if (filter === 'food') return d.itemKind === 'food';
      if (filter === 'drink') return d.itemKind === 'drink';
      return true;
    });
  }, [filter, restaurant.activeMenu]);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2" style={{ borderColor: 'var(--paper-line)' }}>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `Tất cả (${Object.keys(RESTAURANT_DISHES).length})` },
              { id: 'active', label: `Đang bán (${restaurant.activeMenu.length}/${MAX_ACTIVE_MENU})` },
              { id: 'food', label: 'Món ăn' },
              { id: 'drink', label: 'Đồ uống' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-xl border-2 px-2.5 py-1 text-[11px] font-display font-bold ${
                filter === f.id ? 'game-btn' : ''
              }`}
              style={{
                background: filter === f.id ? 'var(--gold)' : 'var(--paper-card)',
                color: filter === f.id ? 'var(--gold-text)' : 'var(--ink-muted)',
                borderColor: filter === f.id ? 'var(--wood-border)' : 'var(--paper-line)',
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
          ⭐ Đặc biệt: +nhu cầu, +8% tip, +20% XP · Con dấu đỏ = Lỗ vốn Market
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {dishes.map((dish) => {
          const unlocked = restaurant.unlockedDishes.includes(dish.id);
          const active = restaurant.activeMenu.includes(dish.id);
          const roi = roiMap.get(dish.id);
          const soldTotal = restaurant.totalDishSales?.[dish.id] ?? roi?.servedTotal ?? 0;
          const mastery = getDishMasteryInfo(dish.id, soldTotal);
          const currentTier = dish.itemKind === 'food' ? restaurant.stoveTier : restaurant.drinkBarTier;
          const tierOk = currentTier >= dish.requiredTier;
          const canAfford = activeGarden.balanceVnd >= dish.unlockCostVnd;

          return (
            <div
              key={dish.id}
              className="paper-card rounded-2xl p-3 flex flex-col justify-between gap-2.5"
              style={{
                borderColor:
                  roi?.isSellingAtLoss && active
                    ? 'var(--wax)'
                    : active
                      ? 'var(--gold)'
                      : 'var(--paper-line)',
              }}
            >
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-display text-sm font-extrabold truncate">{dish.name}</span>
                    {mastery.level > 0 && (
                      <span
                        className="font-num shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-extrabold"
                        style={{ background: 'var(--gold)', color: 'var(--gold-text)' }}
                        title={`Thông thạo Lv.${mastery.level}/${mastery.maxLevel}: +${mastery.priceBonusPct}% giá bán · +${mastery.tipBonusPct}% Tip`}
                      >
                        ★ Lv.{mastery.level}
                      </span>
                    )}
                  </div>
                  <span className="ledger-dots mx-1 h-2 flex-1" />
                  <span className="font-num text-xs font-extrabold shrink-0" style={{ color: 'var(--herb)' }}>
                    {formatVnd(mastery.effectiveSellPriceVnd)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1 font-num text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                  <span>
                    {dish.itemKind === 'food' ? `Bếp T${dish.requiredTier}+` : `Quầy T${dish.requiredTier}+`} · {dish.cookSeconds}s
                    {mastery.level > 0 && (
                      <span style={{ color: 'var(--gold-deep)' }}>
                        {' '}· +{mastery.priceBonusPct}% giá · +{mastery.tipBonusPct}% tip
                      </span>
                    )}
                  </span>
                  {roi && (
                    <span>Vốn Market {formatVnd(roi.marketIngredientCostVnd)}</span>
                  )}
                </div>

                {unlocked && (
                  <div className="flex items-center gap-2 text-[9px] font-num" style={{ color: 'var(--ink-muted)' }}>
                    <div
                      className="h-1.5 flex-1 overflow-hidden rounded-full"
                      style={{ background: 'var(--paper-bg)', border: '1px solid var(--paper-line)' }}
                    >
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${mastery.progressPct}%`,
                          background: 'linear-gradient(90deg, var(--gold-deep), var(--gold))',
                        }}
                      />
                    </div>
                    <span className="shrink-0 font-bold">
                      {mastery.nextThreshold !== null
                        ? `Thông thạo ${mastery.sold}/${mastery.nextThreshold}`
                        : `Thông thạo MAX (${mastery.sold})`}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap gap-1">
                  {Object.entries(dish.ingredients).map(([k, qty]) => (
                    <span
                      key={k}
                      className="rounded-md px-1.5 py-0.5 font-num text-[10px] font-semibold"
                      style={{
                        background: 'var(--paper-bg)',
                        border: '1px solid var(--paper-line)',
                      }}
                    >
                      {marketByItem[k]?.itemName ?? k}: {formatIngredientPortion(k, qty)}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                {roi ? (
                  <span
                    className="wax-stamp"
                    style={{ color: roi.isSellingAtLoss ? 'var(--wax)' : 'var(--herb)' }}
                  >
                    {roi.isSellingAtLoss
                      ? `BÁN LỖ ${roi.roiPct}%`
                      : `LÃI +${roi.roiPct}%`}
                  </span>
                ) : (
                  <span />
                )}

                {unlocked ? (
                  <div className="flex items-center gap-1.5">
                    {active && (
                      <button
                        type="button"
                        disabled={isReadOnly || actionBusy}
                        onClick={() =>
                          void dispatchRestaurantAction({
                            type: 'set_daily_special',
                            dishId: restaurant.dailySpecialDishId === dish.id ? null : dish.id,
                          })
                        }
                        className="game-btn rounded-xl border-2 px-2 py-1 text-[11px] font-extrabold disabled:opacity-45"
                        style={{
                          background:
                            restaurant.dailySpecialDishId === dish.id
                              ? 'var(--herb)'
                              : 'var(--paper-bg)',
                          color:
                            restaurant.dailySpecialDishId === dish.id
                              ? '#ffffff'
                              : 'var(--ink-muted)',
                          borderColor: 'var(--wood-border)',
                        }}
                        title="Đặt làm Món Đặc Biệt Hôm Nay (+nhu cầu, +8% tip, +20% XP)"
                      >
                        {restaurant.dailySpecialDishId === dish.id ? '⭐ Đặc biệt' : '☆ Đặc biệt'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={
                        isReadOnly ||
                        actionBusy ||
                        (active ? restaurant.activeMenu.length <= 1 : restaurant.activeMenu.length >= MAX_ACTIVE_MENU)
                      }
                      onClick={() => void dispatchRestaurantAction({ type: 'toggle_menu', dishId: dish.id })}
                      className="game-btn rounded-xl border-2 px-3 py-1 text-[11px] font-extrabold disabled:opacity-45"
                      style={{
                        background: active ? 'var(--gold)' : 'var(--paper-bg)',
                        color: active ? 'var(--gold-text)' : 'var(--ink-main)',
                        borderColor: 'var(--wood-border)',
                      }}
                    >
                      {active
                        ? '✓ Đang bán'
                        : restaurant.activeMenu.length >= MAX_ACTIVE_MENU
                          ? `Đầy ${MAX_ACTIVE_MENU}/${MAX_ACTIVE_MENU}`
                          : 'Đưa lên Menu'}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isReadOnly || actionBusy || !tierOk || !canAfford}
                    onClick={() => void dispatchRestaurantAction({ type: 'unlock_dish', dishId: dish.id })}
                    className="game-btn rounded-xl border-2 px-3 py-1 text-[11px] font-extrabold text-white disabled:opacity-45"
                    style={{
                      background: tierOk ? 'var(--ceramic)' : 'var(--wood-light)',
                      borderColor: 'var(--wood-border)',
                    }}
                  >
                    {!tierOk
                      ? `Cần ${dish.itemKind === 'food' ? 'Bếp' : 'Quầy'} T${dish.requiredTier}`
                      : `Mở món · ${formatVnd(dish.unlockCostVnd)}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
