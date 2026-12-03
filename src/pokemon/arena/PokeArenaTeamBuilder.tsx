/**
 * @file src/pokemon/arena/PokeArenaTeamBuilder.tsx
 * @brief Interactive 1,025-Pokémon Team-of-6 Builder, Fairness Validator, and Save Preset manager for PokeArena.
 */

import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  RefreshCw,
  Save,
  Search,
  Shuffle,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  PokeArenaRuleConfig,
  PokeArenaSlotConfig,
  PokeArenaTeamPreset,
  PokeArenaTier,
} from '../../../shared/pokeArenaTypes';
import type { PokemonStatSpread } from '../../../shared/types';
import { ALL_POKEMON_TYPES, formatDexId, formatPokemonName, getFallbackAsciiPortrait, type PokemonType } from '../pokedexData';
import {
  isPokemonEligibleInRegulation,
  REG_M_D_NEWLY_ALLOWED_MEGA_DEX_IDS,
} from '../pokeArenaRegulations';
import {
  createDefaultSlotForEntry,
  deleteArenaPreset,
  exportPresetJson,
  findMatchingMegaStoneKey,
  generateFairTeamForRules,
  getArenaHeldItemOptions,
  getArenaMoveDescription,
  getArenaNatureOptions,
  importPresetJson,
  pickBestMovesForEntry,
  resolveArenaMove,
  upsertArenaPreset,
  type PokeArenaCatalogEntry,
} from '../pokeArenaBuilder';
import {
  computeEffectiveLevelForSeat,
  doesSpeciesMatchBracket,
  normalizeArenaSlot,
  POKEARENA_EV_PRESETS,
  POKEARENA_TIER_ORDER,
  sanitizeEvSpread,
  sanitizeIvSpread,
  sumEvs,
  validateArenaTeam,
} from '../pokeArenaTiers';
import { formatAbilityName } from '../pokemonEngine';
import { UiDivider, UiIcon, UiProgressBar } from '../../components/StealthPrimitives';
import { PokemonAsciiAvatar } from '../PokemonAsciiAvatar';

export interface PokeArenaTeamBuilderProps {
  /** Complete 1,025-Pokémon catalog loaded once on client. */
  readonly catalog: readonly PokeArenaCatalogEntry[];
  /** Active room or match fairness ruleset. */
  readonly rules: PokeArenaRuleConfig;
  /** Target seat (`1` or `2`). */
  readonly seat: 1 | 2;
  /** Header title describing which player team is being edited. */
  readonly label: string;
  /** Current slot array for this seat. */
  readonly team: PokeArenaSlotConfig[];
  /** Saved localStorage presets. */
  readonly presets: readonly PokeArenaTeamPreset[];
  /** Callback when the seat's team changes. */
  readonly onTeamChange: (next: PokeArenaSlotConfig[]) => void;
  /** Callback when presets are saved, renamed, imported, or deleted. */
  readonly onPresetsChange: (next: PokeArenaTeamPreset[]) => void;
  /** Whether editing controls are unlocked. */
  readonly editable?: boolean;
}

const CATALOG_PAGE_SIZE = 24;
const EV_KEYS: Array<keyof PokemonStatSpread> = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

/**
 * @brief Renders searchable 1,025-Pokémon picker, per-slot EV/IV/Move/Item/Ability/Tera editor, and Preset CRUD.
 * @param props Catalog, rules, seat, team state, presets, and update callbacks.
 * @return PokeArenaTeamBuilder JSX element.
 */
export function PokeArenaTeamBuilder({
  catalog,
  rules,
  seat,
  label,
  team,
  presets,
  onTeamChange,
  onPresetsChange,
  editable = true,
}: PokeArenaTeamBuilderProps) {
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number>(0);
  const [query, setQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<PokeArenaTier | 'ALL'>('ALL');
  const [typeFilter, setTypeFilter] = useState<PokemonType | 'ALL'>('ALL');
  const [genFilter, setGenFilter] = useState<number | 'ALL'>('ALL');
  const [onlyLegalFilter, setOnlyLegalFilter] = useState<boolean>(true);
  const [sortBy, setSortBy] = useState<'id' | 'bst' | 'atk' | 'spa' | 'spe' | 'hp'>('id');
  const [page, setPage] = useState(0);

  // Preset state
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [presetNameInput, setPresetNameInput] = useState<string>('My Team 6');
  const [jsonBoxOpen, setJsonBoxOpen] = useState<boolean>(false);
  const [jsonText, setJsonText] = useState<string>('');
  const [presetMsg, setPresetMsg] = useState<string | null>(null);

  const catalogById = useMemo(() => new Map(catalog.map((c) => [c.id, c])), [catalog]);
  const heldItemOptions = useMemo(() => getArenaHeldItemOptions(rules), [rules]);
  const natureOptions = useMemo(() => getArenaNatureOptions(), []);
  const effectiveLevel = computeEffectiveLevelForSeat(rules, seat);

  const validation = useMemo(
    () => validateArenaTeam(team, rules, seat),
    [team, rules, seat],
  );

  const safeSlotIdx = Math.max(0, Math.min(Math.max(0, team.length - 1), selectedSlotIdx));
  const activeSlot = team[safeSlotIdx] ?? null;
  const activeEntry = activeSlot ? catalogById.get(activeSlot.dexId) ?? null : null;

  const computedPreview = useMemo(
    () => (activeSlot ? normalizeArenaSlot(activeSlot, effectiveLevel) : null),
    [activeSlot, effectiveLevel],
  );

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, '');
    const list = catalog.filter((entry) => {
      if (tierFilter !== 'ALL' && entry.tier !== tierFilter) return false;
      if (typeFilter !== 'ALL' && !entry.types.includes(typeFilter)) return false;
      if (genFilter !== 'ALL' && entry.gen !== genFilter) return false;
      if (onlyLegalFilter) {
        if (!isPokemonEligibleInRegulation(entry.id, rules.regulation)) {
          return false;
        }
        if (rules.monoType !== 'none' && rules.monoType !== 'any_single' && !entry.types.includes(rules.monoType as PokemonType)) {
          return false;
        }
        if (rules.tierMode === 'same_tier' && !doesSpeciesMatchBracket({ dexId: entry.id, tier: entry.tier }, rules.sameTier)) {
          return false;
        }
        if (rules.tierMode === 'asymmetric_tier') {
          const bracket = seat === 1 ? rules.seat1Tier : rules.seat2Tier;
          if (!doesSpeciesMatchBracket({ dexId: entry.id, tier: entry.tier }, bracket)) return false;
        }
        if (rules.tierMode === 'slot_parity' && rules.tierSlots[entry.tier] <= 0) {
          return false;
        }
      }
      if (!q) return true;
      return entry.name.toLowerCase().includes(q) || String(entry.id) === q || String(entry.id).padStart(4, '0').includes(q);
    });

    return list.sort((a, b) => {
      if (sortBy === 'bst') return b.bst - a.bst;
      if (sortBy === 'atk') return b.baseStats.atk - a.baseStats.atk;
      if (sortBy === 'spa') return b.baseStats.spa - a.baseStats.spa;
      if (sortBy === 'spe') return b.baseStats.spe - a.baseStats.spe;
      if (sortBy === 'hp') return b.baseStats.hp - a.baseStats.hp;
      return a.id - b.id;
    });
  }, [catalog, query, tierFilter, typeFilter, genFilter, onlyLegalFilter, rules, seat, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredCatalog.length / CATALOG_PAGE_SIZE));
  const clampedPage = Math.min(page, totalPages - 1);
  const pageEntries = filteredCatalog.slice(
    clampedPage * CATALOG_PAGE_SIZE,
    (clampedPage + 1) * CATALOG_PAGE_SIZE,
  );

  const handlePickFromCatalog = (entry: PokeArenaCatalogEntry) => {
    if (!editable) return;
    const usedItems = new Set(team.map((t, idx) => (team.length >= rules.teamSize && idx === safeSlotIdx ? '' : t.heldItem)).filter(Boolean));
    const built = createDefaultSlotForEntry(entry, {
      excludedItems: rules.itemClause ? usedItems : undefined,
      allowMegaStone: rules.allowMega,
      regulation: rules.regulation,
    });
    if (team.length < rules.teamSize) {
      const next = [...team, built];
      onTeamChange(next);
      setSelectedSlotIdx(next.length - 1);
    } else {
      const next = team.map((s, idx) => (idx === safeSlotIdx ? built : s));
      onTeamChange(next);
    }
  };

  const updateActiveSlot = (updater: (slot: PokeArenaSlotConfig) => PokeArenaSlotConfig) => {
    if (!editable || !activeSlot) return;
    onTeamChange(team.map((s, idx) => (idx === safeSlotIdx ? updater(s) : s)));
  };

  const handleRemoveSlot = (idx: number) => {
    if (!editable) return;
    const next = team.filter((_, i) => i !== idx);
    onTeamChange(next);
    setSelectedSlotIdx((prev) => Math.max(0, Math.min(prev, next.length - 1)));
  };

  const handleRandomFairTeam = () => {
    if (!editable || catalog.length === 0) return;
    const next = generateFairTeamForRules(catalog, rules, seat);
    onTeamChange(next);
    setSelectedSlotIdx(0);
    setPresetMsg(`🎲 Đã tạo team ${next.length} Pokémon khớp luật ${rules.tierMode}!`);
  };

  const handleSavePreset = (asNew: boolean) => {
    if (team.length === 0) {
      setPresetMsg('Chưa có Pokémon nào để lưu Preset.');
      return;
    }
    const cleanName = presetNameInput.trim() || `Preset ${presets.length + 1}`;
    const existingTarget = !asNew && selectedPresetId ? presets.find((p) => p.id === selectedPresetId) : undefined;
    const id = existingTarget?.id ?? `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const nextList = upsertArenaPreset({
      id,
      name: cleanName,
      teamSize: rules.teamSize,
      slots: team.slice(0, rules.teamSize),
      updatedAtMs: Date.now(),
    });
    onPresetsChange(nextList);
    setSelectedPresetId(id);
    setPresetMsg(`💾 Đã lưu Preset "${cleanName}"!`);
  };

  const handleLoadPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const found = presets.find((p) => p.id === presetId);
    if (!found || !editable) return;
    setPresetNameInput(found.name);
    onTeamChange(found.slots.slice(0, rules.teamSize));
    setSelectedSlotIdx(0);
    setPresetMsg(`📂 Đã nạp Preset "${found.name}".`);
  };

  const handleDeletePreset = () => {
    if (!selectedPresetId) return;
    const next = deleteArenaPreset(selectedPresetId);
    onPresetsChange(next);
    setSelectedPresetId('');
    setPresetMsg('🗑 Đã xóa Preset.');
  };

  const handleExportJson = () => {
    const payload: PokeArenaTeamPreset = {
      id: selectedPresetId || `export-${Date.now().toString(36)}`,
      name: presetNameInput.trim() || label,
      teamSize: rules.teamSize,
      slots: team,
      updatedAtMs: Date.now(),
    };
    const serialized = exportPresetJson(payload);
    setJsonText(serialized);
    setJsonBoxOpen(true);
    try {
      void navigator.clipboard.writeText(serialized);
      setPresetMsg('📋 Đã copy JSON Preset vào Clipboard!');
    } catch {
      setPresetMsg('📄 Đã xuất JSON bên dưới.');
    }
  };

  const handleImportJson = () => {
    try {
      const imported = importPresetJson(jsonText);
      const next = upsertArenaPreset(imported);
      onPresetsChange(next);
      setSelectedPresetId(imported.id);
      setPresetNameInput(imported.name);
      if (editable) {
        onTeamChange(imported.slots.slice(0, rules.teamSize));
      }
      setJsonBoxOpen(false);
      setPresetMsg(`✅ Đã nhập & lưu Preset "${imported.name}"!`);
    } catch (err) {
      setPresetMsg(err instanceof Error ? err.message : 'Lỗi import JSON.');
    }
  };

  const megaStoneForActive = activeSlot ? findMatchingMegaStoneKey(activeSlot.name) : null;

  return (
    <div className="rounded-sm border border-base-300 bg-base-100 p-3 space-y-3 text-xs">
      {/* Header + Preset Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-primary">{label}</span>
          <span className="badge badge-xs badge-ghost font-mono">
            {team.length}/{rules.teamSize} · BST {validation.totalBst} · Lv.{effectiveLevel}
          </span>
          {POKEARENA_TIER_ORDER.filter((t) => validation.tierCounts[t] > 0).map((t) => (
            <span key={t} className="badge badge-xs badge-outline font-mono text-[9px]">
              {t}:{validation.tierCounts[t]}
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={!editable || catalog.length === 0}
            onClick={handleRandomFairTeam}
            className="btn btn-xs btn-warning h-6 min-h-0 gap-1 px-2 text-[10px]"
            title="Sinh nhanh team ngẫu nhiên 100% hợp luật hiện tại"
          >
            <UiIcon icon={Shuffle} ascii="[RND]" className="h-3 w-3" />
            <span>Random Fair Team</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="btn btn-xs btn-ghost h-6 min-h-0 gap-1 px-2 text-[10px] border border-base-300"
          >
            <UiIcon icon={Download} ascii="[EXP]" className="h-3 w-3" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={() => setJsonBoxOpen((v) => !v)}
            className="btn btn-xs btn-ghost h-6 min-h-0 gap-1 px-2 text-[10px] border border-base-300"
          >
            <UiIcon icon={Upload} ascii="[IMP]" className="h-3 w-3" />
            <span>Import JSON</span>
          </button>
        </div>
      </div>

      {/* Preset Save / Load Strip */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-sm border border-base-300 bg-base-200/40 p-2">
        <select
          aria-label="Select Saved Preset"
          value={selectedPresetId}
          onChange={(e) => handleLoadPreset(e.target.value)}
          className="select select-xs h-7 min-h-0 min-w-[200px] border-base-300 bg-base-100 text-[11px]"
        >
          <option value="">-- Chọn Preset đã lưu ({presets.length}) --</option>
          {presets.map((p) => {
            const pCheck = validateArenaTeam(p.slots.slice(0, rules.teamSize), rules, seat);
            return (
              <option key={p.id} value={p.id}>
                [{pCheck.valid ? 'OK' : 'WARN'}] {p.name} ({p.slots.length}p)
              </option>
            );
          })}
        </select>

        <input
          type="text"
          value={presetNameInput}
          onChange={(e) => setPresetNameInput(e.target.value)}
          placeholder="Tên Preset..."
          className="input input-xs h-7 w-40 border-base-300 bg-base-100 text-[11px]"
        />

        <button
          type="button"
          onClick={() => handleSavePreset(false)}
          className="btn btn-xs btn-success h-7 min-h-0 gap-1 px-2 text-[10px]"
          title="Lưu đè Preset đang chọn (hoặc tạo mới)"
        >
          <UiIcon icon={Save} ascii="[SAV]" className="h-3 w-3" />
          <span>Save Preset</span>
        </button>

        <button
          type="button"
          onClick={() => handleSavePreset(true)}
          className="btn btn-xs btn-ghost h-7 min-h-0 gap-1 px-2 text-[10px] border border-base-300"
          title="Nhân bản thành Preset mới"
        >
          <UiIcon icon={Copy} ascii="[DUP]" className="h-3 w-3" />
          <span>Save New</span>
        </button>

        {selectedPresetId && (
          <button
            type="button"
            onClick={handleDeletePreset}
            className="btn btn-xs btn-ghost h-7 min-h-0 gap-1 px-2 text-[10px] text-error border border-error/40"
          >
            <UiIcon icon={Trash2} ascii="[DEL]" className="h-3 w-3" />
          </button>
        )}

        {presetMsg && <span className="text-[10px] text-info font-semibold">{presetMsg}</span>}
      </div>

      {jsonBoxOpen && (
        <div className="rounded-sm border border-info/50 bg-base-200/40 p-2 space-y-1.5">
          <textarea
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            rows={5}
            placeholder="Dán JSON Team Preset vào đây rồi bấm Import..."
            className="textarea textarea-xs w-full font-mono text-[10px] border-base-300 bg-base-100"
          />
          <div className="flex gap-2">
            <button type="button" onClick={handleImportJson} className="btn btn-xs btn-info h-6 min-h-0">
              Áp dụng &amp; Lưu Preset
            </button>
            <button type="button" onClick={() => setJsonBoxOpen(false)} className="btn btn-xs btn-ghost h-6 min-h-0">
              Đóng
            </button>
          </div>
        </div>
      )}

      {/* 6-Slot Team Strip + Live Fairness Validator */}
      <div className="space-y-1.5">
        <div className={`grid gap-1.5 ${rules.teamSize === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'}`}>
          {Array.from({ length: rules.teamSize }, (_, idx) => {
            const slot = team[idx];
            const isSel = idx === safeSlotIdx && Boolean(slot);
            if (!slot) {
              return (
                <div
                  key={idx}
                  className="rounded-sm border border-dashed border-base-300 bg-base-200/20 p-2 text-center text-[10px] opacity-55"
                >
                  Slot #{idx + 1} (Trống)
                </div>
              );
            }
            return (
              <div
                key={slot.uid}
                onClick={() => setSelectedSlotIdx(idx)}
                className={`cursor-pointer rounded-sm border p-1.5 transition ${
                  isSel
                    ? 'border-primary bg-primary/10'
                    : 'border-base-300 bg-base-200/30 hover:border-base-content/40'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold">
                  <span className="truncate">
                    #{idx + 1} {formatPokemonName(slot.name)}
                  </span>
                  {editable && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveSlot(idx);
                      }}
                      className="text-error/80 hover:text-error px-1"
                      title="Xóa khỏi team"
                    >
                      x
                    </button>
                  )}
                </div>
                <div className="text-[9px] opacity-75 truncate">
                  [{slot.tier}] {slot.types.map((t) => t.toUpperCase()).join('/')} · {slot.bst}
                </div>
                <div className="text-[9px] text-warning truncate">
                  @ {slot.heldItem || 'none'}
                </div>
              </div>
            );
          })}
        </div>

        <div
          className={`rounded-sm border px-2.5 py-1.5 text-[10px] ${
            validation.valid
              ? 'border-success/50 bg-success/10 text-success'
              : 'border-error/50 bg-error/10 text-error'
          }`}
        >
          {validation.valid ? (
            <span className="flex items-center gap-1 font-semibold">
              <UiIcon icon={Check} ascii="[OK]" className="h-3 w-3" />
              Đội hình hợp lệ 100% theo Fairness Ruleset!
            </span>
          ) : (
            <div className="space-y-0.5">
              <div className="font-bold">[CHƯA ĐẠT LUẬT PHÒNG]:</div>
              {validation.errors.slice(0, 4).map((err, i) => (
                <div key={i}>- {err}</div>
              ))}
            </div>
          )}
        </div>
      </div>

      <UiDivider />

      {/* Split Workspace: 1,025 Catalog (Left) + Active Slot Inspector (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Catalog Browser (7 cols) */}
        <div className="lg:col-span-7 space-y-2 rounded-sm border border-base-300 bg-base-200/20 p-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-bold text-[11px]">
              POKÉDEX POOL ({filteredCatalog.length} / {catalog.length} Pokémon)
            </span>
            <label className="flex items-center gap-1 cursor-pointer text-[10px]">
              <input
                type="checkbox"
                className="checkbox checkbox-xs checkbox-info"
                checked={onlyLegalFilter}
                onChange={(e) => {
                  setOnlyLegalFilter(e.target.checked);
                  setPage(0);
                }}
              />
              <span>Chỉ hiện hợp {rules.regulation === 'reg_m_d' ? 'Reg M-D' : 'Tier/Mono-Type'}</span>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
            <label className="relative col-span-2">
              <UiIcon icon={Search} ascii="[?]" className="h-3 w-3 absolute left-2 top-2 opacity-60" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
                placeholder="Tìm tên hoặc #ID..."
                className="input input-xs h-7 w-full pl-6 border-base-300 bg-base-100 text-[11px]"
              />
            </label>

            <select
              value={tierFilter}
              onChange={(e) => {
                setTierFilter(e.target.value as PokeArenaTier | 'ALL');
                setPage(0);
              }}
              className="select select-xs h-7 min-h-0 border-base-300 bg-base-100 text-[10px]"
            >
              <option value="ALL">Tier: Tất cả</option>
              {POKEARENA_TIER_ORDER.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as PokemonType | 'ALL');
                setPage(0);
              }}
              className="select select-xs h-7 min-h-0 border-base-300 bg-base-100 text-[10px]"
            >
              <option value="ALL">Hệ: Tất cả</option>
              {ALL_POKEMON_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.toUpperCase()}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="select select-xs h-7 min-h-0 border-base-300 bg-base-100 text-[10px]"
            >
              <option value="id">Sort: #Dex</option>
              <option value="bst">Sort: BST</option>
              <option value="atk">Sort: ATK</option>
              <option value="spa">Sort: SPA</option>
              <option value="spe">Sort: SPE</option>
              <option value="hp">Sort: HP</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1 text-[10px]">
            <span className="opacity-70">Gen:</span>
            <button
              type="button"
              onClick={() => {
                setGenFilter('ALL');
                setPage(0);
              }}
              className={`btn btn-xs h-5 min-h-0 px-1.5 text-[9px] ${genFilter === 'ALL' ? 'btn-primary' : 'btn-ghost'}`}
            >
              All
            </button>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => {
                  setGenFilter(g);
                  setPage(0);
                }}
                className={`btn btn-xs h-5 min-h-0 px-1.5 text-[9px] ${genFilter === g ? 'btn-primary' : 'btn-ghost'}`}
              >
                G{g}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[340px] overflow-y-auto pr-1">
            {pageEntries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                disabled={!editable}
                onClick={() => handlePickFromCatalog(entry)}
                className="flex items-center justify-between rounded-sm border border-base-300 bg-base-100 px-2 py-1.5 text-left hover:border-primary/70 hover:bg-primary/5 disabled:opacity-50"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[11px] truncate flex items-center gap-1">
                    <span>
                      {formatDexId(entry.id)} {formatPokemonName(entry.name)}
                    </span>
                    {REG_M_D_NEWLY_ALLOWED_MEGA_DEX_IDS.has(entry.id) && (
                      <span className="badge badge-xs badge-secondary text-[8px] px-1">NEW MEGA</span>
                    )}
                    {entry.id === 658 && (
                      <span className="badge badge-xs badge-info text-[8px] px-1">BOND</span>
                    )}
                  </div>
                  <div className="text-[9px] opacity-75">
                    {entry.types.map((t) => t.toUpperCase()).join('/')} · G{entry.gen}
                  </div>
                </div>
                <div className="text-right shrink-0 pl-2">
                  <div className="badge badge-xs badge-outline font-mono text-[9px]">{entry.tier}</div>
                  <div className="text-[9px] font-bold text-info">BST {entry.bst}</div>
                </div>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-[10px] pt-1">
            <button
              type="button"
              disabled={clampedPage <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="btn btn-xs h-6 min-h-0 px-2"
            >
              &lt; Prev
            </button>
            <span>
              Trang {clampedPage + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={clampedPage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="btn btn-xs h-6 min-h-0 px-2"
            >
              Next &gt;
            </button>
          </div>
        </div>

        {/* Slot Customizer (5 cols) */}
        <div className="lg:col-span-5 rounded-sm border border-base-300 bg-base-200/20 p-2.5 space-y-2.5">
          {!activeSlot ? (
            <div className="py-12 text-center text-[11px] opacity-65">
              Chọn Pokémon từ bảng Pokédex bên trái để thêm vào đội hình (1-6) hoặc bấm <strong>Random Fair Team</strong>.
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-sm text-primary">
                    #{safeSlotIdx + 1}: {formatPokemonName(activeSlot.name)} ({formatDexId(activeSlot.dexId)})
                  </div>
                  <div className="text-[10px] opacity-80">
                    Tier: <strong>{activeSlot.tier}</strong> · BST <strong>{activeSlot.bst}</strong> ·{' '}
                    {activeSlot.types.map((t) => t.toUpperCase()).join('/')}
                  </div>
                  {computedPreview && (
                    <div className="text-[9px] font-mono text-success pt-0.5">
                      Lv.{effectiveLevel}: HP {computedPreview.maxHp} | ATK {computedPreview.atk} | DEF {computedPreview.def} | SPA {computedPreview.spa} | SPD {computedPreview.spd} | SPE {computedPreview.spe}
                    </div>
                  )}
                </div>
                <PokemonAsciiAvatar
                  dexId={activeSlot.dexId}
                  name={activeSlot.name}
                  isShiny={activeSlot.isShiny}
                  ascii={getFallbackAsciiPortrait(activeSlot.dexId, activeSlot.name)}
                  preClassName="border border-base-300 bg-base-100 p-1 text-[5px] leading-[1.0]"
                />
              </div>

              {/* Ability, Nature, Item, Tera */}
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5">
                  <span className="text-[9px] opacity-75">Ability</span>
                  <select
                    disabled={!editable}
                    value={activeSlot.ability}
                    onChange={(e) => updateActiveSlot((s) => ({ ...s, ability: e.target.value }))}
                    className="select select-xs w-full h-6 min-h-0 border-base-300 bg-base-100 text-[10px]"
                  >
                    {(activeEntry?.abilities ?? [{ name: activeSlot.ability, isHidden: false }]).map((a) => (
                      <option key={a.name} value={a.name}>
                        {formatAbilityName(a.name)} {a.isHidden ? '(HA)' : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-0.5">
                  <span className="text-[9px] opacity-75">Nature</span>
                  <select
                    disabled={!editable}
                    value={activeSlot.nature}
                    onChange={(e) => updateActiveSlot((s) => ({ ...s, nature: e.target.value }))}
                    className="select select-xs w-full h-6 min-h-0 border-base-300 bg-base-100 text-[10px]"
                  >
                    {natureOptions.map((n) => (
                      <option key={n.key} value={n.key}>
                        {n.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-0.5">
                  <span className="text-[9px] opacity-75">
                    Held Item {megaStoneForActive ? '(Mega)' : ''}
                  </span>
                  <select
                    disabled={!editable}
                    value={activeSlot.heldItem}
                    onChange={(e) => updateActiveSlot((s) => ({ ...s, heldItem: e.target.value }))}
                    className="select select-xs w-full h-6 min-h-0 border-base-300 bg-base-100 text-[10px]"
                  >
                    <option value="">(None)</option>
                    {heldItemOptions.map((it) => (
                      <option key={it.key} value={it.key} title={it.description}>
                        {it.name} {it.key === megaStoneForActive ? '★Mega' : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-0.5">
                  <span className="text-[9px] opacity-75">
                    Tera Type {!rules.allowTera ? '(Tắt ở Reg M-D)' : ''}
                  </span>
                  <select
                    disabled={!editable || !rules.allowTera}
                    value={activeSlot.teraType}
                    onChange={(e) => updateActiveSlot((s) => ({ ...s, teraType: e.target.value }))}
                    className="select select-xs w-full h-6 min-h-0 border-base-300 bg-base-100 text-[10px]"
                  >
                    {ALL_POKEMON_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* 4 Moves Selector */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[10px]">CHIÊU THỨC (1-4)</span>
                  <button
                    type="button"
                    disabled={!editable || !activeEntry}
                    onClick={() => {
                      if (!activeEntry) return;
                      updateActiveSlot((s) => ({ ...s, moves: pickBestMovesForEntry(activeEntry) }));
                    }}
                    className="btn btn-xs btn-info h-5 min-h-0 gap-1 px-1.5 text-[9px]"
                  >
                    <UiIcon icon={RefreshCw} ascii="[AUT]" className="h-2.5 w-2.5" />
                    <span>Auto Best Moves</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {[0, 1, 2, 3].map((mIdx) => {
                    const currentMv = activeSlot.moves[mIdx];
                    const poolNames = activeEntry?.learnsetMoveNames ?? activeSlot.moves.map((m) => m.name);
                    return (
                      <select
                        key={mIdx}
                        disabled={!editable}
                        title={currentMv ? getArenaMoveDescription(currentMv.name) : ''}
                        value={currentMv?.name ?? ''}
                        onChange={(e) => {
                          const slug = e.target.value;
                          updateActiveSlot((s) => {
                            const nextMoves = [...s.moves];
                            if (!slug) {
                              if (nextMoves.length > 1) nextMoves.splice(mIdx, 1);
                            } else {
                              nextMoves[mIdx] = resolveArenaMove(slug);
                            }
                            return { ...s, moves: nextMoves.filter(Boolean).slice(0, 4) };
                          });
                        }}
                        className="select select-xs w-full h-6 min-h-0 border-base-300 bg-base-100 text-[10px]"
                      >
                        {!currentMv && <option value="">-- Chiêu {mIdx + 1} --</option>}
                        {Array.from(new Set([...(currentMv ? [currentMv.name] : []), ...poolNames])).map((mvSlug) => {
                          const mv = resolveArenaMove(mvSlug);
                          return (
                            <option key={mvSlug} value={mvSlug}>
                              {formatPokemonName(mv.name)} [{mv.type.slice(0, 3).toUpperCase()} {mv.power ?? '-'}]
                            </option>
                          );
                        })}
                      </select>
                    );
                  })}
                </div>
              </div>

              {/* EVs & IVs Editor */}
              <div className="space-y-1.5 rounded-sm border border-base-300 bg-base-100 p-2">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="font-bold text-[10px]">
                    EV SPREAD ({sumEvs(activeSlot.evs)} / 510)
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {POKEARENA_EV_PRESETS.slice(0, 4).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={!editable}
                        onClick={() => updateActiveSlot((s) => ({ ...s, evs: sanitizeEvSpread(p.evs) }))}
                        className="btn btn-xs btn-ghost h-4 min-h-0 px-1 text-[9px] border border-base-300"
                      >
                        {p.label.split(' ')[0]} {p.label.split(' ')[1]}
                      </button>
                    ))}
                  </div>
                </div>
                <UiProgressBar value={sumEvs(activeSlot.evs)} max={510} width={16} tone="info" showPercent={false} />
                <div className="grid grid-cols-3 gap-1.5 text-[9px]">
                  {EV_KEYS.map((k) => (
                    <label key={k} className="space-y-0.5">
                      <div className="flex justify-between">
                        <span className="font-bold">{k.toUpperCase()}</span>
                        <span>
                          EV:{activeSlot.evs[k]} IV:{activeSlot.ivs[k]}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={252}
                        step={4}
                        disabled={!editable}
                        value={activeSlot.evs[k]}
                        onChange={(e) => {
                          const nextVal = Number(e.target.value) || 0;
                          updateActiveSlot((s) => {
                            const draft = { ...s.evs, [k]: nextVal };
                            const otherSum = EV_KEYS.filter((x) => x !== k).reduce((acc, x) => acc + s.evs[x], 0);
                            draft[k] = Math.min(252, Math.max(0, Math.min(nextVal, 510 - otherSum)));
                            return { ...s, evs: sanitizeEvSpread(draft) };
                          });
                        }}
                        className="range range-xs range-primary"
                      />
                    </label>
                  ))}
                </div>
                <div className="flex items-center justify-between pt-0.5 text-[9px]">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      className="checkbox checkbox-xs"
                      disabled={!editable}
                      checked={activeSlot.ivs.spe === 0}
                      onChange={(e) =>
                        updateActiveSlot((s) => ({
                          ...s,
                          ivs: sanitizeIvSpread({ ...s.ivs, spe: e.target.checked ? 0 : 31 }),
                        }))
                      }
                    />
                    <span>0 IV Speed (Trick Room)</span>
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      className="checkbox checkbox-xs checkbox-warning"
                      disabled={!editable}
                      checked={Boolean(activeSlot.isShiny)}
                      onChange={(e) => updateActiveSlot((s) => ({ ...s, isShiny: e.target.checked }))}
                    />
                    <span>Shiny Visual</span>
                  </label>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
