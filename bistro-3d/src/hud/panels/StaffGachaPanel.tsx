import {
  computeStaffWorkSpeed,
  GACHA_PITY_LIMIT,
  GACHA_SINGLE_COST_VND,
  GACHA_TEN_COST_VND,
  getChefSlotCapacity,
  getRestaurantState,
  MAX_STAFF_PER_ROLE,
  STAFF_POOL,
} from '@averoverse-restaurant';
import { Sparkles } from 'lucide-react';
import { useMemo } from 'react';
import { useBistroStore } from '../../store/useBistroStore';
import { formatVnd } from '../format';

/**
 * @file bistro-3d/src/hud/panels/StaffGachaPanel.tsx
 * @brief Collectible rarity-framed Staff cards + Gacha summon banner inside Bistro Folio.
 */

const RARITY_COLOR: Record<string, string> = {
  SSR: '#d9821e',
  SR: '#7a3e8c',
  R: '#2b6a8e',
  N: '#6e5544',
};

export function StaffGachaPanel() {
  const activeGarden = useBistroStore((s) => s.visitingState ?? s.gardenState);
  const visitingOwner = useBistroStore((s) => s.visitingOwner);
  const catalog = useBistroStore((s) => s.catalog);
  const actionBusy = useBistroStore((s) => s.actionBusy);
  const dispatchRestaurantAction = useBistroStore((s) => s.dispatchRestaurantAction);
  const lastGachaPulls = useBistroStore((s) => s.lastGachaPulls);
  const clearLastGachaPulls = useBistroStore((s) => s.clearLastGachaPulls);

  const isReadOnly = Boolean(visitingOwner);
  const restaurant = useMemo(
    () => getRestaurantState(activeGarden.restaurant),
    [activeGarden.restaurant],
  );
  const chefSlotCap = useMemo(() => getChefSlotCapacity(restaurant), [restaurant]);
  const activeChefs = restaurant.staffRoster.filter((s) => s.role === 'chef' && s.assigned).length;
  const activeWaiters = restaurant.staffRoster.filter((s) => s.role === 'waiter' && s.assigned).length;
  const cfg = catalog?.restaurantConfig;
  const singleCost = cfg?.gachaSingleCostVnd ?? GACHA_SINGLE_COST_VND;
  const tenCost = cfg?.gachaTenCostVnd ?? GACHA_TEN_COST_VND;
  const pityLimit = cfg?.gachaPityLimit ?? GACHA_PITY_LIMIT;

  return (
    <div className="space-y-2.5 text-xs">
      {/* Unified Gacha + Shift Slot Header Strip */}
      <div
        className="paper-card rounded-xl p-2.5 space-y-2"
        style={{ borderColor: 'var(--paper-line)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="flex items-center gap-1 font-display text-[13px] font-extrabold" style={{ color: 'var(--wine)' }}>
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>Chiêu Mộ</span>
            </span>
            <span
              className="font-num rounded-md px-1.5 py-0.5 text-[10px] font-bold"
              style={{ background: 'var(--paper-bg)', color: 'var(--ink-main)' }}
              title="Trùng nhân sự tự tăng +1★ & +1 Level"
            >
              Vé: <strong>{restaurant.gachaTickets}</strong> · SSR {restaurant.pityCounter}/{pityLimit}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={
                isReadOnly ||
                actionBusy ||
                (restaurant.gachaTickets <= 0 && activeGarden.balanceVnd < singleCost)
              }
              onClick={() =>
                void dispatchRestaurantAction({
                  type: 'gacha_pull',
                  count: 1,
                  useTicket: restaurant.gachaTickets > 0,
                })
              }
              className="game-btn rounded-xl border-2 px-2.5 py-1 text-[11px] font-extrabold text-white disabled:opacity-40 whitespace-nowrap"
              style={{ background: 'var(--wine)', borderColor: 'var(--wood-border)' }}
            >
              Quay 1x ({restaurant.gachaTickets > 0 ? '1 Vé' : formatVnd(singleCost)})
            </button>
            <button
              type="button"
              disabled={isReadOnly || actionBusy || activeGarden.balanceVnd < tenCost}
              onClick={() => void dispatchRestaurantAction({ type: 'gacha_pull', count: 10 })}
              className="game-btn rounded-xl border-2 px-2.5 py-1 text-[11px] font-extrabold disabled:opacity-40 whitespace-nowrap"
              style={{
                background: 'var(--gold)',
                color: 'var(--gold-text)',
                borderColor: 'var(--wood-border)',
              }}
            >
              Quay 10x · {formatVnd(tenCost)}
            </button>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-1.5"
          style={{ borderColor: 'var(--paper-line)' }}
        >
          <div className="flex flex-wrap items-center gap-2.5 font-num text-[11px] font-extrabold">
            <span style={{ color: activeChefs >= chefSlotCap ? 'var(--wax)' : 'var(--herb)' }}>
              👨‍🍳 Đầu bếp: {activeChefs}/{chefSlotCap} slot
            </span>
            <span style={{ color: 'var(--ink-muted)' }}>·</span>
            <span style={{ color: activeWaiters >= MAX_STAFF_PER_ROLE ? 'var(--gold-deep)' : 'var(--ink-main)' }}>
              🧑‍💼 Phục vụ: {activeWaiters}/{MAX_STAFF_PER_ROLE} ca
            </span>
          </div>
          <span className="hidden sm:inline text-[10px]" style={{ color: 'var(--ink-muted)' }}>
            1 ô bếp = 1 slot đầu bếp · Trùng thẻ +1★
          </span>
        </div>
      </div>

      {/* Gacha Pull Reveal */}
      {lastGachaPulls && lastGachaPulls.length > 0 && (
        <div
          className="rounded-xl border-2 p-2.5 space-y-2"
          style={{
            background: 'var(--paper-card)',
            borderColor: 'var(--gold)',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="font-display text-sm font-extrabold" style={{ color: 'var(--gold-deep)' }}>
              ✨ Kết quả chiêu mộ ({lastGachaPulls.length}x)
            </span>
            <button
              type="button"
              onClick={clearLastGachaPulls}
              className="text-[11px] font-bold underline"
              style={{ color: 'var(--ink-muted)' }}
            >
              Đóng
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {lastGachaPulls.map((p, idx) => (
              <div
                key={`${p.templateId}-${idx}`}
                className="rounded-xl border-2 p-2 text-center space-y-0.5"
                style={{
                  background: 'var(--paper-bg)',
                  borderColor: RARITY_COLOR[p.rarity] ?? 'var(--paper-line)',
                }}
              >
                <div className="text-xl">{p.avatar}</div>
                <div className="font-bold text-[11px] truncate">{p.name}</div>
                <div className="font-num text-[10px]" style={{ color: RARITY_COLOR[p.rarity] }}>
                  {p.rarity} · {p.newStars}★ Lv.{p.newLevel}
                </div>
                {p.isDuplicate && (
                  <div className="text-[9px] font-extrabold" style={{ color: 'var(--herb)' }}>
                    Trùng +1★
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Collectible Staff Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {restaurant.staffRoster.map((member) => {
          const tpl = STAFF_POOL.find((t) => t.templateId === member.templateId);
          const speed = computeStaffWorkSpeed(member);
          const accent = RARITY_COLOR[member.rarity] ?? '#6e5544';
          const roleFull =
            !member.assigned &&
            (member.role === 'chef'
              ? activeChefs >= chefSlotCap
              : activeWaiters >= MAX_STAFF_PER_ROLE);
          return (
            <div
              key={member.id}
              className="paper-card rounded-2xl p-2.5 flex items-center justify-between gap-2.5"
              style={{ borderLeft: `5px solid ${accent}` }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xl"
                  style={{ background: 'var(--paper-bg)', border: '1.5px solid var(--paper-line)' }}
                >
                  {member.avatar}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="truncate">{member.name}</strong>
                    <span className="font-num text-[10px] font-extrabold" style={{ color: accent }}>
                      {member.rarity} · {member.stars}★ Lv.{member.level}
                    </span>
                  </div>
                  <div className="text-[10px] truncate" style={{ color: 'var(--ink-muted)' }}>
                    {tpl?.traitDesc}
                  </div>
                  <div className="font-num text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                    Tốc độ x{speed.toFixed(2)} · Lương {formatVnd(tpl?.cycleSalaryVnd ?? 90_000)}/c
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={isReadOnly || actionBusy || roleFull}
                onClick={() => void dispatchRestaurantAction({ type: 'toggle_shift', staffId: member.id })}
                className="game-btn shrink-0 rounded-xl border-2 px-2.5 py-1.5 text-[10px] font-extrabold disabled:opacity-45"
                style={{
                  background: member.assigned
                    ? 'var(--herb)'
                    : roleFull
                      ? 'var(--wax-soft)'
                      : 'var(--paper-bg)',
                  color: member.assigned
                    ? '#ffffff'
                    : roleFull
                      ? 'var(--wax)'
                      : 'var(--ink-main)',
                  borderColor: roleFull ? 'var(--wax)' : 'var(--wood-border)',
                }}
                title={
                  roleFull
                    ? member.role === 'chef'
                      ? 'Hết slot bếp! Nâng cấp hoặc đặt thêm Bếp trong Xưởng 3D'
                      : 'Đã đủ nhân viên phục vụ trực ca'
                    : undefined
                }
              >
                {member.assigned ? '✓ Trực ca' : roleFull && member.role === 'chef' ? 'Hết slot bếp' : 'Cho vào ca'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
