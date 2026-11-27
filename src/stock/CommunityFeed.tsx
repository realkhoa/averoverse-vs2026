import { useState } from 'react';
import { Flame, MessageSquare, ThumbsUp } from 'lucide-react';
import type { StockFeedItem } from '../../shared/types';

/**
 * @file src/stock/CommunityFeed.tsx
 * @brief Displays FireAnt and VOZ f33 community feeds with sentiment badges for the inspected ticker.
 */

export interface CommunityFeedProps {
  /** Combined feed items from FireAnt and VOZ. */
  feeds: StockFeedItem[];
  /** Currently inspected ticker symbol. */
  symbol: string;
}

/**
 * @brief Renders tabbed FireAnt and VOZ feeds for a stock ticker.
 * @param props Component properties.
 * @return CommunityFeed JSX element.
 */
export function CommunityFeed({ feeds, symbol }: CommunityFeedProps) {
  const [sourceTab, setSourceTab] = useState<'all' | 'fireant' | 'voz'>('all');

  const filtered = feeds.filter((f) => sourceTab === 'all' || f.source === sourceTab);

  return (
    <div className="flex flex-col border border-base-300 bg-base-100 rounded-sm overflow-hidden">
      {/* Feed Header Tabs */}
      <div className="flex h-7 items-center justify-between border-b border-base-300 bg-base-200/70 px-2 text-[11px]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSourceTab('all')}
            className={`rounded-sm px-2 py-0.5 ${
              sourceTab === 'all' ? 'bg-base-100 font-semibold text-primary' : 'opacity-70 hover:opacity-100'
            }`}
          >
            All Feeds ({symbol})
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('fireant')}
            className={`flex items-center gap-1 rounded-sm px-2 py-0.5 ${
              sourceTab === 'fireant' ? 'bg-base-100 font-semibold text-warning' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <Flame className="h-3 w-3 text-warning" />
            <span>FireAnt</span>
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('voz')}
            className={`flex items-center gap-1 rounded-sm px-2 py-0.5 ${
              sourceTab === 'voz' ? 'bg-base-100 font-semibold text-info' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <MessageSquare className="h-3 w-3 text-info" />
            <span>VOZ f33</span>
          </button>
        </div>
      </div>

      {/* Feed Items */}
      <div className="divide-y divide-base-300/60 max-h-64 overflow-y-auto">
        {filtered.map((item) => (
          <div key={item.id} className="p-2.5 text-xs hover:bg-base-200/40 transition-colors">
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-1.5">
                <span
                  className={`badge badge-xs rounded-sm ${
                    item.source === 'fireant' ? 'badge-warning' : 'badge-info'
                  }`}
                >
                  {item.source === 'fireant' ? 'FireAnt' : 'VOZ'}
                </span>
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
                    ? 'Bìm bịp'
                    : item.sentiment === 'bearish'
                      ? 'Chim lợn'
                      : 'Trung lập'}
                </span>
              </div>
              <span className="font-mono text-[10px] opacity-55">
                {new Date(item.publishedAt).toLocaleTimeString('en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                })}
              </span>
            </div>
            <div className="font-medium text-[12px] text-base-content mb-0.5">{item.title}</div>
            <p className="text-[11px] opacity-75 leading-relaxed">{item.summary}</p>
            <div className="mt-1.5 flex items-center gap-3 text-[10px] opacity-60">
              <span className="flex items-center gap-1">
                <ThumbsUp className="h-3 w-3" /> {item.likes}
              </span>
              <span className="flex items-center gap-1">
                <MessageSquare className="h-3 w-3" /> {item.replies} bình luận
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
