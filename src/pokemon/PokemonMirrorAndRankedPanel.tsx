/**
 * @file src/pokemon/PokemonMirrorAndRankedPanel.tsx
 * @brief Modular Offline Async PvP Mirror Arena (Strict 0 ELO) and Online PvP Season / ELO Leaderboard UI panels.
 */

import type {
  PokemonMirrorOpponent,
  PokemonPvpLeaderboardSnapshot,
  PokemonTrainerState,
} from '../../shared/types';
import {
  getPvpRankTier,
  getPvpSeasonRewardBundle,
  getVnDateKey,
  getVnSeasonMonthInfo,
  MAX_DAILY_MIRROR_REWARDS,
  MIN_PVP_SEASON_GAMES,
} from './pokemonEngine';
import { formatPokemonName } from './pokedexData';
import { useStealthFormatter } from '../utils/stealthText';

/**
 * @brief Formats remaining milliseconds into `Xd Yh` countdown text.
 * @param ms Remaining duration in milliseconds.
 * @return Compact countdown label.
 */
function formatSeasonCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  return `${days}d ${hours}h`;
}

/**
 * @brief Renders the Ranked PvP Season card (rewards + Top 25 Online ELO Leaderboard).
 * @param props Trainer state, PvP leaderboard snapshot, loading flag, busy flag, refresh/claim/profile handlers.
 * @return Season & ELO Leaderboard UI section.
 */
export function PokemonPvpSeasonPanel({
  trainer,
  leaderboard,
  loading,
  busy,
  onRefresh,
  onClaimSeasonReward,
  onOpenProfile,
}: {
  trainer: PokemonTrainerState;
  leaderboard: PokemonPvpLeaderboardSnapshot | null;
  loading: boolean;
  busy: boolean;
  onRefresh: () => void;
  onClaimSeasonReward: () => void;
  onOpenProfile: (identifier: string) => void;
}) {
  const fmtUi = useStealthFormatter();
  const { seasonKey, seasonEndsInMs } = getVnSeasonMonthInfo();
  const seasonGames = trainer.pvpSeasonKey === seasonKey ? (trainer.pvpSeasonGames ?? 0) : 0;
  const lifetimeOnline =
    (trainer.careerStats?.pvpOnlineWins ?? trainer.pvpWins) +
    (trainer.careerStats?.pvpOnlineLosses ?? trainer.pvpLosses);
  const eligibleGames = Math.max(seasonGames, lifetimeOnline);
  const peakElo = Math.max(trainer.pvpElo ?? 1000, trainer.pvpSeasonPeakElo ?? trainer.pvpElo ?? 1000);
  const rewardBundle = getPvpSeasonRewardBundle(peakElo);
  const tierInfo = getPvpRankTier(peakElo);
  const alreadyClaimed = trainer.lastClaimedPvpSeason === seasonKey;
  const canClaim = !alreadyClaimed && eligibleGames >= MIN_PVP_SEASON_GAMES;

  return (
    <div className="border border-info/50 bg-base-200/30 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
        <span className="font-semibold text-info">
          {fmtUi(`🏆 Ranked PvP Season ${leaderboard?.seasonKey ?? seasonKey} (Còn ${formatSeasonCountdown(leaderboard?.seasonEndsInMs ?? seasonEndsInMs)})`)}
        </span>
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          <span className={`border px-1.5 py-0 font-bold ${tierInfo.badgeClass}`}>
            Peak: {tierInfo.tier} ({peakElo} ELO)
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="border border-base-300 bg-base-100 px-2 py-0.5 text-[10px] hover:bg-base-200 disabled:opacity-40"
          >
            {loading ? 'Đang tải...' : fmtUi('[↻ BXH ELO]')}
          </button>
        </div>
      </div>

      {/* Season Reward Claim Banner */}
      <div className="border border-base-300 bg-base-100 p-2 flex flex-wrap items-center justify-between gap-2 text-[10px]">
        <div className="space-y-0.5">
          <div className="font-semibold">
            Gói Thưởng Hạng {rewardBundle.tier}: +¥{rewardBundle.yen.toLocaleString('en-US')} · +{rewardBundle.bp}{' '}
            BP · +{rewardBundle.itemQty}x {rewardBundle.itemName}
          </div>
          <div className="text-[9px] text-base-content/65">
            Điều kiện: Đánh tối thiểu {MIN_PVP_SEASON_GAMES} trận PvP Online (Tiến độ: {Math.min(MIN_PVP_SEASON_GAMES, eligibleGames)}/{MIN_PVP_SEASON_GAMES}) —{' '}
            <span className="text-warning">Offline Mirror KHÔNG tính vào Ranked Season</span>.
          </div>
        </div>
        <button
          type="button"
          disabled={busy || !canClaim}
          onClick={onClaimSeasonReward}
          className={`border px-2.5 py-1 text-[10px] font-semibold ${
            alreadyClaimed
              ? 'border-success/50 bg-success/10 text-success'
              : canClaim
                ? 'border-warning bg-warning/20 text-warning hover:bg-warning/30'
                : 'border-base-300 text-base-content/50'
          } disabled:opacity-50`}
        >
          {alreadyClaimed ? fmtUi(`[✓ Đã nhận mùa ${seasonKey}]`) : fmtUi('[🎁 Nhận Thưởng Season]')}
        </button>
      </div>

      {/* Top 25 Online ELO Leaderboard */}
      {!leaderboard || leaderboard.entries.length === 0 ? (
        <div className="border border-base-300 bg-base-100 p-2.5 text-[10px] text-base-content/55">
          // Chưa có trận PvP Online tính ELO nào được ghi nhận trong BXH.
        </div>
      ) : (
        <div className="divide-y divide-base-300/60 border border-base-300 bg-base-100 max-h-60 overflow-y-auto">
          {leaderboard.entries.map((row) => {
            const rTier = getPvpRankTier(row.pvpElo);
            return (
              <div key={`${row.ownerId}-${row.rank}`} className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px]">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="font-bold text-warning w-6">#{row.rank}</span>
                  <span className="font-semibold truncate">{row.displayName}</span>
                  <span className="text-base-content/50">@{row.username}</span>
                  <span className={`border px-1 py-0 text-[8px] font-bold ${rTier.badgeClass}`}>
                    {rTier.tier} {row.pvpElo}
                  </span>
                  <span className="text-[9px] text-base-content/60">
                    ({row.pvpWins}W/{row.pvpLosses}L · Lead: {formatPokemonName(row.leadName)} Lv.{row.leadLevel})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenProfile(row.username || row.ownerId)}
                  className="shrink-0 border border-info/50 bg-info/10 px-1.5 py-0 text-[9px] text-info hover:bg-info/20"
                >
                  {fmtUi('[🪪 Hồ sơ]')}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * @brief Renders the Offline Async PvP Mirror Arena (Strict 0 ELO AI opponents from D1).
 * @param props Trainer state, Mirror opponents list, loading/busy flags, refresh/challenge/profile handlers.
 * @return Offline Mirror Arena UI section.
 */
export function PokemonMirrorArenaPanel({
  trainer,
  opponents,
  loading,
  busy,
  onRefresh,
  onChallengeMirror,
  onOpenProfile,
}: {
  trainer: PokemonTrainerState;
  opponents: PokemonMirrorOpponent[];
  loading: boolean;
  busy: boolean;
  onRefresh: () => void;
  onChallengeMirror: (opp: PokemonMirrorOpponent) => void;
  onOpenProfile: (identifier: string) => void;
}) {
  const fmtUi = useStealthFormatter();
  const todayKey = getVnDateKey();
  const usedDaily = trainer.dailyMirrorRewardDate === todayKey ? (trainer.dailyMirrorRewardCount ?? 0) : 0;

  return (
    <div className="border border-warning/60 bg-base-200/30 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-warning">{fmtUi('// 🤖 Offline Async PvP Mirror Arena')}</span>
          <span className="border border-error/70 bg-error/15 px-1.5 py-0 text-[9px] font-bold text-error uppercase">
            STRICT 0 ELO · PRACTICE
          </span>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={onRefresh}
          className="border border-base-300 bg-base-100 px-2 py-0.5 text-[10px] hover:bg-base-200 disabled:opacity-40"
        >
          {loading ? 'Đang tải...' : fmtUi('[↻ Quét đối thủ]')}
        </button>
      </div>

      <div className="border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-[10px] text-warning space-y-0.5">
        <div>
          <strong>{fmtUi('⚠️ Lưu ý công bằng:')}</strong> Đấu Offline Mirror dùng đội hình thật của người chơi khác do AI điều khiển —{' '}
          <strong>TUYỆT ĐỐI KHÔNG CỘNG HOẶC TRỪ ĐIỂM ELO PVP ONLINE</strong>.
        </div>
        <div className="text-base-content/75">
          Lượt nhận thưởng hôm nay ({todayKey}):{' '}
          <strong className={usedDaily < MAX_DAILY_MIRROR_REWARDS ? 'text-success' : 'text-base-content/60'}>
            {usedDaily}/{MAX_DAILY_MIRROR_REWARDS} trận
          </strong>{' '}
          (+3,000–12,000 ¥ &amp; +2 BP/trận; vượt 5 trận vẫn đấu tập lấy EXP &amp; +500 ¥).
        </div>
      </div>

      {opponents.length === 0 ? (
        <div className="border border-base-300 bg-base-100 p-3 text-[10px] text-base-content/55">
          {fmtUi('// Chưa tìm thấy đội hình Trainer khác khả dụng. Hãy bấm [↻ Quét đối thủ] để làm mới.')}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {opponents.map((opp) => {
            const tier = getPvpRankTier(opp.pvpElo);
            return (
              <div
                key={opp.ownerId}
                className="border border-base-300 bg-base-100 p-2 flex flex-col justify-between gap-2 text-[10px]"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="flex flex-wrap items-center gap-1 min-w-0">
                      <span className="font-semibold truncate">{opp.displayName}</span>
                      <span className="text-base-content/50 text-[9px]">@{opp.username}</span>
                    </div>
                    <span className={`border px-1 py-0 text-[8px] font-bold ${tier.badgeClass}`}>
                      {tier.tier} {opp.pvpElo}
                    </span>
                  </div>
                  <div className="text-[9px] text-base-content/65">
                    Party: {opp.partyCount} Pokémon · Avg Lv.{opp.avgLevel} · Tower F#{opp.battleTowerBest}
                  </div>
                  <div className="flex flex-wrap gap-1 text-[8px]">
                    {opp.party.slice(0, 6).map((m) => (
                      <span
                        key={m.uid}
                        className="border border-base-300 bg-base-200/50 px-1 py-0 text-base-content/80"
                      >
                        {m.isShiny ? fmtUi('★ ') : ''}
                        {formatPokemonName(m.name)} Lv.{m.level}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-base-300/60">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(opp.username || opp.ownerId)}
                    className="border border-base-300 bg-base-100 px-2 py-0.5 text-[9px] hover:border-info/60"
                  >
                    {fmtUi('[🪪 Hồ sơ]')}
                  </button>
                  <button
                    type="button"
                    disabled={busy || Boolean(trainer.activeEncounter)}
                    onClick={() => onChallengeMirror(opp)}
                    title={
                      trainer.activeEncounter
                        ? 'Hãy hoàn thành trận đang đấu trước'
                        : 'Đấu với bản sao AI của đội hình này (Không đổi ELO)'
                    }
                    className="border border-warning/70 bg-warning/15 px-2.5 py-0.5 text-[9px] font-semibold text-warning hover:bg-warning/25 disabled:opacity-40"
                  >
                    {fmtUi('[🤖 Đấu Mirror · 0 ELO]')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
