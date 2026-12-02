import { getRestaurantState } from '@averoverse-restaurant';
import { X } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useBistroStore, type BistroDrawerTab } from '../store/useBistroStore';
import { HOTBAR_ITEMS } from './BottomDock';
import { formatVnd } from './format';
import { FridgeMarketPanel } from './panels/FridgeMarketPanel';
import { MenuPanel } from './panels/MenuPanel';
import { RoiDashboardPanel } from './panels/RoiDashboardPanel';
import { SocialReviewsPanel } from './panels/SocialReviewsPanel';
import { StaffGachaPanel } from './panels/StaffGachaPanel';
import { UpgradesQuestsPanel } from './panels/UpgradesQuestsPanel';

/**
 * @file bistro-3d/src/hud/DrawerSheet.tsx
 * @brief Centered "Bistro Folio" 2-page book modal with Bookmark tabs + Kitchen Ticket table inspector.
 */

const TITLES: Record<Exclude<BistroDrawerTab, null>, { icon: string; title: string }> = {
  fridge: { icon: '🧊', title: 'Kho Lạnh & Chợ Đầu Mối Market' },
  menu: { icon: '📜', title: 'Thực Đơn Nhà Hàng (La Carte)' },
  gacha: { icon: '👨‍🍳', title: 'Đội Ngũ Bếp & Gacha Chiêu Mộ' },
  upgrades: { icon: '🛠️', title: 'Bảng Ghim Nhiệm Vụ & Xây Dựng' },
  roi: { icon: '📒', title: 'Sổ Kế Toán Thu Chi & ROI' },
  social: { icon: '⭐', title: 'Sổ Lưu Bút & Phố Ẩm Thực' },
};

export function DrawerSheet() {
  const activeDrawer = useBistroStore((s) => s.activeDrawer);
  const setActiveDrawer = useBistroStore((s) => s.setActiveDrawer);
  const selectedTableIndex = useBistroStore((s) => s.selectedTableIndex);
  const setSelectedTableIndex = useBistroStore((s) => s.setSelectedTableIndex);
  const activeGarden = useBistroStore((s) => s.visitingState ?? s.gardenState);
  const feedback = useBistroStore((s) => s.feedback);
  const clearFeedback = useBistroStore((s) => s.clearFeedback);
  const cozyMode = useBistroStore((s) => s.cozyMode);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => clearFeedback(), 4200);
    return () => clearTimeout(t);
  }, [feedback, clearFeedback]);

  const restaurant = useMemo(
    () => getRestaurantState(activeGarden.restaurant),
    [activeGarden.restaurant],
  );
  const selectedTable = useMemo(
    () =>
      selectedTableIndex !== null
        ? restaurant.tables.find((t) => t.index === selectedTableIndex) ?? null
        : null,
    [restaurant.tables, selectedTableIndex],
  );
  const selectedOrder = useMemo(
    () =>
      selectedTable?.activeOrderId
        ? restaurant.orders.find((o) => o.id === selectedTable.activeOrderId) ?? null
        : null,
    [restaurant.orders, selectedTable],
  );

  if (cozyMode) return null;

  return (
    <>
      {/* Tactile Action Feedback Toast */}
      {feedback && (
        <div className="pointer-events-none fixed top-16 left-1/2 z-50 w-full max-w-md -translate-x-1/2 px-3">
          <div
            className="pointer-events-auto flex items-center justify-between gap-2 rounded-2xl border-2 px-3.5 py-2 text-xs font-bold shadow-2xl"
            style={{
              background: feedback.ok ? 'var(--herb)' : 'var(--wax)',
              color: '#ffffff',
              borderColor: 'var(--wood-border)',
            }}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={clearFeedback}
              className="rounded-lg bg-black/20 px-2 py-0.5 text-[10px] hover:bg-black/35"
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {/* Compact Kitchen Ticket (Table Inspector) */}
      {selectedTable && !activeDrawer && (
        <div className="folio-shell fixed right-3 top-16 z-30 w-64 rounded-2xl p-1.5">
          <div className="folio-page rounded-xl p-3 text-xs space-y-2">
            <div
              className="flex items-center justify-between border-b pb-1.5"
              style={{ borderColor: 'var(--paper-line)' }}
            >
              <span className="font-display text-sm font-extrabold">
                📌 Phiếu Bàn #{selectedTable.index}
              </span>
              <button
                type="button"
                onClick={() => setSelectedTableIndex(null)}
                className="rounded-lg p-1 hover:bg-black/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {selectedTable.status === 'empty' ? (
              <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                Bàn trống, sẵn sàng đón lượt khách mới.
              </div>
            ) : (
              <div className="space-y-1.5 text-[11px]">
                <div>
                  Khách: <strong>{selectedTable.customerName}</strong>
                </div>
                {selectedOrder && (
                  <div className="font-semibold" style={{ color: 'var(--ceramic)' }}>
                    {selectedOrder.dishName} ({formatVnd(selectedOrder.priceVnd)})
                  </div>
                )}
                {selectedTable.status === 'waiting_order' ? (
                  <div className="space-y-1 pt-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span>Kiên nhẫn</span>
                      <span className="font-num font-bold">
                        {Math.round(selectedTable.patiencePct)}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-black/15">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${selectedTable.patiencePct}%`,
                          background: selectedTable.patiencePct < 35 ? 'var(--wax)' : 'var(--gold)',
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="font-num font-bold" style={{ color: 'var(--herb)' }}>
                    🍽️ Đang thưởng thức · {selectedTable.eatRemainingSec.toFixed(1)}s
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Centered Bistro Folio (2-Page Leather Book Modal) */}
      {activeDrawer && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-2 sm:p-5 backdrop-blur-xs"
          onClick={() => setActiveDrawer(null)}
        >
          <div
            className="relative flex h-[min(620px,82dvh)] w-full max-w-5xl items-stretch"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Left Protruding Bookmark Tabs (Desktop) */}
            <div className="hidden sm:flex flex-col justify-center gap-1.5 -mr-1 z-10 py-4">
              {HOTBAR_ITEMS.map((t) => {
                const isActive = activeDrawer === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveDrawer(t.id)}
                    title={t.label}
                    className="flex items-center gap-1.5 rounded-l-xl border-2 border-r-0 px-2.5 py-2 text-xs font-display font-bold transition-transform"
                    style={{
                      background: isActive ? 'var(--paper-bg)' : 'var(--wood-light)',
                      color: isActive ? 'var(--ink-main)' : '#f6ebd6',
                      borderColor: 'var(--wood-border)',
                      transform: isActive ? 'translateX(0px)' : 'translateX(6px)',
                    }}
                  >
                    <span>{t.emoji}</span>
                    <span className="hidden md:inline whitespace-nowrap">{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Leather Folio Shell */}
            <section className="folio-shell flex min-w-0 flex-1 flex-col rounded-3xl p-2 sm:p-2.5">
              {/* Book Header */}
              <div className="flex shrink-0 items-center justify-between px-3 py-1.5 text-amber-100">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base">{TITLES[activeDrawer].icon}</span>
                  <h2 className="truncate font-display text-sm sm:text-base font-extrabold tracking-wide">
                    {TITLES[activeDrawer].title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveDrawer(null)}
                  className="game-btn shrink-0 rounded-xl border-2 px-2.5 py-1 text-xs font-extrabold text-white"
                  style={{ background: 'var(--wax)', borderColor: 'var(--wood-border)' }}
                >
                  ✕ Đóng
                </button>
              </div>

              {/* Mobile Compact Bookmarks */}
              <div className="flex sm:hidden gap-1 px-2 pb-1.5 overflow-x-auto shrink-0">
                {HOTBAR_ITEMS.map((t) => {
                  const isActive = activeDrawer === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveDrawer(t.id)}
                      className="shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-display font-bold"
                      style={{
                        background: isActive ? 'var(--gold)' : 'var(--wood-light)',
                        color: isActive ? 'var(--gold-text)' : '#f6ebd6',
                        borderColor: 'var(--wood-border)',
                      }}
                    >
                      {t.emoji} {t.label}
                    </button>
                  );
                })}
              </div>

              {/* Parchment Spread */}
              <div className="folio-page flex-1 overflow-y-auto rounded-2xl p-3 sm:p-4 hud-scroll">
                {activeDrawer === 'fridge' && <FridgeMarketPanel />}
                {activeDrawer === 'menu' && <MenuPanel />}
                {activeDrawer === 'gacha' && <StaffGachaPanel />}
                {activeDrawer === 'upgrades' && <UpgradesQuestsPanel />}
                {activeDrawer === 'roi' && <RoiDashboardPanel />}
                {activeDrawer === 'social' && <SocialReviewsPanel />}
              </div>
            </section>
          </div>
        </div>
      )}
    </>
  );
}
