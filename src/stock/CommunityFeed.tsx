/**
 * @file src/stock/CommunityFeed.tsx
 * @brief Displays real-time Vietnamese market feeds (Simplize, Vietstock, CafeF, VnEconomy) with sentiment & links.
 */

import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Flame, MessageSquare, Newspaper, Send, ThumbsUp, TrendingUp, Users } from 'lucide-react';
import type { AuthUser, StockCommentItem, StockFeedItem } from '../../shared/types';
import { UiIcon } from '../components/StealthPrimitives';
import { fetchStockComments, postStockComment } from '../services/workerApi';
import { useStealthFormatter } from '../utils/stealthText';

export interface CommunityFeedProps {
  /** Combined live feed items aggregated from real market APIs and RSS feeds. */
  feeds: StockFeedItem[];
  /** Currently inspected ticker symbol. */
  symbol: string;
  /** Signed-in user record if logged in (enables posting to D1 community discussion). */
  currentUser?: AuthUser | null;
  /** Callback to open Auth modal for guests wanting to comment. */
  onOpenAuthModal?: () => void;
  /** Optional wrapper layout classes (e.g. `flex-1 min-h-0` to stretch with parent viewport). */
  className?: string;
}

type FeedSourceFilter = 'all' | 'simplize' | 'vietstock' | 'cafef' | 'vneconomy' | 'community';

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
 * @brief Renders tabbed live news feeds and per-ticker D1 community discussion for Vietnamese stocks.
 * @param props Component properties.
 * @return CommunityFeed JSX element.
 */
export function CommunityFeed({
  feeds,
  symbol,
  currentUser,
  onOpenAuthModal,
  className = '',
}: CommunityFeedProps) {
  const fmtUi = useStealthFormatter();
  const [sourceTab, setSourceTab] = useState<FeedSourceFilter>('all');
  const [comments, setComments] = useState<StockCommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentBody, setCommentBody] = useState('');
  const [commentSentiment, setCommentSentiment] = useState<'bullish' | 'bearish' | 'neutral'>('bullish');
  const [posting, setPosting] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);

  const loadComments = useCallback(async () => {
    setLoadingComments(true);
    setCommentError(null);
    try {
      const list = await fetchStockComments(symbol);
      setComments(list);
    } catch (err) {
      setCommentError(err instanceof Error ? err.message : 'Không tải được bình luận');
    } finally {
      setLoadingComments(false);
    }
  }, [symbol]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  /**
   * @brief Submits a new D1 community comment for the active ticker symbol.
   * @param e Form submit event.
   */
  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onOpenAuthModal?.();
      return;
    }
    const trimmed = commentBody.trim();
    if (!trimmed) return;
    setPosting(true);
    setCommentError(null);
    try {
      const created = await postStockComment(symbol, commentSentiment, trimmed);
      setComments((prev) => [created, ...prev]);
      setCommentBody('');
    } catch (err) {
      setCommentError(err instanceof Error ? err.message : 'Gửi bình luận thất bại');
    } finally {
      setPosting(false);
    }
  };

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
            onClick={() => setSourceTab('community')}
            className={`flex items-center gap-1 rounded-sm px-2 py-0.5 ${
              sourceTab === 'community' ? 'bg-base-100 font-semibold text-secondary' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <UiIcon icon={Users} ascii="[USR]" className="h-3 w-3 text-secondary" />
            <span>Cộng đồng ({comments.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('simplize')}
            className={`flex items-center gap-1 rounded-sm px-2 py-0.5 ${
              sourceTab === 'simplize' ? 'bg-base-100 font-semibold text-primary' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <UiIcon icon={TrendingUp} ascii="[UP]" className="h-3 w-3 text-primary" />
            <span>Simplize</span>
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('vietstock')}
            className={`flex items-center gap-1 rounded-sm px-2 py-0.5 ${
              sourceTab === 'vietstock' ? 'bg-base-100 font-semibold text-success' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <UiIcon icon={Flame} ascii="[HOT]" className="h-3 w-3 text-success" />
            <span>Vietstock</span>
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('cafef')}
            className={`flex items-center gap-1 rounded-sm px-2 py-0.5 ${
              sourceTab === 'cafef' ? 'bg-base-100 font-semibold text-warning' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <UiIcon icon={Newspaper} ascii="[NWS]" className="h-3 w-3 text-warning" />
            <span>CafeF</span>
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('vneconomy')}
            className={`flex items-center gap-1 rounded-sm px-2 py-0.5 ${
              sourceTab === 'vneconomy' ? 'bg-base-100 font-semibold text-info' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <UiIcon icon={MessageSquare} ascii="[ECO]" className="h-3 w-3 text-info" />
            <span>VnEconomy</span>
          </button>
        </div>

        <span className={`font-mono text-[10px] ${isLiveFeed ? 'text-success' : 'opacity-70'}`}>
          {fmtUi(
            sourceTab === 'community'
              ? `● D1 DISCUSSION · ${symbol}`
              : isLiveFeed
                ? `● LIVE FILTER · ${symbol}`
                : feeds.length === 0
                  ? `● LIVE FILTER · 0 tin khớp ${symbol}`
                  : 'Offline Fallback',
          )}
        </span>
      </div>

      {/* Feed Items or Community Discussion */}
      {sourceTab === 'community' ? (
        <div className="flex flex-1 min-h-0 flex-col">
          <form
            onSubmit={handlePostComment}
            className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-base-300 bg-base-200/35 p-2 text-xs"
          >
            <select
              value={commentSentiment}
              onChange={(e) =>
                setCommentSentiment(
                  e.target.value === 'bearish'
                    ? 'bearish'
                    : e.target.value === 'neutral'
                      ? 'neutral'
                      : 'bullish',
                )
              }
              className="select select-xs h-6 min-h-0 rounded-sm border-base-300 bg-base-100 text-[10px]"
            >
              <option value="bullish">Tích cực</option>
              <option value="neutral">Trung lập</option>
              <option value="bearish">Tiêu cực</option>
            </select>
            <input
              type="text"
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
              placeholder={
                currentUser
                  ? `Nhận định của bạn về ${symbol}...`
                  : `Đăng nhập để viết nhận định về ${symbol}...`
              }
              maxLength={600}
              className="input input-xs h-6 flex-1 min-w-[160px] rounded-sm border-base-300 bg-base-100 text-xs"
            />
            {currentUser ? (
              <button
                type="submit"
                disabled={posting || !commentBody.trim()}
                className="btn btn-secondary btn-xs h-6 min-h-0 gap-1 rounded-sm px-2.5 text-[10px]"
              >
                <UiIcon icon={Send} ascii="[>]" className="h-3 w-3" />
                <span>Đăng</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuthModal?.()}
                className="btn btn-primary btn-xs h-6 min-h-0 rounded-sm px-2.5 text-[10px]"
              >
                Đăng nhập
              </button>
            )}
          </form>

          {commentError && (
            <div className="px-2.5 py-1 text-[11px] text-error bg-error/10 border-b border-error/20">
              {commentError}
            </div>
          )}

          <div className="divide-y divide-base-300/60 flex-1 min-h-0 overflow-y-auto">
            {loadingComments && comments.length === 0 ? (
              <div className="p-4 text-center text-[11px] opacity-60">Đang tải thảo luận {symbol}...</div>
            ) : comments.length === 0 ? (
              <div className="p-6 text-center text-[11px] opacity-65">
                Chưa có bình luận nào cho <strong className="text-primary">{symbol}</strong>. Hãy là người đầu tiên mở kèo!
              </div>
            ) : (
              comments.map((c) => {
                const dt = new Date(c.createdAt);
                const ts = Number.isFinite(dt.getTime())
                  ? `${dt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })} ${dt.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}`
                  : c.createdAt;
                return (
                  <div key={c.id} className="p-2.5 text-xs hover:bg-base-200/40">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-primary">{c.authorName}</span>
                        <span
                          className={`badge badge-xs badge-outline rounded-sm ${
                            c.sentiment === 'bullish'
                              ? 'badge-success'
                              : c.sentiment === 'bearish'
                                ? 'badge-error'
                                : 'badge-ghost'
                          }`}
                        >
                          {c.sentiment === 'bullish'
                            ? 'Tích cực'
                            : c.sentiment === 'bearish'
                              ? 'Tiêu cực'
                              : 'Trung lập'}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] opacity-60">{ts}</span>
                    </div>
                    <p className="text-[11px] leading-relaxed whitespace-pre-wrap">{c.body}</p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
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
                    {fmtUi(item.timeAgo ? `${item.timeAgo} · ${dateTimeText}` : dateTimeText)}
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
                    <UiIcon icon={ExternalLink} ascii="[↗]" className="h-3 w-3 shrink-0 mt-0.5 opacity-55 group-hover:opacity-100" />
                  </a>
                ) : (
                  <div className="font-medium text-[12px] text-base-content mb-0.5">{item.title}</div>
                )}

                <p className="text-[11px] opacity-75 leading-relaxed">{item.summary}</p>

                {(item.likes > 0 || item.replies > 0) && (
                  <div className="mt-1.5 flex items-center gap-3 text-[10px] opacity-60">
                    <span className="flex items-center gap-1">
                      <UiIcon icon={ThumbsUp} ascii="[+1]" className="h-3 w-3" /> {item.likes}
                    </span>
                    <span className="flex items-center gap-1">
                      <UiIcon icon={MessageSquare} ascii="[CMT]" className="h-3 w-3" /> {item.replies} bình luận
                    </span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
      )}
    </div>
  );
}
