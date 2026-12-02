/**
 * @file src/pokemon/PokemonRaidPanel.tsx
 * @brief Shared Cooperative World Raid Boss UI panel displaying boss HP bar, ticket status, strike squad selection, and server damage rankings.
 */

import { useState } from 'react';
import type { PokemonTrainerState, PokemonWorldRaidOverview } from '../../shared/types';
import { getDispatchedUidSet } from './pokemonEngine';
import { formatPokemonName, getFallbackAsciiPortrait } from './pokedexData';
import { PokemonAsciiAvatar } from './PokemonAsciiAvatar';
import { useStealthFormatter } from '../utils/stealthText';

/**
 * @brief Renders an ASCII HP progress bar scaled cleanly for multi-million Raid Boss HP pools.
 * @param current Remaining HP.
 * @param max Maximum HP.
 * @param width Character bar width.
 * @return ASCII block bar string.
 */
function buildRaidHpBar(current: number, max: number, width = 26): string {
  const ratio = Math.max(0, Math.min(1, current / Math.max(1, max)));
  const filled = Math.round(ratio * width);
  return `|${'█'.repeat(filled)}${'░'.repeat(width - filled)}|`;
}

/**
 * @brief Formats remaining Raid timer milliseconds into `XXh YYm`.
 * @param remainingMs Remaining milliseconds until Raid expiry.
 * @return Human-readable timer string.
 */
function formatRaidRemaining(remainingMs: number): string {
  const totalMin = Math.max(0, Math.floor(remainingMs / 60_000));
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return `${hours}h ${mins}m`;
}

/**
 * @brief Renders the Cooperative World Raid Boss arena, strike controls, claimable drops, and damage rankings.
 * @param props Trainer state, Raid overview snapshot, loading/busy states, last combat logs, and action callbacks.
 * @return World Raid UI panel.
 */
export function PokemonRaidPanel({
  trainer,
  overview,
  loading,
  busy,
  lastTurnLogs,
  onRefresh,
  onAttack,
  onClaimReward,
  onOpenProfile,
}: {
  trainer: PokemonTrainerState;
  overview: PokemonWorldRaidOverview | null;
  loading: boolean;
  busy: boolean;
  lastTurnLogs: string[];
  onRefresh: () => void;
  onAttack: (partyIndices: number[]) => void;
  onClaimReward: (raidId: string) => void;
  onOpenProfile: (identifier: string) => void;
}) {
  const fmtUi = useStealthFormatter();
  const [selectedPartyIndices, setSelectedPartyIndices] = useState<number[]>([]);
  const dispatched = getDispatchedUidSet(trainer);

  const toggleIndex = (idx: number) => {
    setSelectedPartyIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].slice(0, 6),
    );
  };

  const boss = overview?.activeRaid;
  const ticketsUsed = overview?.dailyTicketsUsed ?? 0;
  const ticketsMax = overview?.dailyTicketsMax ?? 5;
  const ticketsLeft = Math.max(0, ticketsMax - ticketsUsed);
  const remainingMs = boss ? Math.max(0, boss.endsAtMs - Date.now()) : 0;

  return (
    <div className="space-y-3 max-w-4xl">
      {/* Active World Boss Banner */}
      <div className="border border-error/60 bg-base-200/30 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-error">{fmtUi('// 🐉 World Co-op Raid Boss (Server-Wide)')}</span>
            <span className="border border-warning/70 bg-warning/15 px-1.5 py-0 text-[9px] font-bold text-warning">
              Vé Raid hôm nay: {ticketsLeft}/{ticketsMax}
            </span>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="border border-base-300 bg-base-100 px-2 py-0.5 text-[10px] hover:bg-base-200 disabled:opacity-40"
          >
            {loading ? 'Đang tải...' : fmtUi('[↻ Làm mới Raid]')}
          </button>
        </div>

        {!boss ? (
          <div className="p-4 text-center text-[10px] text-base-content/60">
            // Đang đồng bộ dữ liệu World Raid Boss từ D1...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="border border-base-300 bg-base-100 p-2.5 flex flex-col items-center justify-center space-y-1">
              <PokemonAsciiAvatar
                dexId={boss.bossDexId}
                name={boss.bossName}
                isShiny={false}
                ascii={getFallbackAsciiPortrait(boss.bossDexId, boss.bossName)}
                preClassName="overflow-x-auto text-[7px] leading-[1.0] text-error/85"
              />
              <div className="text-[10px] font-bold text-error text-center">{boss.bossTitle}</div>
              <div className="flex flex-wrap items-center justify-center gap-1 text-[9px]">
                <span className="border border-base-300 px-1 py-0">Lv.{boss.bossLevel}</span>
                <span className="border border-base-300 px-1 py-0 uppercase">
                  [{boss.types.join('/')}]
                </span>
                <span className="border border-cyan-400/70 bg-cyan-500/15 px-1 py-0 font-bold text-cyan-300 uppercase">
                  {fmtUi(`💎 TERA ${boss.teraType}`)}
                </span>
              </div>
            </div>

            <div className="md:col-span-2 border border-base-300 bg-base-100 p-2.5 space-y-2 text-[10px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-warning">
                  HP Tổng Server: {boss.currentHp.toLocaleString('en-US')} / {boss.maxHp.toLocaleString('en-US')} (
                  {Math.ceil((boss.currentHp / Math.max(1, boss.maxHp)) * 100)}%)
                </span>
                <span className="text-base-content/65">{fmtUi(`⏱ Còn lại: ${formatRaidRemaining(remainingMs)}`)}</span>
              </div>

              <div className="text-[11px] font-mono text-error">
                {fmtUi(buildRaidHpBar(boss.currentHp, boss.maxHp))}
              </div>

              {overview.yourContribution ? (
                <div className="border border-info/50 bg-info/10 px-2 py-1 text-info text-[10px]">
                  Thành tích của bạn: Hạng <strong>#{overview.yourContribution.rank}</strong> · Tổng sát thương:{' '}
                  <strong>{overview.yourContribution.totalDamage.toLocaleString('en-US')} DMG</strong> (
                  {overview.yourContribution.hitsCount} lượt)
                </div>
              ) : (
                <div className="text-[9px] text-base-content/60">
                  Bạn chưa gây sát thương lên {boss.bossTitle}. Đánh ít nhất 1 lượt để đủ điều kiện nhận rương thưởng Boss!
                </div>
              )}

              <div className="space-y-1 pt-1 border-t border-base-300/60">
                <div className="text-[9px] text-base-content/70">
                  Chọn đội hình xuất kích (bỏ trống = mang toàn bộ đội rảnh tối đa 6 Pokémon):
                </div>
                <div className="flex flex-wrap gap-1">
                  {trainer.party.map((mon, idx) => {
                    const isBusy = dispatched.has(mon.uid);
                    const checked = selectedPartyIndices.includes(idx);
                    return (
                      <button
                        key={mon.uid}
                        type="button"
                        disabled={isBusy}
                        onClick={() => toggleIndex(idx)}
                        className={`border px-1.5 py-0.5 text-[9px] ${
                          isBusy
                            ? 'border-base-300 opacity-40'
                            : checked
                              ? 'border-error bg-error/20 text-error font-semibold'
                              : 'border-base-300 bg-base-200/40 hover:border-error/60'
                        }`}
                      >
                        {checked ? fmtUi('✓ ') : ''}
                        {formatPokemonName(mon.name)} Lv.{mon.level}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[9px] text-base-content/60">
                  Mỗi vé đánh 5 lượt liên tiếp (+2,000 ¥ &amp; EXP · Top 1 rơi Clone Lv.70 + Gold Cap + Master Ball).
                </span>
                <button
                  type="button"
                  disabled={busy || ticketsLeft <= 0}
                  onClick={() => onAttack(selectedPartyIndices)}
                  className="border border-error bg-error/20 px-3 py-1 font-bold text-error hover:bg-error/30 disabled:opacity-40"
                >
                  {fmtUi(`[🐉 Tấn Công 5 Lượt (-1 Vé Raid · Còn ${ticketsLeft})]`)}
                </button>
              </div>
            </div>
          </div>
        )}

        {lastTurnLogs.length > 0 && (
          <div className="border border-base-300 bg-base-100 px-2.5 py-1.5 space-y-0.5 text-[10px]">
            <div className="text-base-content/55">// Diễn biến 5 lượt tấn công vừa rồi:</div>
            {lastTurnLogs.map((line, i) => (
              <div key={i} className="text-warning">
                &gt; {fmtUi(line)}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Claimable Finished Raids */}
      {(overview?.claimableRaids?.length ?? 0) > 0 && (
        <div className="border border-warning bg-warning/10 p-3 space-y-2">
          <div className="font-semibold text-warning text-[11px]">
            {fmtUi(`🎁 Thưởng World Raid đã hoàn tất (${overview!.claimableRaids.length} rương chờ nhận!)`)}
          </div>
          <div className="space-y-1.5">
            {overview!.claimableRaids.map(({ raid, contribution }) => (
              <div
                key={raid.raidId}
                className="border border-warning/60 bg-base-100 p-2 flex flex-wrap items-center justify-between gap-2 text-[10px]"
              >
                <div>
                  <span className="font-semibold text-warning">{raid.bossTitle}</span>{' '}
                  <span className="border border-base-300 px-1 py-0 text-[8px] uppercase">
                    {raid.status === 'defeated' ? 'ĐÃ HẠ GỤC' : 'HẾT GIỜ'}
                  </span>
                  <div className="text-[9px] text-base-content/65">
                    Hạng #{contribution.rank} · Sát thương đóng góp:{' '}
                    <strong>{contribution.totalDamage.toLocaleString('en-US')} DMG</strong>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onClaimReward(raid.raidId)}
                  className="border border-warning bg-warning/20 px-2.5 py-1 font-bold text-warning hover:bg-warning/30 disabled:opacity-40"
                >
                  {fmtUi('[🎁 Nhận Thưởng Raid]')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Server Top Damage Leaderboard */}
      <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
        <div className="border-b border-base-300 pb-1 flex items-center justify-between">
          <span className="font-semibold">// Bảng Sát Thương Co-op Toàn Server (Top 25)</span>
          <span className="text-[9px] text-base-content/60">
            Top 1 nhận 100% Boss Clone Lv.70 + Gold Cap + Master Ball
          </span>
        </div>

        {!overview || overview.leaderboard.length === 0 ? (
          <div className="border border-base-300 bg-base-100 p-3 text-[10px] text-base-content/55">
            // Chưa có ai tấn công Boss Raid hiện tại. Hãy là người đầu tiên khai hỏa!
          </div>
        ) : (
          <div className="divide-y divide-base-300/60 border border-base-300 bg-base-100">
            {overview.leaderboard.map((row) => (
              <div key={row.ownerId} className="px-3 py-1.5 flex items-center justify-between gap-2 text-[10px]">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="font-bold text-warning w-6">#{row.rank}</span>
                  <span className="font-semibold truncate">{row.displayName}</span>
                  <span className="text-base-content/50">@{row.username}</span>
                  <span className="text-[9px] text-base-content/60">({row.hitsCount} lượt)</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-bold text-error">
                    {row.totalDamage.toLocaleString('en-US')} DMG
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenProfile(row.username || row.ownerId)}
                    className="border border-info/50 bg-info/10 px-1.5 py-0 text-[9px] text-info hover:bg-info/20"
                  >
                    {fmtUi('[🪪 Hồ sơ]')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
