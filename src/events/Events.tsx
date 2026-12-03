/**
 * @file src/events/Events.tsx
 * @brief Database-backed Community Events, Beginner Gift Claims, Trackable Quests, and Admin Event Studio.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Gift,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trash2,
  Trophy,
  Wrench,
} from 'lucide-react';
import type {
  AdminPlayerInspectResponse,
  CommunityEventAdminSaveRequest,
  CommunityEventBannerTone,
  CommunityEventCategory,
  CommunityEventQuestMetric,
  CommunityEventQuestSpec,
  CommunityEventRepeatCycle,
  CommunityEventReward,
  CommunityEventsOverviewResponse,
  CommunityEventStatus,
  CommunityEventView,
  EventCatalogResponse,
} from '../../shared/eventTypes';
import type { AuthUser } from '../../shared/types';
import type { IdeNotification } from '../components/NotificationCenter';
import { UiDivider, UiIcon, UiProgressBar } from '../components/StealthPrimitives';
import { fetchPokedexDirectory, type PokemonSummary } from '../pokemon/pokedexData';
import {
  claimCommunityEvent,
  deleteCommunityEventAdmin,
  fetchCommunityEvents,
  fetchEventCatalog,
  grantEventRewardAdmin,
  inspectEventPlayerAdmin,
  saveCommunityEventAdmin,
  toggleCommunityEventAdmin,
} from '../services/workerApi';
import {
  EVENT_QUEST_METRIC_LABELS,
  EVENT_QUEST_METRIC_OPTIONS,
  EVENT_REPEAT_CYCLE_LABELS,
  formatRewardParts,
} from './eventHelpers';
import {
  EMPTY_REWARD_DRAFT,
  EventRewardEditor,
  draftToReward,
  rewardToDraft,
  type RewardFormDraft,
} from './EventRewardEditor';

const GUEST_ID_KEY = 'averoverse_garden_guest_id';

/**
 * @brief Reads or creates the shared persistent guest ID used across Pokémon, Garden, and Events.
 * @return Shared guest ID string.
 */
function getOrCreateSharedGuestId(): string {
  try {
    const existing = localStorage.getItem(GUEST_ID_KEY);
    if (existing) return existing;
    const created = `guest-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(GUEST_ID_KEY, created);
    return created;
  } catch {
    return 'guest-default';
  }
}

export interface EventsProps {
  /** Currently signed-in user or null in guest mode. */
  readonly currentUser?: AuthUser | null;
  /** Optional trigger to open sign-in modal when an event requires auth. */
  readonly onOpenAuthModal?: () => void;
  /** Optional notification dispatcher for IDE toast banner. */
  readonly onNotify?: (notification: Omit<IdeNotification, 'id' | 'read'>) => void;
}

interface QuestFormDraft {
  id: string;
  title: string;
  description: string;
  metric: CommunityEventQuestMetric;
  target: string;
  reward: RewardFormDraft;
}

interface EventFormDraft {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  category: CommunityEventCategory;
  badgeText: string;
  bannerTone: CommunityEventBannerTone;
  repeatCycle: CommunityEventRepeatCycle;
  enabled: boolean;
  sortOrder: string;
  startsAt: string;
  endsAt: string;
  requireAuth: boolean;
  directReward: RewardFormDraft;
  quests: QuestFormDraft[];
  completionBonus: RewardFormDraft;
}

const EMPTY_EVENT_DRAFT = (): EventFormDraft => ({
  id: '',
  slug: '',
  title: '',
  subtitle: '',
  description: '',
  category: 'hybrid',
  badgeText: 'EVENT',
  bannerTone: 'primary',
  repeatCycle: 'once',
  enabled: true,
  sortOrder: '10',
  startsAt: '',
  endsAt: '',
  requireAuth: false,
  directReward: EMPTY_REWARD_DRAFT(),
  quests: [],
  completionBonus: EMPTY_REWARD_DRAFT(),
});

const TONE_BORDER_CLASSES: Record<CommunityEventBannerTone, string> = {
  primary: 'border-primary/45',
  warning: 'border-warning/55',
  success: 'border-success/45',
  info: 'border-info/45',
  secondary: 'border-secondary/45',
};

const TONE_BADGE_CLASSES: Record<CommunityEventBannerTone, string> = {
  primary: 'badge-primary',
  warning: 'badge-warning',
  success: 'badge-success',
  info: 'badge-info',
  secondary: 'badge-secondary',
};

const STATUS_BADGES: Record<CommunityEventStatus, { label: string; cls: string }> = {
  active: { label: 'ĐANG MỞ', cls: 'badge-success' },
  upcoming: { label: 'SẮP DIỄN RA', cls: 'badge-info' },
  ended: { label: 'ĐÃ KẾT THÚC', cls: 'badge-ghost' },
  disabled: { label: 'TẠM ẨN (DB)', cls: 'badge-error' },
};

/**
 * @brief Renders the Community Events & Quests tab connected directly to Cloudflare D1 `community_events`.
 * @param props Optional user profile, auth modal trigger, and toast notification handler.
 * @return Events workspace JSX element.
 */
export function Events({ currentUser, onOpenAuthModal, onNotify }: EventsProps) {
  const [guestId] = useState<string>(() => getOrCreateSharedGuestId());
  const [overview, setOverview] = useState<CommunityEventsOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [viewFilter, setViewFilter] = useState<'active' | 'all' | 'admin'>('active');
  const [formDraft, setFormDraft] = useState<EventFormDraft>(() => EMPTY_EVENT_DRAFT());
  const [questFilters, setQuestFilters] = useState<
    Record<string, 'all' | 'claimable' | 'unclaimed' | 'claimed'>
  >({});
  const [catalog, setCatalog] = useState<EventCatalogResponse | null>(null);
  const [pokedexList, setPokedexList] = useState<PokemonSummary[]>([]);
  const [grantTarget, setGrantTarget] = useState<string>('');
  const [grantNote, setGrantNote] = useState<string>('');
  const [grantDraft, setGrantDraft] = useState<RewardFormDraft>(() => EMPTY_REWARD_DRAFT());
  const [inspectedPlayer, setInspectedPlayer] = useState<AdminPlayerInspectResponse['player'] | null>(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchCommunityEvents(guestId);
      setOverview(data);
    } catch (err) {
      setBannerMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Lỗi tải danh sách Event.',
      });
    } finally {
      setLoading(false);
    }
  }, [guestId]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents, currentUser?.id]);

  useEffect(() => {
    if (!overview?.isAdmin || viewFilter !== 'admin') return;
    if (!catalog) {
      void fetchEventCatalog()
        .then(setCatalog)
        .catch(() => {});
    }
    if (pokedexList.length === 0) {
      void fetchPokedexDirectory()
        .then(setPokedexList)
        .catch(() => {});
    }
  }, [overview?.isAdmin, viewFilter, catalog, pokedexList.length]);

  const handleClaim = async (eventId: string, claimKey: 'direct' | 'bonus' | `quest:${string}`) => {
    setBusyKey(`${eventId}:${claimKey}`);
    setBannerMsg(null);
    try {
      const res = await claimCommunityEvent(guestId, eventId, claimKey);
      if (res.overview) {
        setOverview(res.overview);
      }
      if (res.ok) {
        setBannerMsg({ kind: 'ok', text: res.message });
        onNotify?.({
          kind: 'message',
          source: 'Events',
          sender: 'AveroVerse Event',
          message: res.message,
          timestamp: new Date().toISOString(),
        });
      } else {
        setBannerMsg({ kind: 'err', text: res.error ?? res.message });
      }
    } catch (err) {
      setBannerMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Không thể nhận quà Event.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleStartEditEvent = (ev: CommunityEventView) => {
    setFormDraft({
      id: ev.id,
      slug: ev.slug,
      title: ev.title,
      subtitle: ev.subtitle,
      description: ev.description,
      category: ev.category,
      badgeText: ev.badgeText,
      bannerTone: ev.bannerTone,
      repeatCycle: ev.repeatCycle,
      enabled: ev.enabled,
      sortOrder: String(ev.sortOrder),
      startsAt: ev.startsAt ?? '',
      endsAt: ev.endsAt ?? '',
      requireAuth: ev.requireAuth,
      directReward: rewardToDraft(ev.directReward),
      quests: ev.quests.map((q) => ({
        id: q.id,
        title: q.title,
        description: q.description ?? '',
        metric: q.metric,
        target: String(q.target),
        reward: rewardToDraft(q.reward),
      })),
      completionBonus: rewardToDraft(ev.completionBonus),
    });
    setViewFilter('admin');
  };

  const handleSaveAdminEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('admin-save');
    setBannerMsg(null);
    try {
      const quests: CommunityEventQuestSpec[] = formDraft.quests
        .filter((q) => q.title.trim())
        .map((q, idx) => ({
          id: q.id.trim() || `q-${idx + 1}`,
          title: q.title.trim(),
          description: q.description.trim() || undefined,
          metric: q.metric,
          target: Math.max(1, Math.floor(Number(q.target) || 1)),
          reward: draftToReward(q.reward) ?? { pokemonYen: 10_000 },
        }));

      const payload: CommunityEventAdminSaveRequest = {
        id: formDraft.id.trim() || undefined,
        slug: formDraft.slug.trim() || undefined,
        title: formDraft.title.trim(),
        subtitle: formDraft.subtitle.trim(),
        description: formDraft.description.trim() || formDraft.title.trim(),
        category: formDraft.category,
        badgeText: formDraft.badgeText.trim() || 'EVENT',
        bannerTone: formDraft.bannerTone,
        repeatCycle: formDraft.repeatCycle,
        enabled: formDraft.enabled,
        sortOrder: Number(formDraft.sortOrder) || 100,
        startsAt: formDraft.startsAt.trim() || null,
        endsAt: formDraft.endsAt.trim() || null,
        requireAuth: formDraft.requireAuth,
        directReward: draftToReward(formDraft.directReward),
        quests,
        completionBonus: draftToReward(formDraft.completionBonus),
      };

      const res = await saveCommunityEventAdmin(payload);
      if (res.ok && res.overview) {
        setOverview(res.overview);
        setFormDraft(EMPTY_EVENT_DRAFT());
        setViewFilter('active');
        setBannerMsg({
          kind: 'ok',
          text: `Đã lưu Event "${res.eventId}" vào Cloudflare D1!`,
        });
      } else {
        setBannerMsg({ kind: 'err', text: res.error ?? 'Lỗi lưu Event.' });
      }
    } catch (err) {
      setBannerMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Lỗi kết nối Worker API.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleEvent = async (ev: CommunityEventView) => {
    setBusyKey(`toggle:${ev.id}`);
    try {
      const res = await toggleCommunityEventAdmin(ev.id, !ev.enabled);
      if (res.ok && res.overview) {
        setOverview(res.overview);
        setBannerMsg({
          kind: 'ok',
          text: `Đã ${!ev.enabled ? 'bật' : 'ẩn'} Event "${ev.title}".`,
        });
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteEvent = async (ev: CommunityEventView) => {
    setBusyKey(`del:${ev.id}`);
    try {
      const res = await deleteCommunityEventAdmin(ev.id);
      if (res.ok && res.overview) {
        setOverview(res.overview);
        setBannerMsg({ kind: 'ok', text: `Đã xóa Event "${ev.title}" khỏi Database.` });
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleInspectPlayer = async () => {
    const clean = grantTarget.trim();
    if (!clean) return;
    setBusyKey('admin-inspect');
    setBannerMsg(null);
    try {
      const res = await inspectEventPlayerAdmin(clean);
      if (res.ok && res.player) {
        setInspectedPlayer(res.player);
      } else {
        setInspectedPlayer(null);
        setBannerMsg({ kind: 'err', text: res.error ?? 'Không tìm thấy người chơi.' });
      }
    } catch (err) {
      setBannerMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Lỗi tra cứu người chơi.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDirectGrant = async () => {
    const clean = grantTarget.trim();
    const reward = draftToReward(grantDraft);
    if (!clean || !reward) {
      setBannerMsg({
        kind: 'err',
        text: 'Cần nhập username/ID người chơi và ít nhất 1 phần quà để phát.',
      });
      return;
    }
    setBusyKey('admin-grant');
    setBannerMsg(null);
    try {
      const res = await grantEventRewardAdmin(clean, reward, grantNote.trim() || undefined);
      if (res.ok) {
        setBannerMsg({ kind: 'ok', text: res.message });
        if (res.player) setInspectedPlayer(res.player);
        setGrantDraft(EMPTY_REWARD_DRAFT());
        setGrantNote('');
        void loadEvents();
      } else {
        setBannerMsg({ kind: 'err', text: res.error ?? res.message });
      }
    } catch (err) {
      setBannerMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Lỗi phát quà trực tiếp.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const metricOptions = catalog?.questMetrics ?? EVENT_QUEST_METRIC_OPTIONS;

  const visibleEvents = (overview?.events ?? []).filter((ev) => {
    if (viewFilter === 'active') return ev.status === 'active';
    return true;
  });

  const renderRewardBadges = (reward: CommunityEventReward | null | undefined) => {
    const parts = formatRewardParts(reward);
    if (parts.length === 0) return null;
    return (
      <div className="flex flex-wrap gap-1">
        {parts.map((p, idx) => (
          <span key={idx} className="badge badge-xs badge-outline font-mono font-bold text-[10px] py-2">
            {p}
          </span>
        ))}
      </div>
    );
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-base-100 p-3 font-mono text-xs text-base-content space-y-3">
      {/* Top Header & Player Live Wallet Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-200/60 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 font-bold text-primary">
            <UiIcon icon={Gift} ascii="[EVT]" className="h-4 w-4" />
            <span>SỰ KIỆN &amp; NHIỆM VỤ (D1 DATABASE)</span>
          </span>
          {overview && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className="badge badge-xs badge-warning font-bold">
                ¥ {overview.playerSummary.pokemonYen.toLocaleString('en-US')}
              </span>
              <span className="badge badge-xs badge-info font-bold gap-1">
                <UiIcon icon={Ticket} ascii="[TK]" className="h-2.5 w-2.5" />
                <span>{overview.playerSummary.towerTickets} Vé Leo Tháp</span>
              </span>
              <span className="badge badge-xs badge-secondary font-bold">
                {overview.playerSummary.pokemonBp} BP
              </span>
              <span className="badge badge-xs badge-success font-bold">
                {overview.playerSummary.gardenVnd.toLocaleString('en-US')}đ Nông trại
              </span>
              <span className="badge badge-xs badge-accent font-bold">
                {(overview.playerSummary.mutantCoins ?? 0).toLocaleString('en-US')} Coin ĐB
              </span>
              {overview.playerSummary.stockCashVnd > 0 && (
                <span className="badge badge-xs badge-primary font-bold">
                  {overview.playerSummary.stockCashVnd.toLocaleString('en-US')}đ CK
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="join">
            <button
              type="button"
              onClick={() => setViewFilter('active')}
              className={`btn btn-xs join-item h-6 min-h-0 px-2 text-[10px] ${
                viewFilter === 'active' ? 'btn-primary' : 'btn-ghost border border-base-300'
              }`}
            >
              Đang diễn ra
            </button>
            <button
              type="button"
              onClick={() => setViewFilter('all')}
              className={`btn btn-xs join-item h-6 min-h-0 px-2 text-[10px] ${
                viewFilter === 'all' ? 'btn-primary' : 'btn-ghost border border-base-300'
              }`}
            >
              Tất cả ({overview?.events.length ?? 0})
            </button>
            {overview?.isAdmin && (
              <button
                type="button"
                onClick={() => setViewFilter('admin')}
                className={`btn btn-xs join-item h-6 min-h-0 gap-1 px-2 text-[10px] ${
                  viewFilter === 'admin' ? 'btn-warning' : 'btn-ghost border border-base-300'
                }`}
              >
                <UiIcon icon={Wrench} ascii="[ADM]" className="h-3 w-3" />
                <span>Tạo / Sửa Event DB</span>
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadEvents()}
            className="btn btn-xs btn-ghost border border-base-300 h-6 min-h-0 gap-1 px-2 text-[10px]"
          >
            <UiIcon icon={RefreshCw} ascii="[R]" className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Tải lại</span>
          </button>
        </div>
      </div>

      {/* Status Notice Banner */}
      {bannerMsg && (
        <div
          className={`rounded-sm border px-3 py-2 text-[11px] flex items-center justify-between ${
            bannerMsg.kind === 'ok'
              ? 'border-success/50 bg-success/10 text-success'
              : 'border-error/50 bg-error/10 text-error'
          }`}
        >
          <span>{bannerMsg.text}</span>
          <button type="button" onClick={() => setBannerMsg(null)} className="btn btn-xs btn-ghost h-5 min-h-0">
            x
          </button>
        </div>
      )}

      {/* Admin Create / Edit Form */}
      {viewFilter === 'admin' && overview?.isAdmin && (
        <form
          onSubmit={(e) => void handleSaveAdminEvent(e)}
          className="rounded-sm border border-warning/50 bg-base-200/35 p-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-warning flex items-center gap-1.5">
              <UiIcon icon={ShieldCheck} ascii="[ADMIN]" className="h-4 w-4" />
              <span>
                {formDraft.id ? `CHỈNH SỬA EVENT "${formDraft.id}"` : 'TẠO EVENT MỚI LƯU TRỰC TIẾP VÀO D1 DATABASE'}
              </span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setFormDraft({
                    ...EMPTY_EVENT_DRAFT(),
                    slug: 'daily-trainer-checkin',
                    title: 'Điểm Danh & Nhiệm Vụ Hàng Ngày',
                    subtitle: 'Reset mỗi ngày 00:00 VN — Nhận quà miễn phí + Quest Daily kiếm Vé Leo Tháp!',
                    description: 'Hoàn thành nhiệm vụ hàng ngày để tích thêm Pokédollar, Ultra Ball và Vé Leo Tháp miễn phí.',
                    category: 'hybrid',
                    badgeText: 'DAILY',
                    bannerTone: 'info',
                    repeatCycle: 'daily',
                    directReward: { ...EMPTY_REWARD_DRAFT(), pokemonYen: '15000', ultraBalls: '2' },
                    quests: [
                      {
                        id: 'dq-pve-3',
                        title: 'Thắng 3 trận PvE hôm nay',
                        description: 'Chiến thắng 3 trận Wild hoặc Boss trong ngày.',
                        metric: 'pokemon_daily_pve_wins',
                        target: '3',
                        reward: { ...EMPTY_REWARD_DRAFT(), pokemonYen: '20000' },
                      },
                      {
                        id: 'dq-catch-2',
                        title: 'Bắt 2 Pokémon hôm nay',
                        description: 'Thu phục 2 Pokémon hoang dã bất kỳ trong ngày.',
                        metric: 'pokemon_daily_catches',
                        target: '2',
                        reward: { ...EMPTY_REWARD_DRAFT(), ultraBalls: '5', pokemonBp: '3' },
                      },
                    ],
                    completionBonus: { ...EMPTY_REWARD_DRAFT(), towerTickets: '1', pokemonBp: '5' },
                  })
                }
                className="btn btn-xs btn-info h-6 min-h-0"
              >
                + Mẫu Event Daily
              </button>
              <button
                type="button"
                onClick={() =>
                  setFormDraft({
                    ...EMPTY_EVENT_DRAFT(),
                    slug: 'cross-game-festival',
                    title: 'Lễ Hội Đa Vũ Trụ — Pokémon × Bistro × Đột Biến × Chứng Khoán',
                    subtitle: 'Chơi 4 game song song nhận quà liên thông toàn hệ thống AveroVerse!',
                    description: 'Hoàn thành nhiệm vụ ở Pokémon, Bistro, Vườn Đột Biến & Chứng Khoán để rinh phần thưởng tổng hợp.',
                    category: 'hybrid',
                    badgeText: 'CROSS-GAME',
                    bannerTone: 'secondary',
                    repeatCycle: 'weekly',
                    directReward: {
                      ...EMPTY_REWARD_DRAFT(),
                      pokemonYen: '25000',
                      gardenVnd: '50000',
                      mutantCoins: '1000',
                      bistroGachaTickets: '2',
                    },
                    quests: [
                      {
                        id: 'cg-bistro',
                        title: 'Phục vụ 5 đơn khách Bistro',
                        description: 'Mở Bistro hoặc Nông trại để phục vụ thực khách.',
                        metric: 'garden_restaurant_served',
                        target: '5',
                        reward: {
                          ...EMPTY_REWARD_DRAFT(),
                          bistroXp: '240',
                          flowerSeeds: { sunflower: 3 },
                        },
                      },
                      {
                        id: 'cg-mutant',
                        title: 'Thu hoạch 10 cây Vườn Đột Biến',
                        description: 'Trồng và thu hoạch cây tại Mutant Garden.',
                        metric: 'mutant_harvested',
                        target: '10',
                        reward: {
                          ...EMPTY_REWARD_DRAFT(),
                          mutantCoins: '5000',
                          mutantSupplies: { compost: 3 },
                        },
                      },
                      {
                        id: 'cg-stock',
                        title: 'Thực hiện 2 lệnh Chứng Khoán',
                        description: 'Giao dịch Paper Trading trên bảng giá Chứng khoán.',
                        metric: 'stock_orders_count',
                        target: '2',
                        reward: {
                          ...EMPTY_REWARD_DRAFT(),
                          stockCashVnd: '5000000',
                          pokemonBp: '10',
                        },
                      },
                    ],
                    completionBonus: {
                      ...EMPTY_REWARD_DRAFT(),
                      pokemonYen: '50000',
                      towerTickets: '1',
                      mutantCoins: '10000',
                      bistroGachaTickets: '3',
                    },
                  })
                }
                className="btn btn-xs btn-secondary h-6 min-h-0"
              >
                + Mẫu Cross-Game
              </button>
              {formDraft.id && (
                <button
                  type="button"
                  onClick={() => setFormDraft(EMPTY_EVENT_DRAFT())}
                  className="btn btn-xs btn-ghost h-6 min-h-0"
                >
                  + Tạo Event Mới Trống
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="space-y-0.5 sm:col-span-2">
              <span className="text-[10px] opacity-75">Tiêu đề Event *</span>
              <input
                type="text"
                required
                value={formDraft.title}
                onChange={(e) => setFormDraft((f) => ({ ...f, title: e.target.value }))}
                placeholder="VD: Event Cuối Tuần — Quà & Quest Tháp"
                className="input input-xs h-7 w-full border-base-300 text-[11px]"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] opacity-75">Slug / ID DB (Tự tạo nếu trống)</span>
              <input
                type="text"
                value={formDraft.slug}
                onChange={(e) => setFormDraft((f) => ({ ...f, slug: e.target.value }))}
                placeholder="weekend-tower-rush"
                className="input input-xs h-7 w-full border-base-300 text-[11px]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="space-y-0.5">
              <span className="text-[10px] opacity-75">Phụ đề ngắn</span>
              <input
                type="text"
                value={formDraft.subtitle}
                onChange={(e) => setFormDraft((f) => ({ ...f, subtitle: e.target.value }))}
                placeholder="Nhận quà ngay + Quest leo tháp..."
                className="input input-xs h-7 w-full border-base-300 text-[11px]"
              />
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <label className="space-y-0.5">
                <span className="text-[10px] opacity-75">Loại Event</span>
                <select
                  value={formDraft.category}
                  onChange={(e) => setFormDraft((f) => ({ ...f, category: e.target.value as CommunityEventCategory }))}
                  className="select select-xs h-7 min-h-0 w-full border-base-300 text-[10px]"
                >
                  <option value="hybrid">Quà + Quest</option>
                  <option value="gift">Chỉ Nhận Quà</option>
                  <option value="quest">Chỉ Quest</option>
                  <option value="tournament">Giải Đấu</option>
                </select>
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] opacity-75">Chu kỳ (Repeat)</span>
                <select
                  value={formDraft.repeatCycle}
                  onChange={(e) => setFormDraft((f) => ({ ...f, repeatCycle: e.target.value as CommunityEventRepeatCycle }))}
                  className="select select-xs h-7 min-h-0 w-full border-base-300 text-[10px]"
                >
                  {Object.entries(EVENT_REPEAT_CYCLE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] opacity-75">Badge</span>
                <input
                  type="text"
                  value={formDraft.badgeText}
                  onChange={(e) => setFormDraft((f) => ({ ...f, badgeText: e.target.value }))}
                  className="input input-xs h-7 w-full border-base-300 text-[10px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] opacity-75">Màu viền</span>
                <select
                  value={formDraft.bannerTone}
                  onChange={(e) => setFormDraft((f) => ({ ...f, bannerTone: e.target.value as CommunityEventBannerTone }))}
                  className="select select-xs h-7 min-h-0 w-full border-base-300 text-[10px]"
                >
                  <option value="primary">Primary</option>
                  <option value="warning">Warning (Gold)</option>
                  <option value="success">Success</option>
                  <option value="info">Info</option>
                  <option value="secondary">Secondary</option>
                </select>
              </label>
            </div>
          </div>

          <label className="block space-y-0.5">
            <span className="text-[10px] opacity-75">Mô tả chi tiết Event</span>
            <textarea
              rows={2}
              value={formDraft.description}
              onChange={(e) => setFormDraft((f) => ({ ...f, description: e.target.value }))}
              placeholder="Nội dung chi tiết thể lệ hoặc hướng dẫn nhận quà..."
              className="textarea textarea-xs w-full border-base-300 text-[11px]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
            <label className="space-y-0.5">
              <span className="text-[10px] opacity-75">Starts At (ISO UTC, để trống = mở ngay)</span>
              <input
                type="text"
                value={formDraft.startsAt}
                onChange={(e) => setFormDraft((f) => ({ ...f, startsAt: e.target.value }))}
                placeholder="2026-12-03T00:00:00Z"
                className="input input-xs h-6 w-full border-base-300 text-[10px]"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] opacity-75">Ends At (ISO UTC, để trống = vĩnh viễn)</span>
              <input
                type="text"
                value={formDraft.endsAt}
                onChange={(e) => setFormDraft((f) => ({ ...f, endsAt: e.target.value }))}
                placeholder="2026-12-31T23:59:59Z"
                className="input input-xs h-6 w-full border-base-300 text-[10px]"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] opacity-75">Thứ tự ưu tiên</span>
              <input
                type="number"
                value={formDraft.sortOrder}
                onChange={(e) => setFormDraft((f) => ({ ...f, sortOrder: e.target.value }))}
                className="input input-xs h-6 w-full border-base-300 text-[10px]"
              />
            </label>
            <div className="flex items-center gap-3 pb-1 text-[10px]">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  className="checkbox checkbox-xs checkbox-success"
                  checked={formDraft.enabled}
                  onChange={(e) => setFormDraft((f) => ({ ...f, enabled: e.target.checked }))}
                />
                <span>Đang bật</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  className="checkbox checkbox-xs checkbox-warning"
                  checked={formDraft.requireAuth}
                  onChange={(e) => setFormDraft((f) => ({ ...f, requireAuth: e.target.checked }))}
                />
                <span>Cần đăng nhập</span>
              </label>
            </div>
          </div>

          <EventRewardEditor
            title="QUÀ NHẬN NGAY (DIRECT GIFT - 0 cần làm Quest)"
            draft={formDraft.directReward}
            onChange={(next) => setFormDraft((f) => ({ ...f, directReward: next }))}
            catalog={catalog}
            pokedexList={pokedexList}
          />

          {/* Dynamic Quests Builder */}
          <div className="rounded-sm border border-base-300 bg-base-100 p-2 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[11px] text-info">
                DANH SÁCH QUEST TRONG EVENT ({formDraft.quests.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setFormDraft((f) => ({
                    ...f,
                    quests: [
                      ...f.quests,
                      {
                        id: `q-${f.quests.length + 1}`,
                        title: '',
                        description: '',
                        metric: 'pokemon_pve_wins',
                        target: '5',
                        reward: { ...EMPTY_REWARD_DRAFT(), pokemonYen: '20000' },
                      },
                    ],
                  }))
                }
                className="btn btn-xs btn-info h-6 min-h-0 gap-1 text-[10px]"
              >
                <UiIcon icon={Plus} ascii="[+]" className="h-3 w-3" />
                <span>Thêm Quest</span>
              </button>
            </div>

            {formDraft.quests.map((q, qIdx) => (
              <div key={qIdx} className="rounded-sm border border-base-300 bg-base-200/25 p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[10px]">Quest #{qIdx + 1}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setFormDraft((f) => ({
                        ...f,
                        quests: f.quests.filter((_, i) => i !== qIdx),
                      }))
                    }
                    className="btn btn-xs btn-ghost text-error h-5 min-h-0"
                  >
                    Xóa
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-1.5">
                  <input
                    type="text"
                    placeholder="Tên Quest *"
                    value={q.title}
                    onChange={(e) =>
                      setFormDraft((f) => ({
                        ...f,
                        quests: f.quests.map((item, i) => (i === qIdx ? { ...item, title: e.target.value } : item)),
                      }))
                    }
                    className="input input-xs h-6 border-base-300 sm:col-span-2 text-[10px]"
                  />
                  <select
                    value={q.metric}
                    onChange={(e) =>
                      setFormDraft((f) => ({
                        ...f,
                        quests: f.quests.map((item, i) =>
                          i === qIdx ? { ...item, metric: e.target.value as CommunityEventQuestMetric } : item,
                        ),
                      }))
                    }
                    className="select select-xs h-6 min-h-0 border-base-300 text-[10px]"
                  >
                    {(
                      [
                        ['pokemon', 'Pokémon (Tổng hợp)'],
                        ['pokemon_recurring', 'Pokémon Daily / Weekly (Reset VN)'],
                        ['garden', 'Nông trại, Bistro & Hoa'],
                        ['mutant', 'Vườn Đột Biến'],
                        ['stock', 'Chứng Khoán (Paper Trading)'],
                      ] as const
                    ).map(([groupKey, groupLabel]) => (
                      <optgroup key={groupKey} label={groupLabel}>
                        {metricOptions
                          .filter((m) => m.group === groupKey)
                          .map((m) => (
                            <option key={m.key} value={m.key}>
                              {m.label}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    placeholder="Target"
                    value={q.target}
                    onChange={(e) =>
                      setFormDraft((f) => ({
                        ...f,
                        quests: f.quests.map((item, i) => (i === qIdx ? { ...item, target: e.target.value } : item)),
                      }))
                    }
                    className="input input-xs h-6 border-base-300 text-[10px]"
                  />
                </div>
                <EventRewardEditor
                  title={`Thưởng Quest #${qIdx + 1}`}
                  draft={q.reward}
                  onChange={(nextR) =>
                    setFormDraft((f) => ({
                      ...f,
                      quests: f.quests.map((item, i) => (i === qIdx ? { ...item, reward: nextR } : item)),
                    }))
                  }
                  catalog={catalog}
                  pokedexList={pokedexList}
                />
              </div>
            ))}
          </div>

          <EventRewardEditor
            title="QUÀ HOÀN THÀNH TOÀN BỘ QUEST (COMPLETION BONUS)"
            draft={formDraft.completionBonus}
            onChange={(next) => setFormDraft((f) => ({ ...f, completionBonus: next }))}
            catalog={catalog}
            pokedexList={pokedexList}
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setViewFilter('active')}
              className="btn btn-xs btn-ghost h-7 min-h-0"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={busyKey === 'admin-save'}
              className="btn btn-xs btn-warning h-7 min-h-0 px-4 font-bold"
            >
              {busyKey === 'admin-save' ? 'Đang lưu D1...' : 'Lưu Event Vào Database'}
            </button>
          </div>
        </form>
      )}

      {/* Admin Direct Player Inspect & Reward Grant Console */}
      {viewFilter === 'admin' && overview?.isAdmin && (
        <div className="rounded-sm border border-info/50 bg-base-200/35 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-info flex items-center gap-1.5">
              <UiIcon icon={Sparkles} ascii="[GRANT]" className="h-4 w-4" />
              <span>TRA CỨU &amp; PHÁT QUÀ TRỰC TIẾP CHO NGƯỜI CHƠI (TOÀN BỘ GAME)</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={grantTarget}
              onChange={(e) => setGrantTarget(e.target.value)}
              placeholder="Nhập @username, email, user ID hoặc guestId..."
              className="input input-xs h-7 flex-1 min-w-[200px] border-base-300 text-[11px]"
            />
            <button
              type="button"
              disabled={!grantTarget.trim() || busyKey === 'admin-inspect'}
              onClick={() => void handleInspectPlayer()}
              className="btn btn-xs btn-info h-7 min-h-0 px-3"
            >
              {busyKey === 'admin-inspect' ? 'Đang tìm...' : 'Tra cứu State'}
            </button>
          </div>

          {inspectedPlayer && (
            <div className="rounded-sm border border-base-300 bg-base-100 p-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[10px]">
              <div>
                <div className="font-bold text-warning">
                  Pokémon (@{inspectedPlayer.username})
                </div>
                <div>
                  ¥ {inspectedPlayer.pokemon.yen.toLocaleString('en-US')} · {inspectedPlayer.pokemon.battlePoints} BP ·{' '}
                  {inspectedPlayer.pokemon.towerTickets} Vé
                </div>
                <div>
                  Tháp F{inspectedPlayer.pokemon.battleTowerBest} · PvE {inspectedPlayer.pokemon.pveWins} · Dex{' '}
                  {inspectedPlayer.pokemon.dexCount}
                </div>
                <div className="opacity-75">
                  Team {inspectedPlayer.pokemon.partyCount}/6 · Box {inspectedPlayer.pokemon.boxCount}
                </div>
              </div>
              <div>
                <div className="font-bold text-success">Nông trại &amp; Bistro &amp; Hoa</div>
                <div>VNĐ: {inspectedPlayer.garden.balanceVnd.toLocaleString('en-US')}đ</div>
                <div>
                  Cycle #{inspectedPlayer.garden.cycle} · Bistro Lv.{inspectedPlayer.garden.restaurantLevel} (
                  {inspectedPlayer.garden.restaurantServed} đơn)
                </div>
                <div className="opacity-75">
                  Vé Gacha: {inspectedPlayer.garden.bistroGachaTickets} · Hoa: {inspectedPlayer.garden.flowersHarvested}
                </div>
              </div>
              <div>
                <div className="font-bold text-accent">Vườn Đột Biến</div>
                <div>Coins: {inspectedPlayer.mutant.coins.toLocaleString('en-US')}</div>
                <div>Farming Lv.{inspectedPlayer.mutant.farmingLevel}</div>
                <div className="opacity-75">
                  Trồng {inspectedPlayer.mutant.planted} · Thu {inspectedPlayer.mutant.harvested} · Index{' '}
                  {inspectedPlayer.mutant.discoveredEffects}
                </div>
              </div>
              <div>
                <div className="font-bold text-primary">Chứng Khoán (Paper)</div>
                {inspectedPlayer.stock ? (
                  <>
                    <div>Tiền mặt: {inspectedPlayer.stock.cashVnd.toLocaleString('en-US')}đ</div>
                    <div>
                      Mã giữ: {inspectedPlayer.stock.positionsCount} · Lệnh: {inspectedPlayer.stock.ordersCount}
                    </div>
                  </>
                ) : (
                  <div className="opacity-65">Chưa mở danh mục Paper Trading</div>
                )}
              </div>
            </div>
          )}

          <EventRewardEditor
            title="CHỌN GÓI QUÀ PHÁT TRỰC TIẾP"
            draft={grantDraft}
            onChange={setGrantDraft}
            catalog={catalog}
            pokedexList={pokedexList}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={grantNote}
              onChange={(e) => setGrantNote(e.target.value)}
              placeholder="Ghi chú lý do phát quà (lưu server log)..."
              className="input input-xs h-7 flex-1 min-w-[200px] border-base-300 text-[11px]"
            />
            <button
              type="button"
              disabled={!grantTarget.trim() || busyKey === 'admin-grant'}
              onClick={() => void handleDirectGrant()}
              className="btn btn-xs btn-success h-7 min-h-0 px-4 font-bold"
            >
              {busyKey === 'admin-grant' ? 'Đang gửi...' : 'Phát Quà Ngay Cho Người Chơi'}
            </button>
          </div>
        </div>
      )}

      {/* Event List */}
      {loading && !overview ? (
        <div className="rounded-sm border border-base-300 p-6 text-center opacity-70">
          Đang đồng bộ danh sách Sự Kiện từ Cloudflare D1...
        </div>
      ) : visibleEvents.length === 0 ? (
        <div className="rounded-sm border border-base-300 bg-base-200/30 p-6 text-center space-y-2">
          <div className="font-bold opacity-80">Chưa có Event nào đang diễn ra.</div>
          {overview?.isAdmin && (
            <button type="button" onClick={() => setViewFilter('admin')} className="btn btn-xs btn-warning">
              + Tạo Event đầu tiên
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleEvents.map((ev) => {
            const st = STATUS_BADGES[ev.status];
            const needsLogin = ev.requireAuth && !overview?.playerSummary.isAuthenticated;

            return (
              <div
                key={ev.id}
                className={`rounded-sm border ${TONE_BORDER_CLASSES[ev.bannerTone]} bg-base-200/30 p-3 space-y-2.5`}
              >
                {/* Event Header */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`badge badge-xs font-bold ${TONE_BADGE_CLASSES[ev.bannerTone]}`}>
                        {ev.badgeText}
                      </span>
                      <span className={`badge badge-xs font-mono ${st.cls}`}>{st.label}</span>
                      {ev.repeatCycle !== 'once' && (
                        <span className="badge badge-xs badge-info font-mono uppercase">
                          {ev.repeatCycle === 'daily'
                            ? 'HÀNG NGÀY'
                            : ev.repeatCycle === 'weekly'
                              ? 'HÀNG TUẦN'
                              : 'HÀNG THÁNG'}
                        </span>
                      )}
                      {ev.requireAuth && (
                        <span className="badge badge-xs badge-outline">Cần Đăng Nhập</span>
                      )}
                      <h2 className="font-bold text-sm text-base-content">{ev.title}</h2>
                    </div>
                    {ev.subtitle && <div className="text-[11px] font-semibold text-primary">{ev.subtitle}</div>}
                    <p className="text-[11px] opacity-80 leading-relaxed">{ev.description}</p>
                    <div className="flex flex-wrap items-center gap-3 text-[10px] opacity-65 pt-0.5">
                      <span className="flex items-center gap-1">
                        <UiIcon icon={Clock} ascii="[T]" className="h-3 w-3" />
                        {ev.startsAt || ev.endsAt
                          ? `${ev.startsAt ? ev.startsAt.slice(0, 10) : 'Ngay'} → ${ev.endsAt ? ev.endsAt.slice(0, 10) : 'Vô thời hạn'}`
                          : 'Sự kiện thường trực'}
                      </span>
                      {ev.repeatCycle !== 'once' && (
                        <span>Chu kỳ: {ev.cycleKey} (Reset 00:00 VN)</span>
                      )}
                      <span>Đã phát: {ev.totalClaims} lượt nhận</span>
                      <span className="font-mono opacity-60">DB:{ev.id}</span>
                    </div>
                  </div>

                  {overview?.isAdmin && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEditEvent(ev)}
                        className="btn btn-xs btn-ghost border border-base-300 h-6 min-h-0 px-2 text-[10px]"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `toggle:${ev.id}`}
                        onClick={() => void handleToggleEvent(ev)}
                        className="btn btn-xs btn-ghost border border-base-300 h-6 min-h-0 px-2 text-[10px]"
                      >
                        {ev.enabled ? 'Tạm ẩn' : 'Bật lại'}
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `del:${ev.id}`}
                        onClick={() => void handleDeleteEvent(ev)}
                        className="btn btn-xs btn-ghost border border-error/40 text-error h-6 min-h-0 px-1.5"
                        title="Xóa Event khỏi D1"
                      >
                        <UiIcon icon={Trash2} ascii="[X]" className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Auth Warning Banner if Event Requires Login */}
                {needsLogin && (
                  <div className="rounded-sm border border-warning/40 bg-warning/10 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px]">
                    <span>Event này yêu cầu đăng nhập tài khoản để nhận thưởng.</span>
                    {onOpenAuthModal && (
                      <button type="button" onClick={onOpenAuthModal} className="btn btn-xs btn-warning h-5 min-h-0">
                        Đăng Nhập
                      </button>
                    )}
                  </div>
                )}

                {/* Direct Gift Box */}
                {ev.directReward && (
                  <div className="rounded-sm border border-warning/45 bg-warning/10 p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-1">
                      <div className="font-bold text-[11px] text-warning flex items-center gap-1.5">
                        <UiIcon icon={Sparkles} ascii="[*]" className="h-3.5 w-3.5" />
                        <span>QUÀ TẶNG NHẬN NGAY</span>
                      </div>
                      {renderRewardBadges(ev.directReward)}
                    </div>

                    {ev.directClaimed ? (
                      <span className="badge badge-sm badge-success font-bold gap-1 py-2.5 px-3">
                        <UiIcon icon={CheckCircle2} ascii="[OK]" className="h-3.5 w-3.5" />
                        <span>Đã Nhận Quà ✓</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!ev.canClaimDirect || busyKey === `${ev.id}:direct`}
                        onClick={() => void handleClaim(ev.id, 'direct')}
                        className="btn btn-sm btn-warning h-8 min-h-0 gap-1.5 font-bold"
                      >
                        <UiIcon icon={Gift} ascii="[GET]" className="h-3.5 w-3.5" />
                        <span>{busyKey === `${ev.id}:direct` ? 'Đang phát...' : 'Nhận Quà Ngay'}</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Event Quests */}
                {ev.quests.length > 0 && (() => {
                  const activeQuestFilter = questFilters[ev.id] ?? 'all';
                  const claimableCount = ev.quests.filter((q) => q.canClaim).length;
                  const visibleQuests = ev.quests.filter((q) => {
                    if (activeQuestFilter === 'claimable') return q.canClaim;
                    if (activeQuestFilter === 'unclaimed') return !q.claimed;
                    if (activeQuestFilter === 'claimed') return q.claimed;
                    return true;
                  });

                  return (
                    <>
                      <UiDivider />
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-[11px] text-info flex flex-wrap items-center gap-1.5">
                            <UiIcon icon={Trophy} ascii="[Q]" className="h-3.5 w-3.5" />
                            <span>
                              NHIỆM VỤ EVENT ({ev.quests.filter((q) => q.completed || q.claimed).length}/{ev.quests.length})
                            </span>
                            {claimableCount > 0 && (
                              <span className="badge badge-xs badge-success font-mono font-bold">
                                {claimableCount} sẵn sàng nhận
                              </span>
                            )}
                          </div>

                          {ev.quests.length > 6 && (
                            <div className="join">
                              {(
                                [
                                  ['all', 'Tất cả'],
                                  ['claimable', 'Có thể nhận'],
                                  ['unclaimed', 'Chưa nhận'],
                                  ['claimed', 'Đã nhận'],
                                ] as const
                              ).map(([mode, lbl]) => (
                                <button
                                  key={mode}
                                  type="button"
                                  onClick={() =>
                                    setQuestFilters((prev) => ({ ...prev, [ev.id]: mode }))
                                  }
                                  className={`btn btn-xs join-item h-5 min-h-0 px-2 text-[9px] ${
                                    activeQuestFilter === mode
                                      ? 'btn-info'
                                      : 'btn-ghost border border-base-300'
                                  }`}
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className={ev.quests.length > 9 ? 'max-h-[460px] overflow-y-auto pr-1' : undefined}>
                          {visibleQuests.length === 0 ? (
                            <div className="rounded-sm border border-base-300 bg-base-100 p-3 text-center text-[10px] opacity-65">
                              Không có nhiệm vụ nào khớp bộ lọc hiện tại.
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                              {visibleQuests.map((q) => {
                                const claimKey = `quest:${q.id}` as const;
                                const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
                                return (
                                  <div
                                    key={q.id}
                                    className={`rounded-sm border p-2 space-y-1.5 flex flex-col justify-between ${
                                      q.claimed
                                        ? 'border-success/40 bg-success/5'
                                        : q.completed
                                          ? 'border-info/55 bg-info/10'
                                          : 'border-base-300 bg-base-100'
                                    }`}
                                  >
                                    <div className="space-y-1">
                                      <div className="flex items-start justify-between gap-1">
                                        <span className="font-bold text-[11px] leading-tight">{q.title}</span>
                                        <span className="font-mono text-[10px] font-bold shrink-0">
                                          {Math.min(q.progress, q.target)}/{q.target}
                                        </span>
                                      </div>
                                      {q.description && (
                                        <div className="text-[10px] opacity-75 leading-snug">{q.description}</div>
                                      )}
                                      <UiProgressBar
                                        value={Math.min(q.progress, q.target)}
                                        max={q.target}
                                        tone={q.completed ? 'success' : 'info'}
                                        className="w-full h-1.5"
                                      />
                                      <div className="text-[9px] opacity-60 flex justify-between">
                                        <span>{EVENT_QUEST_METRIC_LABELS[q.metric]}</span>
                                        <span>{pct}%</span>
                                      </div>
                                    </div>

                                    <div className="pt-1 flex flex-wrap items-center justify-between gap-1.5 border-t border-base-300/60">
                                      {renderRewardBadges(q.reward)}
                                      {q.claimed ? (
                                        <span className="badge badge-xs badge-success font-bold">Đã nhận ✓</span>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={!q.canClaim || busyKey === `${ev.id}:${claimKey}`}
                                          onClick={() => void handleClaim(ev.id, claimKey)}
                                          className="btn btn-xs btn-info h-6 min-h-0 px-2 font-bold"
                                        >
                                          {busyKey === `${ev.id}:${claimKey}`
                                            ? '...'
                                            : q.completed
                                              ? 'Nhận Thưởng'
                                              : 'Chưa đạt'}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    </>
                  );
                })()}

                {/* Completion Bonus Footer */}
                {ev.completionBonus && (
                  <div className="rounded-sm border border-secondary/45 bg-secondary/10 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-bold text-[11px] text-secondary">
                        THƯỞNG HOÀN TẤT TOÀN BỘ QUEST EVENT
                      </div>
                      {renderRewardBadges(ev.completionBonus)}
                    </div>
                    {ev.bonusClaimed ? (
                      <span className="badge badge-sm badge-success font-bold">Đã Nhận Bonus ✓</span>
                    ) : (
                      <button
                        type="button"
                        disabled={!ev.canClaimBonus || busyKey === `${ev.id}:bonus`}
                        onClick={() => void handleClaim(ev.id, 'bonus')}
                        className="btn btn-xs btn-secondary h-7 min-h-0 px-3 font-bold"
                      >
                        {ev.canClaimBonus ? 'Nhận Completion Bonus!' : 'Hoàn thành hết Quest để mở'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
