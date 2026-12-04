import {
  canPromoteStaff,
  computeRecruitmentPrestige,
  computeRosterCap,
  computeStaffWorkSpeed,
  computeTrainingCostVnd,
  ensureStaffRecruitmentPool,
  getCandidateRefreshCost,
  getRestaurantState,
  getStaffXpForNextLevel,
  getStationSlotBoard,
  isStaffExhausted,
  MAX_STAFF_LEVEL,
  STAFF_RANK_META,
  STAFF_ROLE_LABELS,
  STAFF_STAT_LABELS,
  STAFF_TRAITS,
  type RestaurantStaffMember,
  type StaffRank,
  type StaffRole,
  type StaffStatKey,
} from '@averoverse-restaurant';
import { getLayoutGridSize } from '@averoverse-spatial';
import { useMemo, useState } from 'react';
import { useBistroStore } from '../../store/useBistroStore';
import { formatVnd } from '../format';

/**
 * @file bistro-3d/src/hud/panels/StaffManagementPanel.tsx
 * @brief Workforce v2 management panel inside the Bistro Folio:
 *        Roster (Energy, XP, 4 Stats, Training, Promotion, Auto-Rotate Shift),
 *        Transparent Recruitment Board (Prestige-weighted candidates, zero Gacha),
 *        and 3-Role Physical Station Assignment (Stove / Drink Bar / Register).
 */

type StaffSubTab = 'roster' | 'recruit' | 'stations';
type RoleFilter = 'all' | StaffRole;

const RANK_COLORS: Record<StaffRank, { bg: string; fg: string; border: string }> = {
  1: { bg: 'rgba(120, 113, 108, 0.14)', fg: '#57534e', border: '#a8a29e' },
  2: { bg: 'rgba(14, 165, 233, 0.14)', fg: '#0369a1', border: '#38bdf8' },
  3: { bg: 'rgba(168, 85, 247, 0.14)', fg: '#7e22ce', border: '#c084fc' },
  4: { bg: 'rgba(245, 158, 11, 0.18)', fg: '#b45309', border: '#f59e0b' },
};

const ROLE_ICONS: Record<StaffRole, string> = {
  chef: '🍳',
  barista: '🍹',
  waiter: '💳',
};

const STAT_KEYS: StaffStatKey[] = ['speed', 'technique', 'hospitality', 'stamina'];

function energyTone(energy: number): string {
  if (energy < 25) return '#dc2626';
  if (energy < 55) return '#d97706';
  return '#16a34a';
}

export function StaffManagementPanel() {
  const activeGarden = useBistroStore((s) => s.visitingState ?? s.gardenState);
  const world = useBistroStore((s) => s.world);
  const visitingOwner = useBistroStore((s) => s.visitingOwner);
  const actionBusy = useBistroStore((s) => s.actionBusy);
  const dispatchRestaurantAction = useBistroStore((s) => s.dispatchRestaurantAction);

  const [subTab, setSubTab] = useState<StaffSubTab>('roster');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [confirmDismissId, setConfirmDismissId] = useState<string | null>(null);

  const isReadOnly = Boolean(visitingOwner);

  const restaurant = useMemo(() => {
    const base = getRestaurantState(activeGarden.restaurant);
    return ensureStaffRecruitmentPool(base, world.cycle || activeGarden.cycle || 1);
  }, [activeGarden.restaurant, activeGarden.cycle, world.cycle]);

  const board = useMemo(() => getStationSlotBoard(restaurant), [restaurant]);
  const dims = useMemo(() => getLayoutGridSize(restaurant.layout), [restaurant.layout]);
  const rosterCap = useMemo(
    () => computeRosterCap(restaurant.level, dims.expansionLevel),
    [restaurant.level, dims.expansionLevel],
  );
  const prestige = useMemo(
    () =>
      computeRecruitmentPrestige(
        restaurant.level,
        restaurant.rating,
        restaurant.ambienceScore ?? 26,
      ),
    [restaurant.level, restaurant.rating, restaurant.ambienceScore],
  );

  const roleCounts = useMemo(() => {
    const on = { chef: 0, barista: 0, waiter: 0 };
    const total = { chef: 0, barista: 0, waiter: 0 };
    for (const s of restaurant.staffRoster) {
      total[s.role] += 1;
      if (s.assigned) on[s.role] += 1;
    }
    return { on, total };
  }, [restaurant.staffRoster]);

  const slotCaps = useMemo(() => {
    const cap = { chef: 0, barista: 0, waiter: 0 };
    for (const st of board.stations) {
      cap[st.staffRole] += st.slots.length;
    }
    return cap;
  }, [board.stations]);

  const activePayroll = useMemo(
    () =>
      restaurant.staffRoster.reduce(
        (sum, s) => sum + (s.assigned ? s.cycleSalaryVnd : 0),
        0,
      ),
    [restaurant.staffRoster],
  );

  const stationNameByUid = useMemo(() => {
    const map = new Map<string, string>();
    for (const st of board.stations) {
      map.set(st.itemUid, st.name);
    }
    return map;
  }, [board.stations]);

  const filteredRoster = useMemo(() => {
    const list =
      roleFilter === 'all'
        ? restaurant.staffRoster
        : restaurant.staffRoster.filter((s) => s.role === roleFilter);
    return [...list].sort((a, b) => {
      if (a.assigned !== b.assigned) return a.assigned ? -1 : 1;
      if (a.rank !== b.rank) return b.rank - a.rank;
      return b.level - a.level;
    });
  }, [restaurant.staffRoster, roleFilter]);

  const pool = restaurant.recruitmentPool;
  const candidates = pool?.candidates ?? [];
  const refreshCost = getCandidateRefreshCost(pool?.refreshCount ?? 0);
  const autoRotate = restaurant.autoRotateStaff !== false;

  const canDismiss = (m: RestaurantStaffMember): boolean =>
    !m.busyOrderId && roleCounts.total[m.role] > 1;

  return (
    <div className="space-y-3 text-xs">
      {/* Compact Workforce KPI Strip + Auto-Rotate Shift Toggle */}
      <div
        className="paper-card rounded-2xl p-2.5 flex flex-wrap items-center justify-between gap-2"
        style={{ borderColor: 'var(--paper-line)' }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="rounded-lg px-2 py-1 font-num text-[11px] font-extrabold"
            style={{ background: 'rgba(235,161,49,0.16)', color: 'var(--ink-main)' }}
            title="Sức chứa đội ngũ tăng theo cấp mở rộng mặt bằng và cấp nhà hàng"
          >
            👥 {restaurant.staffRoster.length}/{rosterCap}
          </span>
          <span className="font-num text-[11px] font-bold" style={{ color: 'var(--ink-main)' }}>
            🍳 {roleCounts.on.chef}/{slotCaps.chef} · 🍹 {roleCounts.on.barista}/{slotCaps.barista} · 💳{' '}
            {roleCounts.on.waiter}/{slotCaps.waiter}
          </span>
          <span className="font-num text-[11px] font-bold" style={{ color: 'var(--ink-muted)' }}>
            Lương trực: <strong style={{ color: 'var(--ink-main)' }}>{formatVnd(activePayroll)}</strong>/c
          </span>
        </div>

        <button
          type="button"
          disabled={isReadOnly || actionBusy}
          onClick={() => void dispatchRestaurantAction({ type: 'toggle_auto_rotate_staff' })}
          className="game-btn rounded-xl border-2 px-2.5 py-1 text-[11px] font-extrabold transition disabled:opacity-45"
          style={{
            background: autoRotate ? 'var(--herb)' : 'var(--paper-bg)',
            color: autoRotate ? '#ffffff' : 'var(--ink-muted)',
            borderColor: 'var(--wood-border)',
          }}
          title="Khi nhân sự trực ca rảnh và thể lực < 25%, tự động đổi với đồng nghiệp cùng vai trò đang nghỉ (>= 75%)"
        >
          🔄 Xoay ca tự động: {autoRotate ? 'BẬT' : 'TẮT'}
        </button>
      </div>

      {/* Sub-tab Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2" style={{ borderColor: 'var(--paper-line)' }}>
        <div className="flex items-center gap-1.5">
          {(
            [
              ['roster', `👥 Đội ngũ (${restaurant.staffRoster.length})`],
              ['recruit', `📋 Sàn Tuyển Dụng (${candidates.length})`],
              ['stations', `📍 Sơ đồ Trạm (${board.stations.length})`],
            ] as const
          ).map(([id, label]) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className="rounded-xl border-2 px-3 py-1.5 text-[11px] font-display font-extrabold transition"
                style={{
                  background: active ? 'var(--gold)' : 'var(--paper-card)',
                  color: active ? 'var(--gold-text)' : 'var(--ink-main)',
                  borderColor: active ? 'var(--wood-border)' : 'var(--paper-line)',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        {subTab === 'roster' && (
          <div className="flex items-center gap-1">
            {(
              [
                ['all', 'Tất cả'],
                ['chef', '🍳 Bếp'],
                ['barista', '🍹 Quầy Bar'],
                ['waiter', '💳 Phục vụ'],
              ] as const
            ).map(([rf, lbl]) => (
              <button
                key={rf}
                type="button"
                onClick={() => setRoleFilter(rf)}
                className="rounded-lg border px-2 py-0.5 text-[10.5px] font-bold"
                style={{
                  background: roleFilter === rf ? 'var(--wood-light)' : 'transparent',
                  color: roleFilter === rf ? '#fef3c7' : 'var(--ink-muted)',
                  borderColor: 'var(--paper-line)',
                }}
              >
                {lbl}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* SUB-TAB 1: ROSTER */}
      {subTab === 'roster' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {filteredRoster.map((member) => {
            const rankMeta = STAFF_RANK_META[member.rank];
            const rankColor = RANK_COLORS[member.rank];
            const effSpeed = computeStaffWorkSpeed(member);
            const energyRounded = Math.round(member.energy);
            const exhausted = isStaffExhausted(member);
            const xpNeed = getStaffXpForNextLevel(member.level);
            const xpPct = member.level >= MAX_STAFF_LEVEL ? 100 : Math.min(100, Math.round((member.xp / Math.max(1, xpNeed)) * 100));
            const promo = canPromoteStaff(member);
            const stationLabel = member.station
              ? `${stationNameByUid.get(member.station.itemUid) ?? 'Trạm'} #${member.station.slotIndex + 1}`
              : 'Đang nghỉ hồi lực';

            return (
              <div
                key={member.id}
                className="paper-card rounded-2xl p-3 flex flex-col gap-2"
                style={{
                  borderColor: member.unpaid
                    ? '#dc2626'
                    : member.assigned
                      ? 'var(--herb)'
                      : 'var(--paper-line)',
                }}
              >
                {/* Top Identity Row */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xl shrink-0">{member.avatar}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-display font-extrabold text-[13px] truncate">
                          {member.name}
                        </span>
                        <span
                          className="rounded-md border px-1.5 py-0.5 text-[9.5px] font-extrabold"
                          style={{
                            background: rankColor.bg,
                            color: rankColor.fg,
                            borderColor: rankColor.border,
                          }}
                        >
                          Bậc {member.rank} · {rankMeta.label}
                        </span>
                      </div>
                      <div className="text-[10.5px] flex items-center gap-1.5 flex-wrap" style={{ color: 'var(--ink-muted)' }}>
                        <span>
                          {ROLE_ICONS[member.role]} {STAFF_ROLE_LABELS[member.role].label}
                        </span>
                        <span>·</span>
                        <span className="font-num font-bold" style={{ color: 'var(--ink-main)' }}>
                          Lv.{member.level}/{MAX_STAFF_LEVEL}
                        </span>
                        <span>·</span>
                        <span className="font-num font-bold" style={{ color: 'var(--herb)' }}>
                          x{effSpeed.toFixed(2)}
                        </span>
                        <span>·</span>
                        <span className="font-num">{formatVnd(member.cycleSalaryVnd)}/c</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-0.5 shrink-0">
                    <span
                      className="rounded-lg px-2 py-0.5 text-[10px] font-extrabold"
                      style={{
                        background: member.unpaid
                          ? 'rgba(220,38,38,0.16)'
                          : member.assigned
                            ? exhausted
                              ? 'rgba(217,119,6,0.18)'
                              : 'rgba(22,163,74,0.15)'
                            : 'rgba(120,113,108,0.12)',
                        color: member.unpaid
                          ? '#dc2626'
                          : member.assigned
                            ? exhausted
                              ? '#b45309'
                              : '#15803d'
                            : 'var(--ink-muted)',
                      }}
                    >
                      {member.unpaid
                        ? '⚠️ Nợ lương'
                        : member.assigned
                          ? exhausted
                            ? '💤 Kiệt sức'
                            : '🟢 Trực ca'
                          : '☕ Nghỉ ca'}
                    </span>
                    <span className="text-[9.5px]" style={{ color: 'var(--ink-muted)' }}>
                      {stationLabel}
                    </span>
                  </div>
                </div>

                {/* Energy & XP Bars */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex items-center justify-between text-[10px] font-bold mb-0.5">
                      <span>⚡ Thể lực</span>
                      <span className="font-num" style={{ color: energyTone(energyRounded) }}>
                        {energyRounded}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full overflow-hidden bg-black/10">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${energyRounded}%`,
                          background: energyTone(energyRounded),
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[10px] font-bold mb-0.5">
                      <span>⭐ Kinh nghiệm</span>
                      <span className="font-num" style={{ color: 'var(--ink-muted)' }}>
                        {member.level >= MAX_STAFF_LEVEL ? 'MAX' : `${member.xp}/${xpNeed}`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full overflow-hidden bg-black/10">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${xpPct}%`, background: 'var(--gold)' }}
                      />
                    </div>
                  </div>
                </div>

                {/* 4 Stats + Individual Training Buttons */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {STAT_KEYS.map((statKey) => {
                    const val = member.stats[statKey];
                    const cap = rankMeta.statCap;
                    const atCap = val >= cap || member.trainCount >= rankMeta.maxTrain;
                    const cost = computeTrainingCostVnd(member);
                    const statMeta = STAFF_STAT_LABELS[statKey];
                    const canTrain = !isReadOnly && !actionBusy && !atCap && activeGarden.balanceVnd >= cost;
                    return (
                      <div
                        key={statKey}
                        className="rounded-xl border px-2 py-1 flex flex-col gap-1"
                        style={{ borderColor: 'var(--paper-line)', background: 'var(--paper-bg)' }}
                      >
                        <div className="flex items-center justify-between text-[10px]">
                          <span style={{ color: 'var(--ink-muted)' }}>{statMeta.label}</span>
                          <span className="font-num font-extrabold">
                            {val}
                            <span className="opacity-50">/{cap}</span>
                          </span>
                        </div>
                        {!isReadOnly && (
                          <button
                            type="button"
                            disabled={!canTrain}
                            onClick={() =>
                              void dispatchRestaurantAction({
                                type: 'train_staff',
                                staffId: member.id,
                                stat: statKey,
                              })
                            }
                            title={
                              atCap
                                ? `Đã chạm trần Bậc ${member.rank} (${cap}) hoặc hết lượt tập (${member.trainCount}/${rankMeta.maxTrain}). Thăng bậc để tiếp tục!`
                                : `Đào tạo +4 ${statMeta.label} (-${formatVnd(cost)})`
                            }
                            className="rounded-lg border px-1 py-0.5 text-[9.5px] font-extrabold transition disabled:opacity-35"
                            style={{
                              background: atCap ? 'transparent' : 'rgba(235, 161, 49, 0.16)',
                              borderColor: 'var(--paper-line)',
                              color: 'var(--ink-main)',
                            }}
                          >
                            {atCap ? 'Trần bậc' : `+4 · ${formatVnd(cost)}`}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Traits */}
                {member.traits.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {member.traits.map((tid) => {
                      const tr = STAFF_TRAITS[tid];
                      if (!tr) return null;
                      return (
                        <span
                          key={tid}
                          title={tr.desc}
                          className="rounded-lg border px-2 py-0.5 text-[10px] font-bold"
                          style={{
                            background: 'rgba(255,255,255,0.45)',
                            borderColor: 'var(--paper-line)',
                            color: 'var(--ink-main)',
                          }}
                        >
                          {tr.icon} {tr.name}
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Action Footer */}
                {!isReadOnly && (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t" style={{ borderColor: 'var(--paper-line)' }}>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() =>
                          void dispatchRestaurantAction({
                            type: 'toggle_shift',
                            staffId: member.id,
                          })
                        }
                        className="game-btn rounded-xl border-2 px-2.5 py-1 text-[10.5px] font-extrabold text-white disabled:opacity-40"
                        style={{
                          background: member.assigned ? '#64748b' : 'var(--herb)',
                          borderColor: 'var(--wood-border)',
                        }}
                      >
                        {member.assigned ? '☕ Cho nghỉ ca' : '🟢 Vào trực ca'}
                      </button>

                      {member.rank < 4 && (
                        <button
                          type="button"
                          disabled={actionBusy || !promo.eligible || activeGarden.balanceVnd < promo.costVnd}
                          onClick={() =>
                            void dispatchRestaurantAction({
                              type: 'promote_staff',
                              staffId: member.id,
                            })
                          }
                          title={
                            promo.eligible
                              ? `Thăng lên Bậc ${promo.nextRank} (+trần chỉ số & mở khóa kỹ năng mới)`
                              : promo.reason
                          }
                          className="game-btn rounded-xl border-2 px-2.5 py-1 text-[10.5px] font-extrabold disabled:opacity-40"
                          style={{
                            background: 'var(--gold)',
                            color: 'var(--gold-text)',
                            borderColor: 'var(--wood-border)',
                          }}
                        >
                          ⬆️ Bậc {promo.nextRank} · {formatVnd(promo.costVnd)}
                        </button>
                      )}
                    </div>

                    {confirmDismissId === member.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={actionBusy || !canDismiss(member)}
                          onClick={async () => {
                            await dispatchRestaurantAction({
                              type: 'dismiss_staff',
                              staffId: member.id,
                            });
                            setConfirmDismissId(null);
                          }}
                          className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-extrabold text-white"
                        >
                          Xác nhận sa thải
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDismissId(null)}
                          className="rounded-lg border px-2 py-1 text-[10px] font-bold"
                          style={{ borderColor: 'var(--paper-line)' }}
                        >
                          Hủy
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={actionBusy || !canDismiss(member)}
                        onClick={() => setConfirmDismissId(member.id)}
                        title={
                          canDismiss(member)
                            ? 'Sa thải nhân viên để giải phóng chỗ trống'
                            : 'Không thể sa thải nhân sự cuối cùng của vai trò hoặc đang xử lý đơn'
                        }
                        className="rounded-lg border px-2 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-500/10 disabled:opacity-35"
                        style={{ borderColor: 'var(--paper-line)' }}
                      >
                        Sa thải
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* SUB-TAB 2: TRANSPARENT RECRUITMENT BOARD */}
      {subTab === 'recruit' && (
        <div className="space-y-3">
          <div
            className="paper-card rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2"
            style={{ borderColor: 'var(--gold)' }}
          >
            <div className="space-y-0.5">
              <div className="font-display font-extrabold text-[13px]">
                📋 Sàn Tuyển Dụng Minh Bạch (Chu kỳ #{pool?.cycle ?? world.cycle})
              </div>
              <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                Danh tiếng thu hút:{' '}
                <strong className="font-num" style={{ color: 'var(--gold-deep)' }}>
                  {prestige.score}/100 ({prestige.tierLabel})
                </strong>{' '}
                (Cấp quán + Đánh giá + Ambience) · Hồ sơ tự làm mới mỗi chu kỳ.
              </div>
            </div>

            {!isReadOnly && (
              <button
                type="button"
                disabled={actionBusy || activeGarden.balanceVnd < refreshCost}
                onClick={() => void dispatchRestaurantAction({ type: 'refresh_candidates' })}
                className="game-btn rounded-xl border-2 px-3 py-1.5 text-[11px] font-extrabold disabled:opacity-40"
                style={{
                  background: 'var(--gold)',
                  color: 'var(--gold-text)',
                  borderColor: 'var(--wood-border)',
                }}
              >
                🔄 Đổi hồ sơ mới · {formatVnd(refreshCost)}
              </button>
            )}
          </div>

          {candidates.length === 0 ? (
            <div className="paper-card rounded-2xl p-5 text-center text-xs" style={{ color: 'var(--ink-muted)' }}>
              Bạn đã tuyển hết ứng viên của đợt này. Nhấn <strong>Đổi hồ sơ mới</strong> hoặc chờ chu kỳ tiếp theo!
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {candidates.map((cand) => {
                const rankMeta = STAFF_RANK_META[cand.rank];
                const rankColor = RANK_COLORS[cand.rank];
                const fullRoster = restaurant.staffRoster.length >= rosterCap;
                const canHire =
                  !isReadOnly &&
                  !actionBusy &&
                  !fullRoster &&
                  activeGarden.balanceVnd >= cand.hireCostVnd;

                return (
                  <div
                    key={cand.candidateId}
                    className="paper-card rounded-2xl p-3 flex flex-col justify-between gap-2"
                    style={{ borderColor: rankColor.border }}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xl shrink-0">{cand.avatar}</span>
                          <div className="min-w-0">
                            <div className="font-display font-extrabold text-[13px] truncate">
                              {cand.name}
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap text-[10.5px]">
                              <span>
                                {ROLE_ICONS[cand.role]} {STAFF_ROLE_LABELS[cand.role].label}
                              </span>
                              <span
                                className="rounded-md border px-1.5 py-0.5 text-[9.5px] font-extrabold"
                                style={{
                                  background: rankColor.bg,
                                  color: rankColor.fg,
                                  borderColor: rankColor.border,
                                }}
                              >
                                Bậc {cand.rank} · {rankMeta.label}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0 font-num text-[10.5px]">
                          <div className="font-extrabold" style={{ color: 'var(--gold-deep)' }}>
                            {formatVnd(cand.hireCostVnd)}
                          </div>
                          <div style={{ color: 'var(--ink-muted)' }}>
                            Lương {formatVnd(cand.cycleSalaryVnd)}/c
                          </div>
                        </div>
                      </div>

                      {/* 4 Visible Base Stats */}
                      <div className="grid grid-cols-4 gap-1 text-center">
                        {STAT_KEYS.map((sk) => (
                          <div
                            key={sk}
                            className="rounded-lg border py-1 px-1"
                            style={{ borderColor: 'var(--paper-line)', background: 'var(--paper-bg)' }}
                          >
                            <div className="text-[9.5px]" style={{ color: 'var(--ink-muted)' }}>
                              {STAFF_STAT_LABELS[sk].label}
                            </div>
                            <div className="font-num font-extrabold text-[11.5px]">
                              {cand.stats[sk]}
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Visible Traits */}
                      <div className="flex flex-wrap gap-1">
                        {cand.traits.map((tid) => {
                          const tr = STAFF_TRAITS[tid];
                          if (!tr) return null;
                          return (
                            <span
                              key={tid}
                              title={tr.desc}
                              className="rounded-lg border px-2 py-0.5 text-[10px] font-bold"
                              style={{
                                background: 'rgba(255,255,255,0.45)',
                                borderColor: 'var(--paper-line)',
                              }}
                            >
                              {tr.icon} {tr.name} —{' '}
                              <span className="font-normal opacity-80">{tr.desc}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    {!isReadOnly && (
                      <button
                        type="button"
                        disabled={!canHire}
                        onClick={() =>
                          void dispatchRestaurantAction({
                            type: 'hire_staff',
                            candidateId: cand.candidateId,
                          })
                        }
                        className="game-btn w-full rounded-xl border-2 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-40"
                        style={{
                          background: 'var(--herb)',
                          borderColor: 'var(--wood-border)',
                        }}
                      >
                        {fullRoster
                          ? `Đầy đội ngũ (${rosterCap}/${rosterCap})`
                          : `🤝 Tuyển ngay · ${formatVnd(cand.hireCostVnd)}`}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: 3-ROLE STATION ASSIGNMENT */}
      {subTab === 'stations' && (
        <div className="space-y-2.5">
          {board.stations.length === 0 ? (
            <div className="paper-card rounded-2xl p-4 text-center text-xs" style={{ color: 'var(--ink-muted)' }}>
              Chưa đặt Bếp, Quầy Pha Chế hoặc Quầy Thu Ngân trên sàn!
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {board.stations.map((st) => {
                const roleLabel = STAFF_ROLE_LABELS[st.staffRole].label;
                const rolePool = restaurant.staffRoster.filter((m) => m.role === st.staffRole);
                return (
                  <div
                    key={st.itemUid}
                    className="paper-card rounded-2xl p-3 space-y-2"
                    style={{ borderColor: 'var(--paper-line)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-extrabold text-[13px]">
                        {ROLE_ICONS[st.staffRole]} {st.name}
                      </span>
                      <span className="font-num text-[10.5px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                        {st.slots.filter((sl) => Boolean(sl.occupant)).length}/{st.slots.length} {roleLabel}
                      </span>
                    </div>

                    {st.slots.length === 0 ? (
                      <div className="text-[11px] font-bold text-amber-700">
                        ⚠️ Bị chặn lối đứng trước trạm! Vào Xây dựng để dọn ô phía trước.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {st.slots.map((sl) => {
                          const occ = sl.occupant;
                          return (
                            <div
                              key={sl.slotIndex}
                              className="flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5"
                              style={{
                                borderColor: occ ? 'var(--herb)' : 'var(--paper-line)',
                                background: 'var(--paper-bg)',
                              }}
                            >
                              <span className="font-num text-[10.5px] font-extrabold opacity-75 shrink-0">
                                Slot #{sl.slotIndex + 1}
                              </span>
                              <select
                                disabled={isReadOnly || actionBusy}
                                value={occ?.id ?? ''}
                                onChange={(e) =>
                                  void dispatchRestaurantAction({
                                    type: 'assign_staff_slot',
                                    itemUid: st.itemUid,
                                    slotIndex: sl.slotIndex,
                                    staffId: e.target.value ? e.target.value : null,
                                  })
                                }
                                className="flex-1 min-w-0 rounded-lg border px-2 py-1 text-[11px] font-bold bg-white/80 text-stone-800"
                                style={{ borderColor: 'var(--paper-line)' }}
                              >
                                <option value="">— Trống —</option>
                                {rolePool.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.avatar} {m.name} (Bậc {m.rank} · ⚡{Math.round(m.energy)}% · x
                                    {computeStaffWorkSpeed(m).toFixed(2)})
                                    {m.station &&
                                    !(
                                      m.station.itemUid === st.itemUid &&
                                      m.station.slotIndex === sl.slotIndex
                                    )
                                      ? ` [${stationNameByUid.get(m.station.itemUid) ?? 'Trạm khác'}]`
                                      : ''}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
