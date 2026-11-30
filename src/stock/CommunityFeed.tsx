/**
 * @file src/stock/CommunityFeed.tsx
 * @brief Displays real-time Vietnamese market feeds (Simplize, Vietstock, CafeF, VnEconomy) with sentiment & links.
 */

import { useState } from 'react';
import { ExternalLink, Flame, MessageSquare, Newspaper, ThumbsUp, TrendingUp } from 'lucide-react';
import type { StockFeedItem } from '../../shared/types';

export interface CommunityFeedProps {
  /** Combined live feed items aggregated from real market APIs and RSS feeds. */
  feeds: StockFeedItem[];
  /** Currently inspected ticker symbol. */
  symbol: string;
  /** Optional wrapper layout classes (e.g. `flex-1 min-h-0` to stretch with parent viewport). */
  className?: string;
}

type FeedSourceFilter = 'all' | 'simplize' | 'vietstock' | 'cafef' | 'vneconomy';

/**
 * @brief Resolves human-readable label and badge styling for each feed source platform.
 * @param source Feed platform identifier.
 * @return Display label and DaisyUI badge CSS classes.
 */
function getSourceBadge(source: StockFeedItem['source']): { label: string; cls: string } {
  switch (source) {
    case 'simplize':
      return { label: 'Simplize', cls: 'badge-primary' };
    case 'vietstock':
      return { label: 'Vietstock', cls: 'badge-success' };
    case 'cafef':
      return { label: 'CafeF', cls: 'badge-warning' };
    case 'vneconomy':
      return { label: 'VnEconomy', cls: 'badge-info' };
    case 'fireant':
      return { label: 'FireAnt', cls: 'badge-warning' };
    case 'voz':
      return { label: 'VOZ f33', cls: 'badge-info' };
  }
}

/**
 * @brief Renders tabbed live news & sentiment feeds for the inspected Vietnamese stock ticker.
 * @param props Component properties.
 * @return CommunityFeed JSX element.
 */
export function CommunityFeed({ feeds, symbol, className = '' }: CommunityFeedProps) {
  const [sourceTab, setSourceTab] = useState<FeedSourceFilter>('all');

  const filtered = feeds.filter((f) => {
    if (sourceTab === 'all') return true;
    return f.source === sourceTab;
  });

  const isLiveFeed = feeds.some(
    (f) => f.source === 'simplize' || f.source === 'vietstock' || f.source === 'cafef' || f.source === 'vneconomy',
  );

  return (
    <div className={`flex flex-col border border-base-300 bg-base-100 rounded-sm overflow-hidden ${className}`}>
      {/* Feed Header Tabs */}
      <div className="flex shrink-0 flex-wrap min-h-7 items-center justify-between gap-1 border-b border-base-300 bg-base-200/70 px-2 py-1 text-[11px]">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setSourceTab('all')}
            className={`rounded-sm px-2 py-0.5 ${
              sourceTab === 'all' ? 'bg-base-100 font-semibold text-primary' : 'opacity-70 hover:opacity-100'
            }`}
          >
            All Live ({symbol})
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('simplize')}
            className={`flex items-center gap-1 rounded-sm px-2 py-0.5 ${
              sourceTab === 'simplize' ? 'bg-base-100 font-semibold text-primary' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <TrendingUp className="h-3 w-3 text-primary" />
            <span>Simplize</span>
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('vietstock')}
            className={`flex items-center gap-1 rounded-sm px-2 py-0.5 ${
              sourceTab === 'vietstock' ? 'bg-base-100 font-semibold text-success' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <Flame className="h-3 w-3 text-success" />
            <span>Vietstock</span>
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('cafef')}
            className={`flex items-center gap-1 rounded-sm px-2 py-0.5 ${
              sourceTab === 'cafef' ? 'bg-base-100 font-semibold text-warning' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <Newspaper className="h-3 w-3 text-warning" />
            <span>CafeF</span>
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('vneconomy')}
            className={`flex items-center gap-1 rounded-sm px-2 py-0.5 ${
              sourceTab === 'vneconomy' ? 'bg-base-100 font-semibold text-info' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <MessageSquare className="h-3 w-3 text-info" />
            <span>VnEconomy</span>
          </button>
        </div>

        <span className={`font-mono text-[10px] ${isLiveFeed ? 'text-success' : 'opacity-70'}`}>
          {isLiveFeed
            ? `● LIVE FILTER · ${symbol}`
            : feeds.length === 0
              ? `● LIVE FILTER · 0 tin khớp ${symbol}`
              : 'Offline Fallback'}
        </span>
      </div>

      {/* Feed Items */}
      <div className="divide-y divide-base-300/60 flex-1 min-h-0 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="p-6 text-center text-[11px] opacity-70">
            Chưa có bài viết nào chứa từ khóa <strong className="text-primary">{symbol}</strong> trên{' '}
            {sourceTab === 'all' ? 'Simplize / Vietstock / CafeF / VnEconomy' : sourceTab} (đã loại bỏ toàn bộ tin không liên quan).
          </div>
        ) : (
          filtered.map((item) => {
            const badge = getSourceBadge(item.source);
            const dt = new Date(item.publishedAt);
            const dateTimeText = Number.isFinite(dt.getTime())
              ? `${dt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })} ${dt.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}`
              : '';

            return (
              <div key={item.id} className="p-2.5 text-xs hover:bg-base-200/40 transition-colors">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`badge badge-xs rounded-sm ${badge.cls}`}>{badge.label}</span>
                    <span className="font-semibold text-[11px]">{item.author}</span>
                    <span
                      className={`badge badge-xs badge-outline rounded-sm ${
                        item.sentiment === 'bullish'
                          ? 'badge-success'
                          : item.sentiment === 'bearish'
                            ? 'badge-error'
                            : 'badge-ghost'
                      }`}
                    >
                      {item.sentiment === 'bullish'
                        ? 'Tích cực'
                        : item.sentiment === 'bearish'
                          ? 'Tiêu cực'
                          : 'Trung lập'}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] opacity-60 shrink-0">
                    {item.timeAgo ? `${item.timeAgo} · ${dateTimeText}` : dateTimeText}
                  </span>
                </div>

                {item.url ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-start gap-1 font-medium text-[12px] text-base-content hover:text-primary mb-0.5"
                  >
                    <span>{item.title}</span>
                    <ExternalLink className="h-3 w-3 shrink-0 mt-0.5 opacity-55 group-hover:opacity-100" />
                  </a>
                ) : (
                  <div className="font-medium text-[12px] text-base-content mb-0.5">{item.title}</div>
                )}

                <p className="text-[11px] opacity-75 leading-relaxed">{item.summary}</p>

                {(item.likes > 0 || item.replies > 0) && (
                  <div className="mt-1.5 flex items-center gap-3 text-[10px] opacity-60">
                    <span className="flex items-center gap-1">
                      <ThumbsUp className="h-3 w-3" /> {item.likes}
                    </span>
                    <span className="flex items-center gap-1">
                      <MessageSquare className="h-3 w-3" /> {item.replies} bình luận
                    </span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
