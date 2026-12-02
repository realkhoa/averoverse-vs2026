import { getRestaurantState } from '@averoverse-restaurant';
import { useMemo, useState } from 'react';
import { useBistroStore } from '../../store/useBistroStore';
import { formatVnd } from '../format';

/**
 * @file bistro-3d/src/hud/panels/SocialReviewsPanel.tsx
 * @brief 2-page Bistro Folio spread: Guestbook Reviews (left) & Postcard Neighbor Directory with Player/Bot filter (right).
 */

function isBotAccount(username: string, displayName: string): boolean {
  return username.toLowerCase().startsWith('bot_') || displayName.includes('(Bot)');
}

export function SocialReviewsPanel() {
  const activeGarden = useBistroStore((s) => s.visitingState ?? s.gardenState);
  const neighbors = useBistroStore((s) => s.neighbors);
  const enterVisit = useBistroStore((s) => s.enterVisit);
  const [filter, setFilter] = useState<'all' | 'players' | 'bots'>('all');

  const restaurant = useMemo(
    () => getRestaurantState(activeGarden.restaurant),
    [activeGarden.restaurant],
  );
  const reviews = restaurant.reviews ?? [];

  const filteredNeighbors = useMemo(
    () =>
      neighbors.filter((n) => {
        const isBot = isBotAccount(n.username, n.displayName);
        if (filter === 'players') return !isBot;
        if (filter === 'bots') return isBot;
        return true;
      }),
    [neighbors, filter],
  );

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
      {/* Left Page: Guestbook Reviews */}
      <div className="space-y-2.5 md:border-r md:pr-4" style={{ borderColor: 'var(--paper-line)' }}>
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b pb-1.5"
          style={{ borderColor: 'var(--paper-line)' }}
        >
          <span className="font-display text-sm font-extrabold">
            📖 Sổ Lưu Bút ({restaurant.rating.toFixed(2)}★)
          </span>
          <span
            className="wax-stamp"
            style={{ color: restaurant.rating >= 4.5 ? 'var(--herb)' : 'var(--gold-deep)' }}
          >
            {restaurant.rating >= 4.5 ? 'CHUẨN +12% TIP' : 'TIP +5% (< 4.5★)'}
          </span>
        </div>

        <div className="space-y-2 max-h-[380px] overflow-y-auto hud-scroll pr-1">
          {reviews.length === 0 ? (
            <div className="paper-card rounded-2xl p-5 text-center" style={{ color: 'var(--ink-muted)' }}>
              Chưa có đánh giá nào. Hãy phục vụ khách để nhận lưu bút!
            </div>
          ) : (
            reviews.map((rev) => (
              <div
                key={rev.id}
                className="paper-card rounded-2xl p-2.5 flex items-center justify-between gap-2"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-num font-bold" style={{ color: rev.stars >= 4 ? '#d97706' : 'var(--wax)' }}>
                      {'★'.repeat(rev.stars)}
                    </span>
                    <strong className="truncate">{rev.customerName}</strong>
                    <span
                      className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                      style={{
                        background: 'var(--paper-bg)',
                        border: '1px solid var(--paper-line)',
                      }}
                    >
                      {rev.dishName}
                    </span>
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    {rev.comment}
                  </div>
                </div>

                {rev.tipVnd > 0 ? (
                  <span
                    className="font-num rounded-lg px-2 py-1 text-[10px] font-extrabold shrink-0"
                    style={{
                      background: 'var(--herb-soft)',
                      color: 'var(--herb)',
                      border: '1px solid var(--herb)',
                    }}
                  >
                    +{formatVnd(rev.tipVnd)}
                  </span>
                ) : (
                  <span className="wax-stamp shrink-0" style={{ color: 'var(--wax)' }}>
                    KHÔNG TIP
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Right Page: Postcard Neighbor Directory */}
      <div className="space-y-2.5">
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b pb-1.5"
          style={{ borderColor: 'var(--paper-line)' }}
        >
          <span className="font-display text-sm font-extrabold">
            🏘️ Phố Ẩm Thực ({filteredNeighbors.length})
          </span>
          <div className="flex gap-1 text-[10px] font-bold">
            {(
              [
                { id: 'all', lbl: 'Tất cả' },
                { id: 'players', lbl: 'Người chơi' },
                { id: 'bots', lbl: 'Bot' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className="rounded-lg border px-2 py-0.5"
                style={{
                  background: filter === f.id ? 'var(--gold)' : 'transparent',
                  color: filter === f.id ? 'var(--gold-text)' : 'var(--ink-muted)',
                  borderColor: 'var(--paper-line)',
                }}
              >
                {f.lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 max-h-[380px] overflow-y-auto hud-scroll pr-1">
          {filteredNeighbors.length === 0 ? (
            <div className="paper-card rounded-2xl p-5 text-center" style={{ color: 'var(--ink-muted)' }}>
              Không có nhà hàng phù hợp bộ lọc.
            </div>
          ) : (
            filteredNeighbors.map((n) => {
              const isBot = isBotAccount(n.username, n.displayName);
              return (
                <div
                  key={n.ownerId}
                  className="paper-card rounded-2xl p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="truncate">{n.displayName}</strong>
                      <span className="font-num text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                        @{n.username}
                      </span>
                      <span
                        className="rounded px-1 py-0.2 text-[9px] font-extrabold"
                        style={{
                          background: isBot ? 'var(--paper-bg)' : 'var(--herb-soft)',
                          color: isBot ? 'var(--ink-muted)' : 'var(--herb)',
                          border: `1px solid ${isBot ? 'var(--paper-line)' : 'var(--herb)'}`,
                        }}
                      >
                        {isBot ? 'BOT' : 'PLAYER'}
                      </span>
                    </div>
                    <div className="font-num text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                      Lv.{n.restaurantLevel ?? 1} · ★ {(n.restaurantRating ?? 4.5).toFixed(1)} · Phục vụ{' '}
                      {n.restaurantTotalServed ?? 0} lượt
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void enterVisit(n.ownerId)}
                    className="game-btn shrink-0 rounded-xl border-2 px-3 py-1.5 text-[11px] font-extrabold text-white"
                    style={{
                      background: 'var(--ceramic)',
                      borderColor: 'var(--wood-border)',
                    }}
                  >
                    Thăm 3D →
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
