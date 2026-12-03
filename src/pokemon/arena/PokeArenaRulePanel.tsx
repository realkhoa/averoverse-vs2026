/**
 * @file src/pokemon/arena/PokeArenaRulePanel.tsx
 * @brief Interactive Fairness Ruleset configurator for PokeArena (Tier parity, Draft order, Clauses, Handicap).
 */

import type {
  PokeArenaDraftMode,
  PokeArenaFirstPickPolicy,
  PokeArenaRuleConfig,
  PokeArenaSameTierFilter,
  PokeArenaTier,
  PokeArenaTierRuleMode,
} from '../../../shared/pokeArenaTypes';
import { ALL_POKEMON_TYPES } from '../pokedexData';
import { POKEARENA_REGULATIONS } from '../pokeArenaRegulations';
import {
  computeEffectiveLevelForSeat,
  DEFAULT_POKEARENA_RULES,
  POKEARENA_TIER_ORDER,
  POKEARENA_TIERS,
  sanitizeRuleConfig,
  TIER_SLOT_PRESETS,
} from '../pokeArenaTiers';
import { UiDivider } from '../../components/StealthPrimitives';

export interface PokeArenaRulePanelProps {
  /** Active fairness ruleset. */
  readonly rules: PokeArenaRuleConfig;
  /** Whether controls can be edited by the current viewer. */
  readonly editable: boolean;
  /** Callback invoked when rules change. */
  readonly onChange: (next: PokeArenaRuleConfig) => void;
}

const SAME_TIER_OPTIONS: ReadonlyArray<{ value: PokeArenaSameTierFilter; label: string }> = [
  { value: 'UBER', label: 'UBER (Legend / BST >= 600)' },
  { value: 'OU', label: 'OU (BST 520-599)' },
  { value: 'UU', label: 'UU (BST 450-519)' },
  { value: 'NU', label: 'NU (BST < 450 Evolved)' },
  { value: 'LC', label: 'LC (Little Cup Stage 1)' },
  { value: 'STANDARD', label: 'STANDARD (Cấm Legend/Mythical)' },
];

/**
 * @brief Renders symmetric & asymmetric fairness configuration controls for PokeArena rooms and Solo/Local battles.
 * @param props Current rules, edit lock flag, and update callback.
 * @return PokeArenaRulePanel JSX element.
 */
export function PokeArenaRulePanel({ rules, editable, onChange }: PokeArenaRulePanelProps) {
  const update = (patch: Partial<PokeArenaRuleConfig>) => {
    onChange(sanitizeRuleConfig({ ...rules, ...patch }));
  };

  const applyQuickTemplate = (presetKey: string) => {
    if (presetKey === 'reg_md_official') {
      onChange(
        sanitizeRuleConfig({
          ...DEFAULT_POKEARENA_RULES,
          regulation: 'reg_m_d',
          tierMode: 'free_open',
          draftMode: 'blind_preset',
        }),
      );
    } else if (presetKey === 'reg_md_snake') {
      onChange(
        sanitizeRuleConfig({
          ...DEFAULT_POKEARENA_RULES,
          regulation: 'reg_m_d',
          tierMode: 'free_open',
          draftMode: 'snake_draft',
          firstPickPolicy: 'coin_flip',
          bansPerSide: 2,
          allowMirrorPicks: false,
        }),
      );
    } else if (presetKey === 'ou_blind') {
      onChange(
        sanitizeRuleConfig({
          ...DEFAULT_POKEARENA_RULES,
          regulation: 'custom',
          tierMode: 'same_tier',
          sameTier: 'OU',
          draftMode: 'blind_preset',
          allowTera: true,
        }),
      );
    } else if (presetKey === 'snake_ou') {
      onChange(
        sanitizeRuleConfig({
          ...DEFAULT_POKEARENA_RULES,
          regulation: 'custom',
          tierMode: 'same_tier',
          sameTier: 'OU',
          draftMode: 'snake_draft',
          firstPickPolicy: 'coin_flip',
          bansPerSide: 2,
          allowMirrorPicks: false,
          allowTera: true,
        }),
      );
    } else if (presetKey === 'slot_parity') {
      onChange(
        sanitizeRuleConfig({
          ...DEFAULT_POKEARENA_RULES,
          regulation: 'custom',
          tierMode: 'slot_parity',
          tierSlots: { UBER: 1, OU: 2, UU: 2, NU: 1, LC: 0 },
          draftMode: 'snake_draft',
          bansPerSide: 1,
          allowTera: true,
        }),
      );
    } else if (presetKey === 'bst_budget') {
      onChange(
        sanitizeRuleConfig({
          ...DEFAULT_POKEARENA_RULES,
          regulation: 'custom',
          tierMode: 'bst_budget',
          bstBudget: 3000,
          draftMode: 'blind_preset',
          allowTera: true,
        }),
      );
    } else if (presetKey === 'shared_pool') {
      onChange(
        sanitizeRuleConfig({
          ...DEFAULT_POKEARENA_RULES,
          regulation: 'custom',
          tierMode: 'slot_parity',
          tierSlots: { UBER: 1, OU: 2, UU: 2, NU: 1, LC: 0 },
          draftMode: 'shared_random_pool',
          sharedPoolSize: 20,
          bansPerSide: 1,
          allowMirrorPicks: false,
          allowTera: true,
        }),
      );
    } else if (presetKey === 'asym_handicap') {
      onChange(
        sanitizeRuleConfig({
          ...DEFAULT_POKEARENA_RULES,
          regulation: 'custom',
          tierMode: 'asymmetric_tier',
          seat1Tier: 'UBER',
          seat2Tier: 'UU',
          autoLevelHandicap: true,
          draftMode: 'blind_preset',
          allowTera: true,
        }),
      );
    }
  };

  const isRegMd = rules.regulation === 'reg_m_d';
  const regSpec = POKEARENA_REGULATIONS[rules.regulation];
  const slotSum = POKEARENA_TIER_ORDER.reduce((s, t) => s + rules.tierSlots[t], 0);
  const lv1 = computeEffectiveLevelForSeat(rules, 1);
  const lv2 = computeEffectiveLevelForSeat(rules, 2);

  return (
    <div className="rounded-sm border border-base-300 bg-base-200/35 p-3 space-y-2.5 text-xs">
      {/* Official Regulation Switch & Status Banner */}
      <div className="rounded-sm border border-primary/35 bg-base-100 p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`badge badge-xs font-bold ${isRegMd ? 'badge-primary' : 'badge-warning'}`}>
              {regSpec.shortLabel.toUpperCase()}
            </span>
            <span className="font-bold text-[11px] truncate">{regSpec.name}</span>
            {regSpec.sourceUrl && (
              <a
                href={regSpec.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="link link-info text-[10px]"
              >
                [Nguồn chính thức]
              </a>
            )}
          </div>
          <div className="text-[10px] opacity-80 leading-snug">{regSpec.summary}</div>
        </div>

        <div className="join shrink-0">
          <button
            type="button"
            disabled={!editable}
            onClick={() =>
              onChange(
                sanitizeRuleConfig({
                  ...rules,
                  regulation: 'reg_m_d',
                  tierMode: 'free_open',
                  turnTimerSec: POKEARENA_REGULATIONS.reg_m_d.timers.turnTimeSec,
                  previewTimerSec: POKEARENA_REGULATIONS.reg_m_d.timers.previewTimeSec,
                  playerTimerSec: POKEARENA_REGULATIONS.reg_m_d.timers.playerTimeSec,
                  totalTimerSec: POKEARENA_REGULATIONS.reg_m_d.timers.totalTimeSec,
                  itemClause: true,
                  allowMega: true,
                  allowTera: false,
                }),
              )
            }
            className={`btn btn-xs join-item h-6 min-h-0 px-2 text-[10px] ${
              isRegMd ? 'btn-primary' : 'btn-ghost border border-base-300'
            }`}
          >
            Reg Set M-D
          </button>
          <button
            type="button"
            disabled={!editable}
            onClick={() =>
              onChange(
                sanitizeRuleConfig({
                  ...rules,
                  regulation: 'custom',
                  turnTimerSec: 30,
                  previewTimerSec: 0,
                  playerTimerSec: 0,
                  totalTimerSec: 0,
                  allowTera: true,
                  sleepClause: true,
                }),
              )
            }
            className={`btn btn-xs join-item h-6 min-h-0 px-2 text-[10px] ${
              !isRegMd ? 'btn-warning' : 'btn-ghost border border-base-300'
            }`}
          >
            Custom (1,025 Dex)
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-primary">FAIRNESS RULESET &amp; DRAFT OPTIONS</span>
        <div className="flex flex-wrap gap-1">
          {[
            { k: 'reg_md_official', label: 'Reg M-D Official' },
            { k: 'reg_md_snake', label: 'Reg M-D Snake Draft' },
            { k: 'ou_blind', label: 'OU 6v6 Blind' },
            { k: 'snake_ou', label: 'Snake Draft (1-2-2)' },
            { k: 'slot_parity', label: 'Khác Tier (Đối xứng)' },
            { k: 'bst_budget', label: 'BST Budget 3000' },
            { k: 'shared_pool', label: 'Shared Random Pool' },
            { k: 'asym_handicap', label: 'Khác Tier + Bù Level' },
          ].map((tpl) => (
            <button
              key={tpl.k}
              type="button"
              disabled={!editable}
              onClick={() => applyQuickTemplate(tpl.k)}
              className="btn btn-xs btn-outline h-5 min-h-0 px-2 text-[10px]"
            >
              {tpl.label}
            </button>
          ))}
        </div>
      </div>

      <UiDivider />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Column 1: Tier Matching Rules */}
        <div className="space-y-1.5 rounded-sm border border-base-300 bg-base-100 p-2">
          <div className="font-bold text-[11px] text-info">1. HẠNG TIER (CÙNG / KHÁC TIER)</div>
          <label className="block space-y-0.5">
            <span className="text-[10px] opacity-75">Cơ chế cân bằng Tier</span>
            <select
              disabled={!editable}
              value={rules.tierMode}
              onChange={(e) => update({ tierMode: e.target.value as PokeArenaTierRuleMode })}
              className="select select-xs w-full h-7 min-h-0 rounded-sm border-base-300 text-[11px]"
            >
              <option value="same_tier">Cùng Tier (2 bên cùng 1 hạng)</option>
              <option value="slot_parity">Khác Tier - Đối xứng Slot (Parity)</option>
              <option value="bst_budget">Khác Tier - Ngân sách BST (Budget)</option>
              <option value="asymmetric_tier">Khác Tier 2 Bên + Bù Cấp Độ</option>
              <option value="free_open">Tự Do Hoàn Toàn (No Tier Cap)</option>
            </select>
          </label>

          {rules.tierMode === 'same_tier' && (
            <label className="block space-y-0.5">
              <span className="text-[10px] opacity-75">Chọn hạng bắt buộc cho cả 2 bên</span>
              <select
                disabled={!editable}
                value={rules.sameTier}
                onChange={(e) => update({ sameTier: e.target.value as PokeArenaSameTierFilter })}
                className="select select-xs w-full h-7 min-h-0 rounded-sm border-base-300 text-[11px]"
              >
                {SAME_TIER_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {rules.tierMode === 'slot_parity' && (
            <div className="space-y-1">
              <select
                disabled={!editable}
                value=""
                onChange={(e) => {
                  const found = TIER_SLOT_PRESETS.find((p) => p.id === e.target.value);
                  if (found) update({ teamSize: found.teamSize, tierSlots: { ...found.slots } });
                }}
                className="select select-xs w-full h-6 min-h-0 rounded-sm border-base-300 text-[10px]"
              >
                <option value="">-- Chọn mẫu chia Slot nhanh --</option>
                {TIER_SLOT_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-5 gap-1 text-center">
                {POKEARENA_TIER_ORDER.map((t: PokeArenaTier) => (
                  <label key={t} className="space-y-0.5">
                    <span className="block text-[9px] font-bold">{t}</span>
                    <input
                      type="number"
                      min={0}
                      max={rules.teamSize}
                      disabled={!editable}
                      value={rules.tierSlots[t]}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(rules.teamSize, Number(e.target.value) || 0));
                        onChange({
                          ...rules,
                          tierSlots: { ...rules.tierSlots, [t]: val },
                        });
                      }}
                      className="input input-xs w-full h-6 px-1 text-center border-base-300 font-mono text-[11px]"
                    />
                  </label>
                ))}
              </div>
              <div className={`text-[10px] ${slotSum === rules.teamSize ? 'text-success' : 'text-error font-bold'}`}>
                Tổng Quota: {slotSum} / {rules.teamSize} slot
              </div>
            </div>
          )}

          {rules.tierMode === 'bst_budget' && (
            <div className="space-y-1">
              <div className="flex justify-between text-[10px]">
                <span>Ngân sách tổng BST ({rules.teamSize} con):</span>
                <span className="font-bold text-warning">{rules.bstBudget} BST</span>
              </div>
              <input
                type="range"
                min={rules.teamSize === 3 ? 1200 : 2200}
                max={rules.teamSize === 3 ? 2200 : 4200}
                step={50}
                disabled={!editable}
                value={rules.bstBudget}
                onChange={(e) => update({ bstBudget: Number(e.target.value) })}
                className="range range-xs range-warning"
              />
            </div>
          )}

          {rules.tierMode === 'asymmetric_tier' && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5">
                  <span className="text-[9px] font-bold">Seat 1 Tier (Lv.{lv1})</span>
                  <select
                    disabled={!editable}
                    value={rules.seat1Tier}
                    onChange={(e) => update({ seat1Tier: e.target.value as PokeArenaSameTierFilter })}
                    className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
                  >
                    {SAME_TIER_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.value}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9px] font-bold">Seat 2 Tier (Lv.{lv2})</span>
                  <select
                    disabled={!editable}
                    value={rules.seat2Tier}
                    onChange={(e) => update({ seat2Tier: e.target.value as PokeArenaSameTierFilter })}
                    className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
                  >
                    {SAME_TIER_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.value}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="flex items-center gap-1.5 cursor-pointer text-[10px]">
                <input
                  type="checkbox"
                  className="checkbox checkbox-xs checkbox-info"
                  disabled={!editable}
                  checked={rules.autoLevelHandicap}
                  onChange={(e) => update({ autoLevelHandicap: e.target.checked })}
                />
                <span>Tự động bù Level (+8 Lv mỗi bậc chênh Tier)</span>
              </label>
            </div>
          )}

          <label className="block space-y-0.5">
            <span className="text-[10px] opacity-75">Mono-Type Challenge</span>
            <select
              disabled={!editable}
              value={rules.monoType}
              onChange={(e) => update({ monoType: e.target.value })}
              className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
            >
              <option value="none">Tự do nhiều hệ</option>
              <option value="any_single">Mỗi bên tự chọn 1 hệ Mono riêng</option>
              {ALL_POKEMON_TYPES.map((t) => (
                <option key={t} value={t}>
                  Cả 2 bắt buộc Mono-{t.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Column 2: Pick Order (First / Second) & Ban-Pick Draft */}
        <div className="space-y-1.5 rounded-sm border border-base-300 bg-base-100 p-2">
          <div className="font-bold text-[11px] text-warning">2. CHỌN TRƯỚC / CHỌN SAU &amp; DRAFT</div>
          <label className="block space-y-0.5">
            <span className="text-[10px] opacity-75">Hình thức lập đội thi đấu</span>
            <select
              disabled={!editable}
              value={rules.draftMode}
              onChange={(e) => update({ draftMode: e.target.value as PokeArenaDraftMode })}
              className="select select-xs w-full h-7 min-h-0 rounded-sm border-base-300 text-[11px]"
            >
              <option value="blind_preset">Blind Preset (Cùng dùng Preset, mở cùng lúc)</option>
              <option value="snake_draft">Snake Draft (1-2-2-2-2-2-1 Bù lượt công bằng)</option>
              <option value="alternating_draft">Chọn Xen Kẽ (A - B - A - B)</option>
              <option value="shared_random_pool">Shared Random Pool (Chung 1 bể ngẫu nhiên)</option>
            </select>
          </label>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5">
              <span className="text-[10px] opacity-75">Quyền Chọn Trước</span>
              <select
                disabled={!editable}
                value={rules.firstPickPolicy}
                onChange={(e) => update({ firstPickPolicy: e.target.value as PokeArenaFirstPickPolicy })}
                className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
              >
                <option value="coin_flip">Coin Flip 50/50</option>
                <option value="seat1_first">Seat 1 trước</option>
                <option value="seat2_first">Seat 2 trước</option>
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] opacity-75">Số lượt Ban/bên</span>
              <select
                disabled={!editable || rules.draftMode === 'blind_preset'}
                value={rules.bansPerSide}
                onChange={(e) => update({ bansPerSide: Number(e.target.value) as 0 | 1 | 2 | 3 })}
                className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
              >
                <option value={0}>0 Ban</option>
                <option value={1}>1 Ban</option>
                <option value={2}>2 Ban</option>
                <option value={3}>3 Ban</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5">
              <span className="text-[10px] opacity-75">Timer mỗi lượt</span>
              <select
                disabled={!editable}
                value={rules.turnTimerSec}
                onChange={(e) => update({ turnTimerSec: Number(e.target.value) as 0 | 30 | 45 | 60 })}
                className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
              >
                <option value={30}>30 giây</option>
                <option value={45}>45 giây</option>
                <option value={60}>60 giây</option>
                <option value={0}>Không giới hạn</option>
              </select>
            </label>
            {rules.draftMode === 'shared_random_pool' && (
              <label className="space-y-0.5">
                <span className="text-[10px] opacity-75">Cỡ Pool chung</span>
                <input
                  type="number"
                  min={12}
                  max={36}
                  disabled={!editable}
                  value={rules.sharedPoolSize}
                  onChange={(e) => update({ sharedPoolSize: Number(e.target.value) || 18 })}
                  className="input input-xs w-full h-6 border-base-300 text-[10px]"
                />
              </label>
            )}
          </div>

          <label className="flex items-center gap-1.5 cursor-pointer text-[10px] pt-0.5">
            <input
              type="checkbox"
              className="checkbox checkbox-xs checkbox-warning"
              disabled={!editable || rules.draftMode === 'blind_preset'}
              checked={rules.allowMirrorPicks}
              onChange={(e) => update({ allowMirrorPicks: e.target.checked })}
            />
            <span>Cho phép chọn trùng con đối thủ (Mirror Pick)</span>
          </label>
        </div>

        {/* Column 3: Format & Competitive Clauses */}
        <div className="space-y-1.5 rounded-sm border border-base-300 bg-base-100 p-2">
          <div className="font-bold text-[11px] text-success">3. THỂ THỨC &amp; LUẬT THI ĐẤU</div>
          <div className="grid grid-cols-3 gap-1.5">
            <label className="space-y-0.5">
              <span className="text-[9px] opacity-75">Đội hình</span>
              <select
                disabled={!editable}
                value={rules.teamSize}
                onChange={(e) => update({ teamSize: Number(e.target.value) === 3 ? 3 : 6 })}
                className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
              >
                <option value={6}>6v6 Full</option>
                <option value={3}>3v3 Nhanh</option>
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-[9px] opacity-75">Series</span>
              <select
                disabled={!editable}
                value={rules.bestOf}
                onChange={(e) => update({ bestOf: Number(e.target.value) === 3 ? 3 : 1 })}
                className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
              >
                <option value={1}>Bo1</option>
                <option value={3}>Bo3 (Đảo Pick)</option>
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-[9px] opacity-75">Level chuẩn</span>
              <select
                disabled={!editable}
                value={rules.levelCap}
                onChange={(e) => update({ levelCap: Number(e.target.value) === 100 ? 100 : 50 })}
                className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
              >
                <option value={50}>Flat Lv.50</option>
                <option value={100}>Flat Lv.100</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-1">
            <label className="space-y-0.5">
              <span className="text-[9px] opacity-75">Preview</span>
              <select
                disabled={!editable}
                value={rules.previewTimerSec}
                onChange={(e) =>
                  update({ previewTimerSec: Number(e.target.value) as 0 | 45 | 60 | 90 })
                }
                className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
              >
                <option value={90}>90s (M-D)</option>
                <option value={60}>60s</option>
                <option value={45}>45s</option>
                <option value={0}>Theo Turn</option>
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-[9px] opacity-75">Player Clock</span>
              <select
                disabled={!editable}
                value={rules.playerTimerSec}
                onChange={(e) =>
                  update({ playerTimerSec: Number(e.target.value) as 0 | 300 | 420 | 600 })
                }
                className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
              >
                <option value={420}>7m (M-D)</option>
                <option value={300}>5m</option>
                <option value={600}>10m</option>
                <option value={0}>Tắt</option>
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-[9px] opacity-75">Total Match</span>
              <select
                disabled={!editable}
                value={rules.totalTimerSec}
                onChange={(e) =>
                  update({ totalTimerSec: Number(e.target.value) as 0 | 900 | 1200 | 1800 })
                }
                className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
              >
                <option value={1200}>20m (M-D)</option>
                <option value={900}>15m</option>
                <option value={1800}>30m</option>
                <option value={0}>Tắt</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-x-2 gap-y-1 pt-0.5 text-[10px]">
            {(
              [
                ['speciesClause', 'Species Clause (Khác loài)', false],
                ['itemClause', 'Item Clause (Khác đồ)', isRegMd],
                ['sleepClause', 'Sleep Clause (Max 1 ngủ)', false],
                ['openTeamSheet', 'Open Team Sheet', false],
                ['allowMega', 'Mega Evolve (1x/trận)', isRegMd],
                ['allowTera', 'Terastallize', isRegMd],
              ] as const
            ).map(([key, label, lockedInRegMd]) => (
              <label key={key} className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  className="checkbox checkbox-xs checkbox-success"
                  disabled={!editable || lockedInRegMd}
                  checked={rules[key]}
                  onChange={(e) => update({ [key]: e.target.checked })}
                />
                <span className={`truncate ${lockedInRegMd ? 'opacity-80' : ''}`}>
                  {label}
                </span>
              </label>
            ))}
          </div>

          <div className="text-[9px] opacity-65 pt-0.5">
            {POKEARENA_TIERS.UBER.shortLabel}: Legend/BST&gt;=600 · {POKEARENA_TIERS.OU.shortLabel}: 520-599 · {POKEARENA_TIERS.UU.shortLabel}: 450-519 · {POKEARENA_TIERS.NU.shortLabel}: &lt;450 · {POKEARENA_TIERS.LC.shortLabel}: Stage1
          </div>
        </div>
      </div>
    </div>
  );
}
