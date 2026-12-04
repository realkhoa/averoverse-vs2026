import {
  computeStaffWorkSpeed,
  getStationSlotBoard,
  STAFF_RANK_META,
  STAFF_ROLE_LABELS,
  type StaffRank,
} from '@averoverse-restaurant';
import { Plus, UserMinus, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { selectActiveRestaurant, useBistroStore } from '../store/useBistroStore';

/**
 * @file bistro-3d/src/hud/StationSlotPanel.tsx
 * @brief Live Mode floating panel when clicking a Stove, Drink Bar, or Register:
 *        displays each physical work slot, lets you click a slot to pick from available staff
 *        (Chef / Barista / Waiter), or remove/swap the current occupant.
 */

const RANK_COLOR: Record<StaffRank, string> = {
  4: '#f59e0b',
  3: '#c084fc',
  2: '#38bdf8',
  1: '#d6d3d1',
};

export function StationSlotPanel() {
  const restaurant = useBistroStore(selectActiveRestaurant);
  const visitingOwner = useBistroStore((s) => s.visitingOwner);
  const selectedStationUid = useBistroStore((s) => s.selectedStationUid);
  const setSelectedStationUid = useBistroStore((s) => s.setSelectedStationUid);
  const cozyMode = useBistroStore((s) => s.cozyMode);
  const activeDrawer = useBistroStore((s) => s.activeDrawer);
  const authModalOpen = useBistroStore((s) => s.authModalOpen);
  const buildMode = useBistroStore((s) => s.buildMode);
  const actionBusy = useBistroStore((s) => s.actionBusy);
  const dispatchRestaurantAction = useBistroStore((s) => s.dispatchRestaurantAction);

  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number | null>(null);

  const board = useMemo(() => getStationSlotBoard(restaurant), [restaurant]);
  const station = useMemo(
    () => board.stations.find((s) => s.itemUid === selectedStationUid) ?? null,
    [board.stations, selectedStationUid],
  );

  // Reset picked slot when switching to a different station
  useEffect(() => {
    setSelectedSlotIdx(null);
  }, [selectedStationUid]);

  const hidden =
    selectedStationUid === null ||
    !station ||
    cozyMode ||
    Boolean(activeDrawer) ||
    authModalOpen ||
    buildMode;

  if (hidden || !station) return null;

  const isReadOnly = Boolean(visitingOwner);
  const roleIcon = station.role === 'stove' ? '🍳' : station.role === 'drinkBar' ? '🍹' : '💳';
  const roleTitle = STAFF_ROLE_LABELS[station.staffRole].label;
  const filledCount = station.slots.filter((sl) => Boolean(sl.occupant)).length;

  const freePool =
    station.staffRole === 'chef'
      ? board.availableChefs
      : station.staffRole === 'barista'
        ? board.availableBaristas
        : board.availableWaiters;
  const stationNameByUid = new Map(board.stations.map((s) => [s.itemUid, s.name]));
  const stationedElsewhere = restaurant.staffRoster.filter(
    (m) =>
      m.role === station.staffRole &&
      m.station &&
      !(m.station.itemUid === station.itemUid && m.station.slotIndex === selectedSlotIdx),
  );

  const activeSlot =
    selectedSlotIdx !== null
      ? station.slots.find((sl) => sl.slotIndex === selectedSlotIdx) ?? null
      : null;

  const assignToSlot = async (slotIndex: number, staffId: string | null) => {
    await dispatchRestaurantAction({
      type: 'assign_staff_slot',
      itemUid: station.itemUid,
      slotIndex,
      staffId,
    });
    setSelectedSlotIdx(null);
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-20 flex justify-center px-3 safe-bottom">
      <div
        className="pointer-events-auto game-pill flex flex-col gap-2 rounded-2xl border-2 px-3 py-2.5 shadow-2xl max-w-xl w-full sm:w-auto sm:min-w-[360px]"
        style={{
          background: 'var(--hud-pill-bg)',
          color: 'var(--hud-pill-text)',
          borderColor: 'var(--gold)',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="rounded-lg px-2 py-0.5 text-xs font-extrabold shrink-0"
              style={{ background: 'var(--gold)', color: 'var(--gold-text)' }}
            >
              {roleIcon} {station.name}
            </span>
            <span className="font-num text-[11px] font-bold opacity-85 shrink-0">
              {filledCount}/{station.slots.length} slot {roleTitle}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSelectedStationUid(null)}
            aria-label="Đóng bảng slot"
            className="rounded-lg p-1 opacity-75 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Station Physical Slots */}
        {station.slots.length === 0 ? (
          <div className="text-[11px] font-bold text-amber-300">
            ⚠️ Vị trí đứng trước {station.name} đang bị chặn lối! Vào Xây dựng để dọn ô phía trước.
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {station.slots.map((sl) => {
              const occ = sl.occupant;
              const isPicked = selectedSlotIdx === sl.slotIndex;
              return (
                <div
                  key={sl.slotIndex}
                  className="flex items-center gap-1 rounded-xl border-2 px-2 py-1 text-[11px] font-bold transition"
                  style={{
                    background: isPicked
                      ? 'rgba(235, 161, 49, 0.22)'
                      : occ
                        ? 'rgba(255, 255, 255, 0.08)'
                        : 'rgba(255, 255, 255, 0.03)',
                    borderColor: isPicked
                      ? 'var(--gold)'
                      : occ
                        ? 'var(--herb)'
                        : 'var(--hud-pill-border)',
                  }}
                >
                  <button
                    type="button"
                    disabled={isReadOnly || actionBusy}
                    onClick={() =>
                      setSelectedSlotIdx((curr) => (curr === sl.slotIndex ? null : sl.slotIndex))
                    }
                    className="flex items-center gap-1.5 text-left disabled:opacity-60"
                    title={
                      occ
                        ? `${occ.name} (Bậc ${occ.rank} · ${STAFF_RANK_META[occ.rank].label} · ⚡${Math.round(occ.energy)}% · x${computeStaffWorkSpeed(occ).toFixed(2)}) — Bấm để đổi`
                        : `Bấm để chọn ${roleTitle} vào Slot #${sl.slotIndex + 1}`
                    }
                  >
                    <span className="font-num text-[10px] opacity-65">#{sl.slotIndex + 1}</span>
                    {occ ? (
                      <>
                        <span>{occ.avatar}</span>
                        <span className="truncate max-w-[110px]">{occ.name}</span>
                        <span
                          className="font-num text-[10px] font-extrabold"
                          style={{ color: RANK_COLOR[occ.rank] ?? '#d6d3d1' }}
                        >
                          B{occ.rank} · ⚡{Math.round(occ.energy)}%
                        </span>
                      </>
                    ) : (
                      <span className="flex items-center gap-1 text-amber-200">
                        <Plus className="h-3 w-3" />
                        <span>Trống</span>
                      </span>
                    )}
                  </button>

                  {occ && !isReadOnly && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void assignToSlot(sl.slotIndex, null)}
                      title="Gỡ nhân viên khỏi slot"
                      className="ml-0.5 rounded p-0.5 text-rose-300 hover:bg-rose-500/25 disabled:opacity-40"
                    >
                      <UserMinus className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Available Staff Picker for selected slot */}
        {activeSlot && !isReadOnly && (
          <div className="border-t border-white/15 pt-2 space-y-1.5">
            <div className="flex items-center justify-between text-[10.5px] font-bold text-amber-200">
              <span>
                Chọn {roleTitle} cho Slot #{activeSlot.slotIndex + 1}
                {activeSlot.occupant ? ` (thay ${activeSlot.occupant.name})` : ''}:
              </span>
              <button
                type="button"
                onClick={() => setSelectedSlotIdx(null)}
                className="text-[10px] underline opacity-75 hover:opacity-100"
              >
                Đóng chọn
              </button>
            </div>

            {freePool.length === 0 && stationedElsewhere.length === 0 ? (
              <div className="text-[11px] opacity-75">
                Không có {roleTitle} khả dụng.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-0.5">
                {freePool.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void assignToSlot(activeSlot.slotIndex, m.id)}
                    className="flex items-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] font-bold transition hover:brightness-115 active:scale-95 disabled:opacity-45"
                    style={{
                      background: 'rgba(34, 197, 94, 0.16)',
                      borderColor: 'var(--herb)',
                    }}
                  >
                    <span>{m.avatar}</span>
                    <span>{m.name}</span>
                    <span
                      className="font-num text-[10px] font-extrabold"
                      style={{ color: RANK_COLOR[m.rank] ?? '#d6d3d1' }}
                    >
                      B{m.rank} · ⚡{Math.round(m.energy)}% · x{computeStaffWorkSpeed(m).toFixed(2)}
                    </span>
                  </button>
                ))}

                {stationedElsewhere.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void assignToSlot(activeSlot.slotIndex, m.id)}
                    className="flex items-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] font-bold opacity-80 transition hover:opacity-100 active:scale-95 disabled:opacity-45"
                    style={{
                      background: 'rgba(255, 255, 255, 0.06)',
                      borderColor: 'var(--hud-pill-border)',
                    }}
                    title={`Đang ở ${stationNameByUid.get(m.station?.itemUid ?? '') ?? 'vị trí khác'} — Bấm để chuyển sang đây`}
                  >
                    <span>{m.avatar}</span>
                    <span>{m.name}</span>
                    <span
                      className="font-num text-[10px] font-extrabold"
                      style={{ color: RANK_COLOR[m.rank] ?? '#d6d3d1' }}
                    >
                      B{m.rank} · ⚡{Math.round(m.energy)}%
                    </span>
                    <span className="text-[9.5px] opacity-70">
                      (chuyển)
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
