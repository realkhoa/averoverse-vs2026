import { getRestaurantAmbienceOverview, getRestaurantState } from '@averoverse-restaurant';
import { BISTRO_EXPANSION_TIERS, getLayoutGridSize } from '@averoverse-spatial';
import { useMemo } from 'react';
import { useBistroStore } from '../../store/useBistroStore';
import { formatVnd } from '../format';

/**
 * @file bistro-3d/src/hud/panels/UpgradesQuestsPanel.tsx
 * @brief 2-page Folio spread: Pinned Quests Board (left) & Physical Facility Overview + 3D Builder CTA (right).
 */

export function UpgradesQuestsPanel() {
  const activeGarden = useBistroStore((s) => s.visitingState ?? s.gardenState);
  const visitingOwner = useBistroStore((s) => s.visitingOwner);
  const actionBusy = useBistroStore((s) => s.actionBusy);
  const dispatchRestaurantAction = useBistroStore((s) => s.dispatchRestaurantAction);
  const enterBuildMode = useBistroStore((s) => s.enterBuildMode);

  const isReadOnly = Boolean(visitingOwner);
  const restaurant = useMemo(
    () => getRestaurantState(activeGarden.restaurant),
    [activeGarden.restaurant],
  );
  const overview = useMemo(() => getRestaurantAmbienceOverview(restaurant), [restaurant]);
  const cap = overview.capacities;
  const dims = getLayoutGridSize(restaurant.layout);
  const nextTier = BISTRO_EXPANSION_TIERS[dims.expansionLevel + 1];

  const summaryRows = [
    {
      icon: '📐',
      label: 'Mặt bằng Quán',
      value: `${dims.width}×${dims.height}m (Cấp ${dims.expansionLevel + 1}/${BISTRO_EXPANSION_TIERS.length})`,
    },
    {
      icon: '🍳',
      label: 'Bếp Nấu ăn',
      value: `${cap.stoveCount} bếp (Tier ${cap.stoveTier} · ${cap.stoveSlots} slot nấu)`,
    },
    {
      icon: '🍹',
      label: 'Quầy Pha Chế',
      value:
        cap.drinkBarCount > 0
          ? `${cap.drinkBarCount} quầy (Tier ${cap.drinkBarTier} · ${cap.drinkBarSlots} slot)`
          : 'Chưa đặt trên sàn',
    },
    {
      icon: '🧊',
      label: 'Tủ Lạnh Kho',
      value: `${cap.fridgeCount} tủ · Không giới hạn (∞)`,
    },
    {
      icon: '🪑',
      label: 'Bàn & Ghế Sẵn Sàng',
      value: `${cap.tableCount} bàn (không giới hạn)`,
    },
    {
      icon: '🛎️',
      label: 'Quầy Ra Món & Thu Ngân',
      value: `${cap.passCounterCount} Pass · ${cap.registerCount} Thu ngân`,
    },
    {
      icon: '✨',
      label: 'Ambience & Dòng chảy A*',
      value: `${overview.ambience.score}/100 (${overview.ambience.tierName}) · ${overview.metrics.flowRating}`,
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
      {/* Left Page: Pinned Quests */}
      <div className="space-y-2.5 md:border-r md:pr-4" style={{ borderColor: 'var(--paper-line)' }}>
        <div className="font-display text-sm font-extrabold border-b pb-1.5" style={{ borderColor: 'var(--paper-line)' }}>
          📌 Bảng Ghim Nhiệm Vụ
        </div>
        <div className="space-y-2">
          {restaurant.quests.map((q) => {
            const ready = !q.claimed && q.progress >= q.target;
            return (
              <div
                key={q.id}
                className="paper-card rounded-2xl p-3 flex items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="font-bold">{q.title}</div>
                  <div className="font-num text-[11px]" style={{ color: ready ? 'var(--herb)' : 'var(--ink-muted)' }}>
                    {q.progress}/{q.target} · Thưởng {formatVnd(q.rewardVnd)} + {q.rewardTickets} Vé
                  </div>
                </div>
                {q.claimed ? (
                  <span className="wax-stamp shrink-0" style={{ color: 'var(--herb)' }}>
                    ĐÃ NHẬN
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={isReadOnly || actionBusy || !ready}
                    onClick={() => void dispatchRestaurantAction({ type: 'claim_quest', questId: q.id })}
                    className="game-btn shrink-0 rounded-xl border-2 px-3 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-35"
                    style={{ background: 'var(--herb)', borderColor: 'var(--wood-border)' }}
                  >
                    Đóng dấu Nhận
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Right Page: Physical Facility Summary & Direct Launch into Unified 3D Builder */}
      <div className="space-y-2.5">
        <div className="font-display text-sm font-extrabold border-b pb-1.5" style={{ borderColor: 'var(--paper-line)' }}>
          🏗️ Thiết bị & Bố cục Nhà hàng Thực tế
        </div>
        <div className="space-y-1.5">
          {summaryRows.map((row) => (
            <div
              key={row.label}
              className="paper-card rounded-xl px-3 py-2 flex items-center justify-between gap-2"
            >
              <span className="flex items-center gap-2 font-bold">
                <span className="text-base">{row.icon}</span>
                <span>{row.label}</span>
              </span>
              <span className="font-num text-[11px] font-extrabold" style={{ color: 'var(--gold-deep)' }}>
                {row.value}
              </span>
            </div>
          ))}
        </div>

        {!isReadOnly && nextTier && (
          <button
            type="button"
            disabled={
              actionBusy ||
              activeGarden.balanceVnd < nextTier.costVnd ||
              restaurant.level < nextTier.requiredLevel
            }
            onClick={() => void dispatchRestaurantAction({ type: 'expand_floor' })}
            className="game-btn w-full rounded-2xl border-2 py-2 text-xs font-extrabold disabled:opacity-45"
            style={{
              background: 'var(--paper-card)',
              color: 'var(--ink-main)',
              borderColor: 'var(--gold)',
            }}
          >
            📐 Mở rộng lên {nextTier.width}×{nextTier.height}m · {formatVnd(nextTier.costVnd)} (Yêu cầu Lv.
            {nextTier.requiredLevel})
          </button>
        )}

        {!isReadOnly && (
          <button
            type="button"
            onClick={enterBuildMode}
            className="game-btn w-full rounded-2xl border-2 py-2.5 text-xs font-extrabold text-white"
            style={{ background: 'var(--ceramic)', borderColor: 'var(--wood-border)' }}
          >
            🏗️ Mở Xưởng Xây Dựng 3D (Mua, Sắp xếp Bếp & Bàn ghế)
          </button>
        )}
      </div>
    </div>
  );
}
