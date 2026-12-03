import { resolveCustomerType } from '@averoverse-restaurant';
import { X, Zap } from 'lucide-react';
import { selectActiveRestaurant, useBistroStore } from '../store/useBistroStore';

/**
 * @file bistro-3d/src/hud/TableActionBar.tsx
 * @brief Compact game-native contextual bar above BottomDock when a dining table is selected,
 *        allowing Rush Priority (⚡) and Owner Table Care (🍵 Greet / 🏃 Expedite).
 */

export function TableActionBar() {
  const restaurant = useBistroStore(selectActiveRestaurant);
  const visitingOwner = useBistroStore((s) => s.visitingOwner);
  const selectedTableIndex = useBistroStore((s) => s.selectedTableIndex);
  const setSelectedTableIndex = useBistroStore((s) => s.setSelectedTableIndex);
  const cozyMode = useBistroStore((s) => s.cozyMode);
  const activeDrawer = useBistroStore((s) => s.activeDrawer);
  const authModalOpen = useBistroStore((s) => s.authModalOpen);
  const buildMode = useBistroStore((s) => s.buildMode);
  const actionBusy = useBistroStore((s) => s.actionBusy);
  const dispatchRestaurantAction = useBistroStore((s) => s.dispatchRestaurantAction);

  const hidden =
    selectedTableIndex === null ||
    cozyMode ||
    Boolean(activeDrawer) ||
    authModalOpen ||
    buildMode;

  if (hidden) return null;

  const tbl = restaurant.tables.find((t) => t.index === selectedTableIndex);
  if (!tbl) return null;

  const activeOrder = tbl.activeOrderId
    ? restaurant.orders.find((o) => o.id === tbl.activeOrderId)
    : undefined;
  const custType = tbl.customerType ?? resolveCustomerType(tbl.customerName);
  const archetypeBadge =
    custType === 'critic'
      ? '🎩 VIP Critic'
      : custType === 'tourist'
        ? '🧳 Khách Tây'
        : '🙂 Khách';

  const statusLabel =
    tbl.status === 'empty'
      ? 'Bàn trống'
      : tbl.status === 'dirty'
        ? 'Bàn bẩn · Nhân viên đang ra dọn'
        : tbl.status === 'eating'
          ? `Đang ăn (${tbl.eatRemainingSec.toFixed(0)}s)`
          : activeOrder?.status === 'queued'
            ? 'Chờ bếp'
            : activeOrder?.status === 'cooking'
              ? 'Đang nấu'
              : activeOrder?.status === 'ready'
                ? 'Chờ bưng'
                : 'Đang bưng';

  const isExpedite = activeOrder?.status === 'ready' || activeOrder?.status === 'serving';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-20 flex justify-center px-3 safe-bottom">
      <div
        className="pointer-events-auto game-pill flex flex-wrap items-center gap-2.5 rounded-2xl border-2 px-3 py-2 shadow-2xl"
        style={{
          background: 'var(--hud-pill-bg)',
          color: 'var(--hud-pill-text)',
          borderColor: activeOrder?.priority ? 'var(--gold)' : 'var(--hud-pill-border)',
        }}
      >
        <div className="flex items-center gap-2">
          <span
            className="rounded-lg px-2 py-0.5 font-num text-xs font-extrabold"
            style={{ background: 'var(--gold)', color: 'var(--gold-text)' }}
          >
            Bàn #{tbl.index}
          </span>

          {tbl.status === 'empty' ? (
            <span className="text-xs font-bold opacity-80">Đang trống · Sẵn sàng đón khách</span>
          ) : tbl.status === 'dirty' ? (
            <span className="text-xs font-bold text-amber-300">
              🧽 Bàn bẩn · Nhân viên chạy bàn đang tự ra dọn
            </span>
          ) : (
            <>
              <div className="flex flex-col leading-tight">
                <div className="flex items-center gap-1.5 text-xs font-extrabold">
                  <span>{tbl.customerName ?? 'Khách'}</span>
                  <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-bold">
                    {archetypeBadge}
                  </span>
                  {activeOrder?.priority && (
                    <span className="rounded-md bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-300">
                      ⚡ Ưu tiên
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-[11px] opacity-85">
                  <span className="font-semibold text-amber-200">{activeOrder?.dishName ?? ''}</span>
                  <span>· {statusLabel}</span>
                  {tbl.status === 'waiting_order' && (
                    <span className="font-num font-bold">
                      · {Math.round(tbl.patiencePct)}%
                    </span>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {!visitingOwner && tbl.status === 'waiting_order' && activeOrder && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={actionBusy}
              onClick={() =>
                void dispatchRestaurantAction({ type: 'prioritize_order', tableIndex: tbl.index })
              }
              className="game-btn flex items-center gap-1 rounded-xl border-2 px-2.5 py-1 text-[11px] font-extrabold disabled:opacity-45"
              style={{
                background: activeOrder.priority ? 'var(--gold)' : 'rgba(255,255,255,0.1)',
                color: activeOrder.priority ? 'var(--gold-text)' : 'var(--hud-pill-text)',
                borderColor: activeOrder.priority ? 'var(--wood-border)' : 'var(--hud-pill-border)',
              }}
              title="Ưu tiên lên đầu hàng bếp & phục vụ (+15% tốc độ)"
            >
              <Zap className="h-3 w-3" />
              <span>{activeOrder.priority ? 'Đang ưu tiên' : 'Ưu tiên'}</span>
            </button>

            <button
              type="button"
              disabled={actionBusy || Boolean(activeOrder.assistedByOwner)}
              onClick={() =>
                void dispatchRestaurantAction({ type: 'assist_table', tableIndex: tbl.index })
              }
              className="game-btn rounded-xl border-2 px-2.5 py-1 text-[11px] font-extrabold text-white disabled:opacity-45"
              style={{
                background: activeOrder.assistedByOwner ? 'var(--wood-light)' : 'var(--herb)',
                borderColor: 'var(--wood-border)',
              }}
              title={
                activeOrder.assistedByOwner
                  ? 'Đơn này đã được chủ quán chăm sóc'
                  : isExpedite
                    ? 'Phụ bưng nhanh & +10% kiên nhẫn'
                    : 'Chăm sóc bàn (+18% kiên nhẫn)'
              }
            >
              {activeOrder.assistedByOwner
                ? '✓ Đã hỗ trợ'
                : isExpedite
                  ? '🏃 Phụ bưng'
                  : '🍵 Chăm sóc +18%'}
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setSelectedTableIndex(null)}
          className="rounded-lg p-1 opacity-70 hover:bg-white/10 hover:opacity-100"
          title="Đóng"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
