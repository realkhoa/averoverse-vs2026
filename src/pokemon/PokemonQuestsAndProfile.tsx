/**
 * @file src/pokemon/PokemonQuestsAndProfile.tsx
 * @brief Modular UI components for Daily/Weekly Quests, Pokédex Milestones, Trainer Profile Card, and Public Profile Modal.
 */

import type { PokemonPublicProfile, PokemonTrainerState } from '../../shared/types';
import {
  computeTrainerAchievements,
  DEX_MILESTONES,
  getPvpRankTier,
  resolveMvpAndTopTypes,
  syncQuestBoard,
  WORLD_BOSSES,
} from './pokemonEngine';
import { formatDexId, formatPokemonName, getFallbackAsciiPortrait } from './pokedexData';
import { PokemonAsciiAvatar } from './PokemonAsciiAvatar';
import { useStealthFormatter } from '../utils/stealthText';

/**
 * @brief Renders an ASCII progress bar for quest completion tracking.
 * @param progress Current numeric progress.
 * @param target Completion threshold.
 * @param width Character bar width.
 * @return ASCII block bar string.
 */
function renderQuestBar(progress: number, target: number, width = 12): string {
  const ratio = Math.max(0, Math.min(1, progress / Math.max(1, target)));
  const filled = Math.round(ratio * width);
  return `[${'█'.repeat(filled)}${'░'.repeat(width - filled)}]`;
}

/**
 * @brief Renders Daily/Weekly Quests and Pokédex Completion Milestones with one-click reward claims.
 * @param props Trainer state, busy guard, quest claim callback, and Dex milestone claim callback.
 * @return Quests & Milestones UI section.
 */
export function PokemonQuestsPanel({
  trainer,
  busy,
  onClaimQuest,
  onClaimDexMilestone,
}: {
  trainer: PokemonTrainerState;
  busy: boolean;
  onClaimQuest: (questId: string) => void;
  onClaimDexMilestone: (threshold: number) => void;
}) {
  const fmtUi = useStealthFormatter();
  const board = syncQuestBoard(trainer.questBoard);
  const dailyQuests = board.items.filter((q) => q.period === 'daily');
  const weeklyQuests = board.items.filter((q) => q.period === 'weekly');
  const claimedSet = new Set(trainer.claimedDexMilestones ?? []);
  const caughtCount = trainer.caughtDexIds.length;

  return (
    <div className="space-y-3 max-w-4xl">
      {/* Daily & Weekly Quests */}
      <div className="border border-base-300 bg-base-200/30 p-3 space-y-3">
        <div className="border-b border-base-300 pb-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-info">// Bảng Nhiệm Vụ (Daily &amp; Weekly Quests)</span>
          <span className="text-[10px] text-base-content/60">
            Ngày: {board.dailyKey} · Tuần: {board.weeklyKey} (Reset 00:00 UTC+7)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Daily Column */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold text-warning uppercase tracking-wider">
              {fmtUi(`☀️ Nhiệm vụ Hàng ngày (${dailyQuests.filter((q) => q.claimed).length}/${dailyQuests.length})`)}
            </div>
            {dailyQuests.map((q) => {
              const ready = !q.claimed && q.progress >= q.target;
              return (
                <div
                  key={q.id}
                  className={`border p-2 space-y-1 text-[10px] ${
                    q.claimed
                      ? 'border-base-300/60 bg-base-200/40 opacity-65'
                      : ready
                        ? 'border-success/70 bg-success/10'
                        : 'border-base-300 bg-base-100'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold">{fmtUi(q.title)}</span>
                    <span className={ready ? 'text-success font-bold' : 'text-base-content/70'}>
                      {q.progress}/{q.target}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[9px]">
                    <span className="text-base-content/65">
                      {fmtUi(renderQuestBar(q.progress, q.target))} · Thưởng:{' '}
                      {q.reward.yen ? `+¥${q.reward.yen.toLocaleString('en-US')}` : ''}
                      {q.reward.bp ? ` +${q.reward.bp} BP` : ''}
                      {q.reward.itemName ? ` +${q.reward.itemQty ?? 1}x ${q.reward.itemName}` : ''}
                    </span>
                    <button
                      type="button"
                      disabled={busy || !ready}
                      onClick={() => onClaimQuest(q.id)}
                      className={`border px-2 py-0.5 text-[9px] font-semibold ${
                        q.claimed
                          ? 'border-base-300 text-base-content/50'
                          : ready
                            ? 'border-success bg-success/20 text-success hover:bg-success/30'
                            : 'border-base-300 text-base-content/45'
                      } disabled:opacity-45`}
                    >
                      {q.claimed ? fmtUi('[✓ Đã nhận]') : ready ? fmtUi('[🎁 Nhận quà]') : '[Đang làm]'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Weekly Column */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold text-purple-300 uppercase tracking-wider">
              {fmtUi(`🗓️ Nhiệm vụ Hàng tuần (${weeklyQuests.filter((q) => q.claimed).length}/${weeklyQuests.length})`)}
            </div>
            {weeklyQuests.map((q) => {
              const ready = !q.claimed && q.progress >= q.target;
              return (
                <div
                  key={q.id}
                  className={`border p-2 space-y-1 text-[10px] ${
                    q.claimed
                      ? 'border-base-300/60 bg-base-200/40 opacity-65'
                      : ready
                        ? 'border-success/70 bg-success/10'
                        : 'border-base-300 bg-base-100'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold">{fmtUi(q.title)}</span>
                    <span className={ready ? 'text-success font-bold' : 'text-base-content/70'}>
                      {q.progress}/{q.target}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[9px]">
                    <span className="text-base-content/65">
                      {fmtUi(renderQuestBar(q.progress, q.target))} · Thưởng:{' '}
                      {q.reward.yen ? `+¥${q.reward.yen.toLocaleString('en-US')}` : ''}
                      {q.reward.bp ? ` +${q.reward.bp} BP` : ''}
                      {q.reward.itemName ? ` +${q.reward.itemQty ?? 1}x ${q.reward.itemName}` : ''}
                    </span>
                    <button
                      type="button"
                      disabled={busy || !ready}
                      onClick={() => onClaimQuest(q.id)}
                      className={`border px-2 py-0.5 text-[9px] font-semibold ${
                        q.claimed
                          ? 'border-base-300 text-base-content/50'
                          : ready
                            ? 'border-success bg-success/20 text-success hover:bg-success/30'
                            : 'border-base-300 text-base-content/45'
                      } disabled:opacity-45`}
                    >
                      {q.claimed ? fmtUi('[✓ Đã nhận]') : ready ? fmtUi('[🎁 Nhận quà]') : '[Đang làm]'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Pokédex Completion Milestones */}
      <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
        <div className="border-b border-base-300 pb-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-warning">// Mốc Hoàn Thành Pokédex (Dex Milestones)</span>
          <span className="text-[10px] text-info font-semibold">
            Đã sở hữu: {caughtCount} / 1,025 loài ({Math.floor((caughtCount / 1025) * 100)}%)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {DEX_MILESTONES.map((ms) => {
            const isClaimed = claimedSet.has(ms.threshold);
            const isUnlocked = caughtCount >= ms.threshold;
            const canClaim = isUnlocked && !isClaimed;
            return (
              <div
                key={ms.threshold}
                className={`border p-2 space-y-1 text-[10px] ${
                  isClaimed
                    ? 'border-success/40 bg-success/5 opacity-75'
                    : canClaim
                      ? 'border-warning bg-warning/15'
                      : 'border-base-300 bg-base-100'
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-semibold">
                  <span>{ms.title}</span>
                  <span className={isUnlocked ? 'text-success' : 'text-base-content/50'}>
                    {Math.min(caughtCount, ms.threshold)}/{ms.threshold}
                  </span>
                </div>
                <div className="text-[9px] text-base-content/65">
                  Quà: +¥{(ms.reward.yen ?? 0).toLocaleString('en-US')}
                  {ms.reward.bp ? ` · +${ms.reward.bp} BP` : ''}
                  {ms.reward.itemName ? ` · +${ms.reward.itemQty ?? 1}x ${ms.reward.itemName}` : ''}
                </div>
                <button
                  type="button"
                  disabled={busy || !canClaim}
                  onClick={() => onClaimDexMilestone(ms.threshold)}
                  className={`w-full border px-2 py-0.5 text-[9px] font-semibold ${
                    isClaimed
                      ? 'border-success/40 text-success'
                      : canClaim
                        ? 'border-warning bg-warning/20 text-warning hover:bg-warning/30'
                        : 'border-base-300 text-base-content/45'
                  } disabled:opacity-45`}
                >
                  {isClaimed ? fmtUi('✓ Đã nhận thưởng') : canClaim ? fmtUi('🎁 Nhận mốc Pokédex') : `Cần thêm ${ms.threshold - caughtCount} loài`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * @brief Renders an expanded Trainer Career Profile Card for the signed-in trainer inside the Party tab.
 * @param props Trainer state, defeated boss set, and click-to-inspect callback for opening Pokédex.
 * @return Detailed Trainer Profile Card element.
 */
export function PokemonTrainerProfileCard({
  trainer,
  defeatedBossSet,
  onInspectPokemon,
}: {
  trainer: PokemonTrainerState;
  defeatedBossSet: ReadonlySet<string>;
  onInspectPokemon?: (dexId: number) => void;
}) {
  const fmtUi = useStealthFormatter();
  const selfElo = trainer.pvpElo ?? 1000;
  const selfTier = getPvpRankTier(selfElo);
  const achievements = computeTrainerAchievements(trainer);
  const stats = trainer.careerStats ?? {};
  const { mvpMon, mvpWins, topTypes } = resolveMvpAndTopTypes(trainer);

  return (
    <div className="border border-base-300 bg-base-100 p-2.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300/70 pb-1.5 text-[10px]">
        <span className="font-semibold text-info">// Trainer Career Profile Card &amp; Badges</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`border px-1.5 py-0 text-[9px] font-bold ${selfTier.badgeClass}`}>
            {selfTier.tier} ({selfElo} ELO)
          </span>
          <span className="border border-purple-400/60 bg-purple-500/15 px-1.5 py-0 text-[9px] text-purple-300 font-semibold">
            BP: {trainer.battlePoints ?? 0}
          </span>
          <span className="border border-info/50 bg-info/10 px-1.5 py-0 text-[9px] text-info">
            {fmtUi(`🗼 Tower Best: ${trainer.battleTowerBest ?? 0} (Streak: ${trainer.battleTowerStreak ?? 0})`)}
          </span>
          <span className="border border-base-300 px-1.5 py-0 text-[9px] text-base-content/75">
            {fmtUi(`📖 Dex: ${trainer.caughtDexIds.length}/1025`)}
          </span>
        </div>
      </div>

      {/* Career Statistics & MVP Ace Pokemon */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[9px]">
        <div className="md:col-span-2 border border-base-300/80 bg-base-200/30 p-2 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          <div>
            <span className="text-base-content/55">PvE Thắng:</span>{' '}
            <strong className="text-base-content">{stats.totalPveWins ?? trainer.pveWins}</strong>
          </div>
          <div>
            <span className="text-base-content/55">PvP Online:</span>{' '}
            <strong className="text-info">
              {stats.pvpOnlineWins ?? trainer.pvpWins}W/{stats.pvpOnlineLosses ?? trainer.pvpLosses}L
            </strong>
          </div>
          <div>
            <span className="text-base-content/55">Mirror Thắng:</span>{' '}
            <strong className="text-base-content">{stats.totalMirrorWins ?? 0}</strong>
          </div>
          <div>
            <span className="text-base-content/55">Bắt / Shiny:</span>{' '}
            <strong className="text-warning">
              {stats.totalCaught ?? trainer.caughtDexIds.length} / {fmtUi(`★${stats.totalShinyCaught ?? 0}`)}
            </strong>
          </div>
          <div>
            <span className="text-base-content/55">Ấp Trứng:</span>{' '}
            <strong className="text-base-content">{stats.totalEggsHatched ?? 0}</strong>
          </div>
          <div>
            <span className="text-base-content/55">World Raid DMG:</span>{' '}
            <strong className="text-error">{(stats.totalRaidDamage ?? 0).toLocaleString('en-US')}</strong>
          </div>
          {topTypes.length > 0 && (
            <div className="col-span-2 sm:col-span-3 pt-1 border-t border-base-300/60 flex flex-wrap items-center gap-1">
              <span className="text-base-content/55">Sở trường hệ:</span>
              {topTypes.map((t) => (
                <span
                  key={t.type}
                  className="border border-info/50 bg-info/10 px-1 py-0 text-[8px] font-bold text-info uppercase"
                >
                  {t.type} ({t.wins})
                </span>
              ))}
            </div>
          )}
        </div>

        {/* MVP Ace Pokemon Mini Card */}
        <div
          onClick={() => mvpMon && onInspectPokemon?.(mvpMon.dexId)}
          className={`border border-warning/50 bg-warning/5 p-2 flex items-center gap-2 ${
            mvpMon && onInspectPokemon ? 'cursor-pointer hover:bg-warning/10' : ''
          }`}
          title="MVP Ace Pokémon — Chiến hữu lập công nhiều nhất"
        >
          {mvpMon ? (
            <>
              <PokemonAsciiAvatar
                dexId={mvpMon.dexId}
                name={mvpMon.name}
                isShiny={mvpMon.isShiny}
                ascii={getFallbackAsciiPortrait(mvpMon.dexId, mvpMon.name)}
                preClassName="shrink-0 text-[6px] leading-[1.0] text-warning/80 overflow-hidden max-h-14"
              />
              <div className="min-w-0">
                <div className="text-[8px] uppercase font-bold text-warning">{fmtUi('★ MVP Ace Partner')}</div>
                <div className="font-semibold text-[10px] truncate">
                  {mvpMon.nickname
                    ? `${mvpMon.nickname} (${formatPokemonName(mvpMon.name)})`
                    : formatPokemonName(mvpMon.name)}
                </div>
                <div className="text-[9px] text-base-content/65">
                  {fmtUi(`Lv.${mvpMon.level} · ${mvpWins} trận thắng`)}
                </div>
              </div>
            </>
          ) : (
            <div className="text-base-content/50">// Chưa có dữ liệu MVP Partner</div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 text-[9px]">
        <span className="text-base-content/60 mr-1">World Badges:</span>
        {WORLD_BOSSES.map((b, bIdx) => {
          const earned = defeatedBossSet.has(b.zoneId);
          return (
            <span
              key={b.zoneId}
              title={`World ${bIdx + 1}: ${b.bossName} (${b.zoneName}) — Cap Lv.${b.unlocksCap}`}
              className={`border px-1.5 py-0.5 ${
                earned
                  ? 'border-warning/70 bg-warning/15 text-warning font-semibold'
                  : 'border-base-300 bg-base-200/40 text-base-content/45'
              }`}
            >
              {fmtUi(`${earned ? '🏅' : '○'} W${bIdx + 1}: ${b.bossName.split(' ')[0]}`)}
            </span>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-1 text-[9px]">
        <span className="text-base-content/60 mr-1">Achievements:</span>
        {achievements.map((ach) => (
          <span
            key={ach.id}
            title={`${ach.detail} (${ach.progress})`}
            className={`border px-1.5 py-0.5 ${
              ach.unlocked
                ? 'border-success/70 bg-success/15 text-success font-semibold'
                : 'border-base-300 bg-base-200/40 text-base-content/50'
            }`}
          >
            {fmtUi(`${ach.unlocked ? '✓' : '·'} ${ach.title} (${ach.progress})`)}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * @brief Modal viewer presenting a fetched `PokemonPublicProfile` of another trainer from leaderboards or PvP lobby.
 * @param props Loaded profile data (or null), loading/error state, and close callback.
 * @return Overlay modal JSX element or null.
 */
export function PokemonPublicProfileModal({
  profile,
  loading,
  error,
  onClose,
}: {
  profile: PokemonPublicProfile | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
}) {
  const fmtUi = useStealthFormatter();
  if (!loading && !profile && !error) return null;

  const tier = getPvpRankTier(profile?.pvpElo ?? 1000);
  const topTypes = Object.entries(profile?.careerStats?.winsByType ?? {})
    .filter(([, n]) => typeof n === 'number' && n > 0)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
    .slice(0, 3);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl border border-info/70 bg-base-100 p-3 space-y-2.5 font-mono text-[11px] shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-base-300 pb-1.5">
          <span className="font-bold text-info">
            {fmtUi(`🪪 Hồ Sơ Huấn Luyện Viên ${profile ? `— ${profile.displayName} (@${profile.username})` : ''}`)}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="border border-base-300 px-2 py-0.5 text-[10px] hover:border-error"
          >
            Đóng [x]
          </button>
        </div>

        {loading && <div className="p-4 text-center text-base-content/65">// Đang tải hồ sơ công khai...</div>}
        {!loading && error && <div className="p-3 border border-error/60 bg-error/10 text-error">{error}</div>}

        {!loading && profile && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-[10px]">
              <span className={`border px-1.5 py-0.5 font-bold ${tier.badgeClass}`}>
                {tier.tier} ({profile.pvpElo} ELO)
              </span>
              <span className="border border-base-300 px-1.5 py-0.5">
                PvP: {profile.pvpWins}W / {profile.pvpLosses}L
              </span>
              <span className="border border-purple-400/50 bg-purple-500/10 px-1.5 py-0.5 text-purple-300">
                {fmtUi(`🗼 Tower Best: F#${profile.battleTowerBest}`)}
              </span>
              <span className="border border-base-300 px-1.5 py-0.5">
                {fmtUi(`📖 Pokédex: ${profile.caughtDexCount}/1025`)}
              </span>
              <span className="border border-base-300 px-1.5 py-0.5">
                {fmtUi(`🏅 World Badges: ${profile.defeatedBossZones.length}/${WORLD_BOSSES.length}`)}
              </span>
            </div>

            <div className="border border-base-300 bg-base-200/30 p-2 grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px]">
              <div>
                PvE Wins: <strong>{profile.careerStats.totalPveWins ?? profile.pveWins}</strong>
              </div>
              <div>
                Mirror Wins: <strong>{profile.careerStats.totalMirrorWins ?? 0}</strong>
              </div>
              <div>
                Raid DMG:{' '}
                <strong className="text-error">
                  {(profile.careerStats.totalRaidDamage ?? 0).toLocaleString('en-US')}
                </strong>
              </div>
              <div>
                Eggs Hatched: <strong>{profile.careerStats.totalEggsHatched ?? 0}</strong>
              </div>
              <div>
                Shiny Caught: <strong className="text-warning">{fmtUi(`★ ${profile.careerStats.totalShinyCaught ?? 0}`)}</strong>
              </div>
              <div>
                Sở trường:{' '}
                <strong>{topTypes.length > 0 ? topTypes.map(([t]) => t.toUpperCase()).join(', ') : '—'}</strong>
              </div>
            </div>

            {profile.mvpPokemon && (
              <div className="border border-warning/60 bg-warning/10 px-2.5 py-1.5 flex items-center justify-between text-[10px]">
                <span>
                  {fmtUi('★ MVP Ace:')}{' '}
                  <strong>
                    {formatDexId(profile.mvpPokemon.dexId)}{' '}
                    {profile.mvpPokemon.nickname
                      ? `${profile.mvpPokemon.nickname} (${formatPokemonName(profile.mvpPokemon.name)})`
                      : formatPokemonName(profile.mvpPokemon.name)}
                  </strong>{' '}
                  Lv.{profile.mvpPokemon.level}
                </span>
                <span className="text-warning font-semibold">{profile.mvpPokemon.wins} trận thắng</span>
              </div>
            )}

            <div className="space-y-1">
              <div className="text-[10px] font-semibold text-base-content/75">
                Đội hình trưng bày ({profile.partyPreview.length}/6):
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {profile.partyPreview.map((mon) => (
                  <div key={mon.uid} className="border border-base-300 bg-base-200/25 p-1.5 text-[9px]">
                    <div className="font-semibold truncate">
                      {mon.isShiny ? fmtUi('★ ') : ''}
                      {mon.nickname
                        ? `${mon.nickname} (${formatPokemonName(mon.name)})`
                        : formatPokemonName(mon.name)}
                    </div>
                    <div className="text-base-content/65">
                      Lv.{mon.level} [{mon.types.join('/')}]
                      {mon.teraType ? fmtUi(` · 💎${mon.teraType.toUpperCase()}`) : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
