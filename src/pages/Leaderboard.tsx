/**
 * @file src/pages/Leaderboard.tsx
 * @brief Unified cross-game Leaderboard (Mutant Garden, Bistro, Stock Paper Trade), Daily Quests, and P2P Mutant Seed Exchange.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Coins, Flame, RefreshCw, ShoppingBag, Sparkles, Store, Trophy } from 'lucide-react';
import type { AuthUser, LeaderboardSnapshot, MutantMarketListing } from '../../shared/types';
import { UiIcon } from '../components/StealthPrimitives';
import { SEEDS, SEED_NAMES_VI, type SeedId } from '../mutant/mutantCatalog';
import { StealthText } from '../utils/stealthText';
import {
  buyMutantMarketOffer,
  createMutantMarketOffer,
  fetchLeaderboard,
  fetchMutantMarket,
} from '../services/workerApi';

export interface LeaderboardProps {
  /** Signed-in user record if logged in (enables selling/buying on P2P Seed Market). */
  readonly currentUser?: AuthUser | null;
  /** Callback to open Auth modal when guest attempts P2P trade. */
  readonly onOpenAuthModal?: () => void;
}

interface DailyQuestItem {
  readonly id: string;
  readonly title: string;
  readonly rewardCoins: number;
  readonly targetCount: number;
  readonly hint: string;
}

const DAILY_QUESTS_KEY_PREFIX = 'averoverse_daily_quests_v1_';

/**
 * @brief Returns current UTC+7 calendar date key (YYYY-MM-DD) for deterministic daily quest resets.
 * @return UTC+7 date string.
 */
function getVnDateKey(): string {
  const vnTime = new Date(Date.now() + 7 * 60 * 60_000);
  return vnTime.toISOString().slice(0, 10);
}

/**
 * @brief Builds the deterministic list of 3 daily quests across Mutant Garden, Stock, and Utility pages.
 * @return Fixed set of daily quests.
 */
function buildDailyQuests(): DailyQuestItem[] {
  return [
    {
      id: 'quest-harvest-mutant',
      title: 'Nông dân đột biến: Thu hoạch tối thiểu 5 cây trong Mutant Garden',
      rewardCoins: 250,
      targetCount: 5,
      hint: 'Mở MutantGarden.tsx -> trồng & tưới -> thu hoạch cây có mutation',
    },
    {
      id: 'quest-paper-trade',
      title: 'Chiến thần chứng khoán: Thực hiện 1 lệnh Mua/Bán Paper Trade hoặc soi 3 mã',
      rewardCoins: 300,
      targetCount: 1,
      hint: 'Mở StockWorkspace.tsx -> đặt lệnh lô 100cp theo giá khớp VPS live',
    },
    {
      id: 'quest-share-dropbox',
      title: 'Cộng tác IDE: Upload hoặc tạo mã QR chia sẻ 1 file qua Dropbox 1h',
      rewardCoins: 150,
      targetCount: 1,
      hint: 'Mở Dropbox.tsx hoặc Converter -> Lưu Dropbox 1h',
    },
  ];
}

/**
 * @brief Renders the Server Rankings, Daily Quests, and P2P Mutant Seed Exchange workspace.
 * @param props Component properties.
 * @return Leaderboard JSX element.
 */
export function Leaderboard({ currentUser, onOpenAuthModal }: LeaderboardProps) {
  const [tab, setTab] = useState<'rankings' | 'market' | 'quests'>('rankings');
  const [snapshot, setSnapshot] = useState<LeaderboardSnapshot | null>(null);
  const [listings, setListings] = useState<MutantMarketListing[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // P2P Offer form state
  const [sellSeedId, setSellSeedId] = useState<SeedId>('carrot');
  const [sellQty, setSellQty] = useState(1);
  const [sellPrice, setSellPrice] = useState(50);
  const [submitting, setSubmitting] = useState(false);

  const dateKey = getVnDateKey();
  const [completedQuestIds, setCompletedQuestIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(`${DAILY_QUESTS_KEY_PREFIX}${dateKey}`);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        `${DAILY_QUESTS_KEY_PREFIX}${dateKey}`,
        JSON.stringify(completedQuestIds),
      );
    } catch {
      // Ignore storage failures
    }
  }, [completedQuestIds, dateKey]);

  const dailyQuests = useMemo(() => buildDailyQuests(), []);

  /** @brief Refreshes live leaderboard rankings and active P2P seed listings from Worker API. */
  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [lb, mkt] = await Promise.all([fetchLeaderboard(), fetchMutantMarket()]);
      setSnapshot(lb);
      setListings(mkt);
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Không tải được dữ liệu Leaderboard',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  /** @brief Lists a Mutant Garden seed pack onto the P2P Seed Market. */
  const handleCreateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onOpenAuthModal?.();
      return;
    }
    setSubmitting(true);
    setNotice(null);
    try {
      const created = await createMutantMarketOffer(sellSeedId, sellQty, sellPrice);
      setListings((prev) => [created, ...prev]);
      setNotice({
        kind: 'ok',
        text: `Đã treo bán x${created.qty} ${SEED_NAMES_VI[created.seedId as SeedId] ?? created.seedId} giá ${created.priceCoins.toLocaleString()} xu.`,
      });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Không đăng bán được hạt giống',
      });
    } finally {
      setSubmitting(false);
    }
  };

  /** @brief Buys an active P2P seed listing using the buyer's Mutant Garden coin balance. */
  const handleBuyOffer = async (listing: MutantMarketListing) => {
    if (!currentUser) {
      onOpenAuthModal?.();
      return;
    }
    setSubmitting(true);
    setNotice(null);
    try {
      const msg = await buyMutantMarketOffer(listing.id);
      setListings((prev) => prev.filter((item) => item.id !== listing.id));
      setNotice({ kind: 'ok', text: msg });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Mua hạt thất bại',
      });
    } finally {
      setSubmitting(false);
    }
  };

  /** @brief Toggles local daily quest completion badge cleanly. */
  const toggleQuestComplete = (id: string) => {
    setCompletedQuestIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  return (
    <div className="h-full w-full overflow-auto bg-base-100 text-base-content p-3 sm:p-5 text-xs">
      <div className="max-w-5xl mx-auto space-y-4">
        {/* Header Bar */}
        <div className="border border-base-300 bg-base-200/70 rounded-sm p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <UiIcon icon={Trophy} ascii="[RNK]" className="h-5 w-5 text-warning" />
            <div>
              <h1 className="text-sm font-bold">AveroVerse Hall of Fame &amp; P2P Seed Market</h1>
              <p className="text-[11px] opacity-75">
                Bảng vàng toàn server (Mutant Garden, Bistro, Stock NAV), Nhiệm vụ ngày &amp; Sàn giao dịch hạt giống.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="join">
              <button
                type="button"
                onClick={() => setTab('rankings')}
                className={`btn btn-xs h-6 min-h-0 join-item gap-1 ${tab === 'rankings' ? 'btn-primary' : 'btn-ghost'}`}
              >
                <UiIcon icon={Award} ascii="[TOP]" className="h-3 w-3" /> Top Server
              </button>
              <button
                type="button"
                onClick={() => setTab('market')}
                className={`btn btn-xs h-6 min-h-0 join-item gap-1 ${tab === 'market' ? 'btn-primary' : 'btn-ghost'}`}
              >
                <UiIcon icon={Store} ascii="[P2P]" className="h-3 w-3" /> Chợ Hạt P2P ({listings.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('quests')}
                className={`btn btn-xs h-6 min-h-0 join-item gap-1 ${tab === 'quests' ? 'btn-primary' : 'btn-ghost'}`}
              >
                <UiIcon icon={Flame} ascii="[QST]" className="h-3 w-3" /> Nhiệm Vụ ({completedQuestIds.length}/{dailyQuests.length})
              </button>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => void refreshAll()}
              className="btn btn-xs btn-ghost border border-base-300 gap-1"
            >
              <UiIcon icon={RefreshCw} ascii="[~]" className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>
          </div>
        </div>

        {notice && (
          <div className={`alert py-2 text-xs rounded-sm ${notice.kind === 'ok' ? 'alert-success' : 'alert-error'}`}>
            <span>{notice.text}</span>
          </div>
        )}

        {tab === 'rankings' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {/* Mutant Garden Top */}
            <div className="border border-base-300 bg-base-200/30 rounded-sm overflow-hidden">
              <div className="bg-base-200/70 border-b border-base-300 px-3 py-2 font-bold flex items-center gap-1.5 text-success">
                <UiIcon icon={Sparkles} ascii="[MUT]" className="h-3.5 w-3.5" /> Mutant Garden (P0–P5)
              </div>
              <div className="divide-y divide-base-300/60">
                {(snapshot?.mutant ?? []).length === 0 ? (
                  <div className="p-4 text-[11px] opacity-60">Chưa có dữ liệu nông dân.</div>
                ) : (
                  snapshot?.mutant.map((row) => (
                    <div key={`${row.username}-${row.rank}`} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <span className="font-mono font-bold mr-1.5 text-warning">#{row.rank}</span>
                        <span className="font-semibold">{row.displayName}</span>
                        <span className="ml-1 font-mono text-[10px] opacity-60">@{row.username}</span>
                        {row.detail && (
                          <div className="font-mono text-[10px] opacity-70">{row.detail}</div>
                        )}
                      </div>
                      <span className="font-mono font-bold text-warning">
                        {row.score.toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Bistro Garden Top */}
            <div className="border border-base-300 bg-base-200/30 rounded-sm overflow-hidden">
              <div className="bg-base-200/70 border-b border-base-300 px-3 py-2 font-bold flex items-center gap-1.5 text-info">
                <UiIcon icon={Coins} ascii="[VND]" className="h-3.5 w-3.5" /> Bistro Empire (Xu)
              </div>
              <div className="divide-y divide-base-300/60">
                {(snapshot?.bistro ?? []).length === 0 ? (
                  <div className="p-4 text-[11px] opacity-60">Chưa có dữ liệu nhà hàng.</div>
                ) : (
                  snapshot?.bistro.map((row) => (
                    <div key={`${row.username}-${row.rank}`} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <span className="font-mono font-bold mr-1.5 text-info">#{row.rank}</span>
                        <span className="font-semibold">{row.displayName}</span>
                        <span className="ml-1 font-mono text-[10px] opacity-60">@{row.username}</span>
                        {row.detail && (
                          <div className="font-mono text-[10px] opacity-70">{row.detail}</div>
                        )}
                      </div>
                      <span className="font-mono font-bold text-info">
                        {row.score.toLocaleString()} đ
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Stock Paper Trading Top */}
            <div className="border border-base-300 bg-base-200/30 rounded-sm overflow-hidden">
              <div className="bg-base-200/70 border-b border-base-300 px-3 py-2 font-bold flex items-center gap-1.5 text-primary">
                <UiIcon icon={Trophy} ascii="[STK]" className="h-3.5 w-3.5" /> Chứng Khoán Paper Trade
              </div>
              <div className="divide-y divide-base-300/60">
                {(snapshot?.stock ?? []).length === 0 ? (
                  <div className="p-4 text-[11px] opacity-60">Chưa có danh mục Paper Trade nào.</div>
                ) : (
                  snapshot?.stock.map((row) => (
                    <div key={`${row.username}-${row.rank}`} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <span className="font-mono font-bold mr-1.5 text-primary">#{row.rank}</span>
                        <span className="font-semibold">{row.displayName}</span>
                        {row.detail && (
                          <div className="font-mono text-[10px] opacity-70">{row.detail}</div>
                        )}
                      </div>
                      <span className="font-mono font-bold text-primary">
                        {row.score.toLocaleString()} đ
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Pokémon Infinite Battle Tower Top */}
            <div className="border border-base-300 bg-base-200/30 rounded-sm overflow-hidden">
              <div className="bg-base-200/70 border-b border-base-300 px-3 py-2 font-bold flex items-center gap-1.5 text-secondary">
                <UiIcon icon={Award} ascii="[TWR]" className="h-3.5 w-3.5" /> <StealthText text="🗼 Tháp Pokémon Vô Hạn" />
              </div>
              <div className="divide-y divide-base-300/60">
                {(snapshot?.pokemonTower ?? []).length === 0 ? (
                  <div className="p-4 text-[11px] opacity-60">Chưa có huấn luyện viên leo Tháp.</div>
                ) : (
                  snapshot?.pokemonTower?.map((row) => (
                    <div key={`${row.username}-${row.rank}`} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <span className="font-mono font-bold mr-1.5 text-secondary">#{row.rank}</span>
                        <span className="font-semibold">{row.displayName}</span>
                        <span className="ml-1 font-mono text-[10px] opacity-60">@{row.username}</span>
                        {row.detail && (
                          <div className="font-mono text-[10px] opacity-70">{row.detail}</div>
                        )}
                      </div>
                      <span className="font-mono font-bold text-secondary">F{row.score}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Pokémon Online PvP ELO Top */}
            <div className="border border-base-300 bg-base-200/30 rounded-sm overflow-hidden">
              <div className="bg-base-200/70 border-b border-base-300 px-3 py-2 font-bold flex items-center gap-1.5 text-error">
                <UiIcon icon={Trophy} ascii="[PVP]" className="h-3.5 w-3.5" /> <StealthText text="⚔ PvP Pokémon (Online ELO)" />
              </div>
              <div className="divide-y divide-base-300/60">
                {(snapshot?.pokemonPvp ?? []).length === 0 ? (
                  <div className="p-4 text-[11px] opacity-60">Chưa có trận PvP Ranked ELO nào.</div>
                ) : (
                  snapshot?.pokemonPvp?.map((row) => (
                    <div key={`${row.username}-${row.rank}`} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <span className="font-mono font-bold mr-1.5 text-error">#{row.rank}</span>
                        <span className="font-semibold">{row.displayName}</span>
                        <span className="ml-1 font-mono text-[10px] opacity-60">@{row.username}</span>
                        {row.detail && (
                          <div className="font-mono text-[10px] opacity-70">{row.detail}</div>
                        )}
                      </div>
                      <span className="font-mono font-bold text-error">{row.score} ELO</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'market' && (
          <div className="space-y-3">
            {/* Post Sell Offer */}
            <form
              onSubmit={handleCreateOffer}
              className="border border-base-300 bg-base-200/40 rounded-sm p-3 flex flex-wrap items-end gap-2"
            >
              <label className="space-y-1">
                <div className="text-[10px] font-semibold uppercase opacity-75">Hạt giống bán</div>
                <select
                  value={sellSeedId}
                  onChange={(e) => setSellSeedId(e.target.value as SeedId)}
                  className="select select-xs rounded-sm border-base-300 bg-base-100"
                >
                  {SEEDS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {SEED_NAMES_VI[s.id] ?? s.id} (Shop {s.buy} xu)
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <div className="text-[10px] font-semibold uppercase opacity-75">Số lượng</div>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={sellQty}
                  onChange={(e) => setSellQty(Math.max(1, Number(e.target.value) || 1))}
                  className="input input-xs w-20 rounded-sm border-base-300 bg-base-100 font-mono"
                />
              </label>

              <label className="space-y-1">
                <div className="text-[10px] font-semibold uppercase opacity-75">Tổng giá bán (xu)</div>
                <input
                  type="number"
                  min={1}
                  value={sellPrice}
                  onChange={(e) => setSellPrice(Math.max(1, Number(e.target.value) || 1))}
                  className="input input-xs w-28 rounded-sm border-base-300 bg-base-100 font-mono"
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="btn btn-primary btn-xs h-7 gap-1"
              >
                <UiIcon icon={ShoppingBag} ascii="[BUY]" className="h-3.5 w-3.5" />
                {currentUser ? 'Đăng bán lên Sàn P2P' : 'Đăng nhập để bán'}
              </button>
            </form>

            {/* Active P2P Listings */}
            <div className="border border-base-300 rounded-sm bg-base-200/20 overflow-hidden">
              <div className="px-3 py-2 bg-base-200/70 border-b border-base-300 font-semibold">
                Sạp hạt giống người chơi ({listings.length} lô đang rao)
              </div>
              {listings.length === 0 ? (
                <div className="p-6 text-center opacity-65">
                  Chưa có người chơi nào rao bán hạt. Hãy là thương lái đầu tiên!
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="table table-xs w-full">
                    <thead>
                      <tr>
                        <th>Hạt giống</th>
                        <th className="text-right">SL</th>
                        <th className="text-right">Giá bán</th>
                        <th>Người bán</th>
                        <th className="text-right">Mua ngay</th>
                      </tr>
                    </thead>
                    <tbody>
                      {listings.map((item) => (
                        <tr key={item.id}>
                          <td className="font-semibold text-success">
                            {SEED_NAMES_VI[item.seedId as SeedId] ?? item.seedId}
                          </td>
                          <td className="text-right font-mono">x{item.qty}</td>
                          <td className="text-right font-mono font-bold text-warning">
                            {item.priceCoins.toLocaleString()} xu
                          </td>
                          <td className="font-mono text-[11px]">{item.sellerName}</td>
                          <td className="text-right">
                            <button
                              type="button"
                              disabled={submitting || currentUser?.id === item.sellerId}
                              onClick={() => void handleBuyOffer(item)}
                              className="btn btn-xs btn-success btn-outline"
                            >
                              {currentUser?.id === item.sellerId ? 'Của bạn' : 'Mua ngay'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'quests' && (
          <div className="space-y-2 border border-base-300 bg-base-200/30 rounded-sm p-3">
            <div className="flex items-center justify-between border-b border-base-300 pb-2">
              <span className="font-bold">Nhiệm vụ hàng ngày ({dateKey})</span>
              <span className="font-mono text-[11px] opacity-70">Reset mỗi ngày 00:00 (UTC+7)</span>
            </div>
            <div className="divide-y divide-base-300/60">
              {dailyQuests.map((q) => {
                const done = completedQuestIds.includes(q.id);
                return (
                  <div key={q.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <div className={`font-semibold ${done ? 'line-through opacity-60' : ''}`}>
                        {q.title}
                      </div>
                      <div className="text-[11px] opacity-70">{q.hint}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="badge badge-sm badge-warning font-mono">+{q.rewardCoins} xu</span>
                      <button
                        type="button"
                        onClick={() => toggleQuestComplete(q.id)}
                        className={`btn btn-xs gap-1 ${done ? 'btn-success' : 'btn-ghost border border-base-300'}`}
                      >
                        <UiIcon icon={CheckCircle2} ascii="[OK]" className="h-3 w-3" />
                        {done ? 'Đã hoàn thành' : 'Đánh dấu xong'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
