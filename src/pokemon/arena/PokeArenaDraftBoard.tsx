/**
 * @file src/pokemon/arena/PokeArenaDraftBoard.tsx
 * @brief Interactive Ban/Pick Draft Board supporting Snake Draft (1-2-2-2-2-2-1), Alternating, and Shared Pool Drafts.
 */

import { useEffect, useMemo, useState } from 'react';
import { Ban, Check, Search } from 'lucide-react';
import type {
  PokeArenaDraftState,
  PokeArenaRuleConfig,
  PokeArenaSlotConfig,
  PokeArenaTier,
} from '../../../shared/pokeArenaTypes';
import { ALL_POKEMON_TYPES, formatDexId, formatPokemonName, type PokemonType } from '../pokedexData';
import {
  isPokemonEligibleInRegulation,
  REG_M_D_NEWLY_ALLOWED_MEGA_DEX_IDS,
} from '../pokeArenaRegulations';
import {
  createDefaultSlotForEntry,
  getArenaHeldItemOptions,
  getArenaNatureOptions,
  pickBestMovesForEntry,
  type PokeArenaCatalogEntry,
} from '../pokeArenaBuilder';
import {
  POKEARENA_EV_PRESETS,
  POKEARENA_TIER_ORDER,
  sanitizeEvSpread,
  validateArenaTeam,
  validateSingleDraftPick,
} from '../pokeArenaTiers';
import { formatAbilityName } from '../pokemonEngine';
import { UiDivider, UiIcon } from '../../components/StealthPrimitives';

export interface PokeArenaDraftBoardProps {
  /** Full 1,025-Pokémon catalog. */
  readonly catalog: readonly PokeArenaCatalogEntry[];
  /** Active fairness configuration. */
  readonly rules: PokeArenaRuleConfig;
  /** Live draft progression state. */
  readonly draft: PokeArenaDraftState;
  /** Viewer's active control role (`'both'` for Local 2P sandbox). */
  readonly viewerRole: 'seat1' | 'seat2' | 'spectator' | 'both';
  /** Display names for Seat 1 and Seat 2. */
  readonly seat1Name: string;
  readonly seat2Name: string;
  /** Optional server-computed deadline timestamp (ms). */
  readonly deadlineMs?: number | null;
  /** Submitted when active seat bans a species. */
  readonly onBan: (seat: 1 | 2, dexId: number, name: string) => void;
  /** Submitted when active seat drafts a Pokémon slot. */
  readonly onPick: (seat: 1 | 2, slot: PokeArenaSlotConfig) => void;
  /** Submitted when a drafted slot is tweaked before locking into battle. */
  readonly onUpdateDraftSlot: (seat: 1 | 2, index: number, slot: PokeArenaSlotConfig) => void;
  /** Submitted when a seat locks readiness after all picks finish. */
  readonly onReady: (seat: 1 | 2, ready: boolean) => void;
}

const DRAFT_PAGE_SIZE = 24;

/**
 * @brief Renders Ban/Pick turn timeline, Coin-Flip badge, legal filtered picker, and post-draft setup editor.
 * @param props Catalog, rules, live draft state, viewer role, and action handlers.
 * @return PokeArenaDraftBoard JSX element.
 */
export function PokeArenaDraftBoard({
  catalog,
  rules,
  draft,
  viewerRole,
  seat1Name,
  seat2Name,
  deadlineMs,
  onBan,
  onPick,
  onUpdateDraftSlot,
  onReady,
}: PokeArenaDraftBoardProps) {
  const [query, setQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<PokeArenaTier | 'ALL'>('ALL');
  const [typeFilter, setTypeFilter] = useState<PokemonType | 'ALL'>('ALL');
  const [page, setPage] = useState(0);
  const [editingIdx, setEditingIdx] = useState(0);
  const [editSeatLocal, setEditSeatLocal] = useState<1 | 2>(1);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!deadlineMs) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [deadlineMs]);

  const currentStep = draft.sequence[draft.stepCursor] ?? null;
  const draftComplete = currentStep === null;
  const catalogById = useMemo(() => new Map(catalog.map((c) => [c.id, c])), [catalog]);
  const heldItems = useMemo(() => getArenaHeldItemOptions(rules), [rules]);
  const natureOpts = useMemo(() => getArenaNatureOptions(), []);

  const canActCurrentStep = useMemo(() => {
    if (!currentStep) return false;
    if (viewerRole === 'both') return true;
    return (
      (currentStep.seat === 1 && viewerRole === 'seat1') ||
      (currentStep.seat === 2 && viewerRole === 'seat2')
    );
  }, [currentStep, viewerRole]);

  const activeSeatForPick: 1 | 2 = currentStep?.seat ?? (viewerRole === 'seat2' ? 2 : 1);
  const currentPicksForSeat = activeSeatForPick === 1 ? draft.seat1Picks : draft.seat2Picks;
  const oppPicksForSeat = activeSeatForPick === 1 ? draft.seat2Picks : draft.seat1Picks;
  const usedItemsForSeat = useMemo(
    () => new Set(currentPicksForSeat.map((p) => p.heldItem).filter(Boolean)),
    [currentPicksForSeat],
  );
  const sharedIdsSet = useMemo(
    () => (draft.sharedPoolSlots?.length ? new Set(draft.sharedPoolSlots.map((s) => s.dexId)) : undefined),
    [draft.sharedPoolSlots],
  );

  // Build pickable candidate list (either shared pool OR filtered 1,025 catalog)
  const candidateRows = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, '');
    const source: PokeArenaCatalogEntry[] = draft.sharedPoolSlots?.length
      ? draft.sharedPoolSlots.map((s) => ({
          id: s.dexId,
          name: s.name,
          types: s.types as PokemonType[],
          baseStats: s.baseStats,
          bst: s.bst,
          tier: s.tier,
          isFirstStage: Boolean(s.isFirstStage),
          gen: 1,
          abilities: [{ name: s.ability, isHidden: false }],
          learnsetMoveNames: s.moves.map((m) => m.name),
        }))
      : [...catalog];

    return source
      .filter((entry) => {
        if (!isPokemonEligibleInRegulation(entry.id, rules.regulation)) return false;
        if (tierFilter !== 'ALL' && entry.tier !== tierFilter) return false;
        if (typeFilter !== 'ALL' && !entry.types.includes(typeFilter)) return false;
        if (!q) return true;
        return entry.name.toLowerCase().includes(q) || String(entry.id) === q;
      })
      .map((entry) => {
        if (!currentStep) return { entry, ok: false, reason: 'Draft hoàn tất' };
        if (currentStep.phase === 'ban') {
          const alreadyBanned = draft.bans.includes(entry.id);
          return {
            entry,
            ok: !alreadyBanned,
            reason: alreadyBanned ? 'Đã bị Ban' : undefined,
          };
        }
        const sharedTpl = draft.sharedPoolSlots?.find((s) => s.dexId === entry.id);
        const probeSlot =
          sharedTpl ??
          createDefaultSlotForEntry(entry, {
            excludedItems: rules.itemClause ? usedItemsForSeat : undefined,
            allowMegaStone: rules.allowMega,
            regulation: rules.regulation,
          });
        const check = validateSingleDraftPick(
          probeSlot,
          currentPicksForSeat,
          rules,
          activeSeatForPick,
          oppPicksForSeat,
          draft.bans,
          sharedIdsSet,
        );
        return { entry, ok: check.ok, reason: check.reason, sharedTpl };
      })
      .sort((a, b) => Number(b.ok) - Number(a.ok) || b.entry.bst - a.entry.bst);
  }, [
    query,
    tierFilter,
    typeFilter,
    draft.sharedPoolSlots,
    draft.bans,
    catalog,
    currentStep,
    rules,
    usedItemsForSeat,
    currentPicksForSeat,
    activeSeatForPick,
    oppPicksForSeat,
    sharedIdsSet,
  ]);

  const totalPages = Math.max(1, Math.ceil(candidateRows.length / DRAFT_PAGE_SIZE));
  const clampedPage = Math.min(page, totalPages - 1);
  const pageRows = candidateRows.slice(
    clampedPage * DRAFT_PAGE_SIZE,
    (clampedPage + 1) * DRAFT_PAGE_SIZE,
  );

  const remainSec = deadlineMs ? Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000)) : null;

  const customSeat: 1 | 2 = viewerRole === 'seat2' ? 2 : viewerRole === 'seat1' ? 1 : editSeatLocal;
  const customPicks = customSeat === 1 ? draft.seat1Picks : draft.seat2Picks;
  const customReady = customSeat === 1 ? draft.seat1Ready : draft.seat2Ready;
  const customIdx = Math.max(0, Math.min(Math.max(0, customPicks.length - 1), editingIdx));
  const customSlot = customPicks[customIdx] ?? null;
  const customEntry = customSlot ? catalogById.get(customSlot.dexId) ?? null : null;
  const customVal = validateArenaTeam(
    customPicks,
    rules,
    customSeat,
    (customSeat === 1 ? draft.seat2Picks : draft.seat1Picks).map((p) => p.dexId),
    draft.bans,
  );

  const renderRosterCard = (seatNum: 1 | 2, title: string, picks: readonly PokeArenaSlotConfig[], ready: boolean) => {
    const spentBst = picks.reduce((s, p) => s + p.bst, 0);
    return (
      <div className="rounded-sm border border-base-300 bg-base-100 p-2 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-bold">
          <span className={seatNum === 1 ? 'text-primary' : 'text-warning'}>
            {title} {draft.firstPickSeat === seatNum ? '(FIRST PICK)' : ''}
          </span>
          <span className="text-[10px]">
            {picks.length}/{rules.teamSize} · BST {spentBst}
            {rules.tierMode === 'bst_budget' ? `/${rules.bstBudget}` : ''}{' '}
            {ready && <span className="text-success">[READY]</span>}
          </span>
        </div>
        {rules.tierMode === 'slot_parity' && (
          <div className="flex flex-wrap gap-1 text-[9px]">
            {POKEARENA_TIER_ORDER.filter((t) => rules.tierSlots[t] > 0).map((t) => {
              const cnt = picks.filter((p) => p.tier === t).length;
              return (
                <span
                  key={t}
                  className={`badge badge-xs font-mono ${cnt === rules.tierSlots[t] ? 'badge-success' : 'badge-ghost'}`}
                >
                  {t} {cnt}/{rules.tierSlots[t]}
                </span>
              );
            })}
          </div>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
          {Array.from({ length: rules.teamSize }, (_, idx) => {
            const p = picks[idx];
            if (!p) {
              return (
                <div
                  key={idx}
                  className="rounded-sm border border-dashed border-base-300 p-1.5 text-[10px] text-center opacity-50"
                >
                  Pick #{idx + 1}
                </div>
              );
            }
            return (
              <div
                key={p.uid}
                className="rounded-sm border border-base-300 bg-base-200/40 px-1.5 py-1 text-[10px]"
              >
                <div className="font-bold truncate">{formatPokemonName(p.name)}</div>
                <div className="text-[9px] opacity-75">
                  [{p.tier}] {p.bst} · {p.types.map((t) => t.slice(0, 3).toUpperCase()).join('/')}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-3 text-xs">
      {/* Draft Banner & Turn Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-100 px-3 py-2">
        <div className="space-y-0.5">
          <div className="font-bold text-info">
            {draft.coinFlipWinner
              ? `🪙 COIN FLIP WINNER: SEAT ${draft.coinFlipWinner} CHỌN TRƯỚC`
              : `DRAFT ORDER: SEAT ${draft.firstPickSeat} CHỌN TRƯỚC`}{' '}
            ({rules.draftMode.toUpperCase()})
          </div>
          <div className="text-[11px]">
            {currentStep ? (
              <span className={canActCurrentStep ? 'text-success font-bold' : 'opacity-80'}>
                Bước {draft.stepCursor + 1}/{draft.sequence.length}: SEAT {currentStep.seat} (
                {currentStep.seat === 1 ? seat1Name : seat2Name}) đang{' '}
                {currentStep.phase === 'ban' ? 'CẤM (BAN)' : 'CHỌN (PICK)'}{' '}
                {canActCurrentStep ? '— ĐẾN LƯỢT BẠN!' : '— Đang chờ...'}
              </span>
            ) : (
              <span className="text-success font-bold">
                ✅ ĐÃ CHỌN ĐỦ ĐỘI HÌNH! Kiểm tra chiêu/item rồi bấm LOCK TEAM để vào trận.
              </span>
            )}
          </div>
        </div>
        {remainSec !== null && !draftComplete && (
          <div className={`badge badge-sm font-mono font-bold ${remainSec <= 8 ? 'badge-error' : 'badge-warning'}`}>
            {remainSec}s
          </div>
        )}
      </div>

      {/* Sequence Timeline */}
      <div className="flex flex-wrap items-center gap-1">
        {draft.sequence.map((s) => {
          const isCur = s.stepIndex === draft.stepCursor;
          const isDone = s.stepIndex < draft.stepCursor;
          return (
            <span
              key={s.stepIndex}
              className={`rounded-xs border px-1.5 py-0.5 text-[9px] font-mono ${
                isCur
                  ? s.phase === 'ban'
                    ? 'border-error bg-error/20 text-error font-bold'
                    : 'border-primary bg-primary/20 text-primary font-bold'
                  : isDone
                    ? 'border-success/40 bg-success/10 opacity-70'
                    : 'border-base-300 opacity-50'
              }`}
            >
              {s.phase === 'ban' ? 'BAN' : 'P'}#{s.stepIndex + 1}:S{s.seat}
            </span>
          );
        })}
      </div>

      {/* Banned Strip */}
      {draft.banDetails.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-sm border border-error/40 bg-error/10 px-2.5 py-1 text-[10px]">
          <span className="font-bold text-error flex items-center gap-1">
            <UiIcon icon={Ban} ascii="[BAN]" className="h-3 w-3" /> Đã Cấm:
          </span>
          {draft.banDetails.map((b, i) => (
            <span key={i} className="badge badge-xs badge-error badge-outline">
              S{b.seat}: {formatPokemonName(b.name)}
            </span>
          ))}
        </div>
      )}

      {/* Dual Rosters */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {renderRosterCard(1, `SEAT 1 · ${seat1Name}`, draft.seat1Picks, draft.seat1Ready)}
        {renderRosterCard(2, `SEAT 2 · ${seat2Name}`, draft.seat2Picks, draft.seat2Ready)}
      </div>

      <UiDivider />

      {/* Either Ban/Pick Grid OR Post-Draft Customizer */}
      {!draftComplete && currentStep ? (
        <div className="space-y-2 rounded-sm border border-base-300 bg-base-100 p-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            <label className="relative col-span-2">
              <UiIcon icon={Search} ascii="[?]" className="h-3 w-3 absolute left-2 top-2 opacity-60" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
                placeholder="Tìm Pokémon để Ban/Pick..."
                className="input input-xs h-7 w-full pl-6 border-base-300 text-[11px]"
              />
            </label>
            <select
              value={tierFilter}
              onChange={(e) => {
                setTierFilter(e.target.value as PokeArenaTier | 'ALL');
                setPage(0);
              }}
              className="select select-xs h-7 min-h-0 border-base-300 text-[10px]"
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
              className="select select-xs h-7 min-h-0 border-base-300 text-[10px]"
            >
              <option value="ALL">Hệ: Tất cả</option>
              {ALL_POKEMON_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 max-h-[300px] overflow-y-auto pr-1">
            {pageRows.map(({ entry, ok, reason, sharedTpl }) => (
              <button
                key={entry.id}
                type="button"
                disabled={!canActCurrentStep || !ok}
                title={reason ?? ''}
                onClick={() => {
                  if (currentStep.phase === 'ban') {
                    onBan(currentStep.seat, entry.id, entry.name);
                  } else {
                    const slot =
                      sharedTpl ??
                      createDefaultSlotForEntry(entry, {
                        excludedItems: rules.itemClause ? usedItemsForSeat : undefined,
                        allowMegaStone: rules.allowMega,
                        regulation: rules.regulation,
                      });
                    onPick(currentStep.seat, {
                      ...slot,
                      uid: `draft-s${currentStep.seat}-${currentPicksForSeat.length}-${entry.id}`,
                    });
                  }
                }}
                className={`flex items-center justify-between rounded-sm border px-2 py-1.5 text-left ${
                  ok && canActCurrentStep
                    ? currentStep.phase === 'ban'
                      ? 'border-error/40 hover:bg-error/10'
                      : 'border-primary/40 hover:bg-primary/10'
                    : 'border-base-300 opacity-45 cursor-not-allowed'
                }`}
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
                  <div className="text-[9px] opacity-75 truncate">
                    {entry.types.map((t) => t.toUpperCase()).join('/')} · [{entry.tier}] {entry.bst}
                  </div>
                  {!ok && reason && <div className="text-[8px] text-error truncate">{reason}</div>}
                </div>
                <span
                  className={`badge badge-xs shrink-0 ${
                    currentStep.phase === 'ban' ? 'badge-error' : 'badge-primary'
                  }`}
                >
                  {currentStep.phase === 'ban' ? 'BAN' : 'PICK'}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-[10px]">
            <button
              type="button"
              disabled={clampedPage <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="btn btn-xs h-6 min-h-0"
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
              className="btn btn-xs h-6 min-h-0"
            >
              Next &gt;
            </button>
          </div>
        </div>
      ) : (
        /* Post-Draft Quick Build Verification & Lock */
        <div className="rounded-sm border border-base-300 bg-base-100 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-primary">
                CHỈNH CHIÊU / ITEM ĐỘI HÌNH DRAFT (SEAT {customSeat})
              </span>
              {viewerRole === 'both' && (
                <div className="join">
                  <button
                    type="button"
                    onClick={() => setEditSeatLocal(1)}
                    className={`btn btn-xs join-item h-6 min-h-0 ${editSeatLocal === 1 ? 'btn-primary' : 'btn-ghost'}`}
                  >
                    Seat 1
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditSeatLocal(2)}
                    className={`btn btn-xs join-item h-6 min-h-0 ${editSeatLocal === 2 ? 'btn-warning' : 'btn-ghost'}`}
                  >
                    Seat 2
                  </button>
                </div>
              )}
            </div>

            {viewerRole !== 'spectator' && (
              <button
                type="button"
                disabled={!customVal.valid}
                onClick={() => onReady(customSeat, !customReady)}
                className={`btn btn-sm h-8 min-h-0 gap-1.5 ${customReady ? 'btn-warning' : 'btn-success'}`}
              >
                <UiIcon icon={Check} ascii="[RDY]" className="h-3.5 w-3.5" />
                <span>{customReady ? 'Hủy Ready' : 'LOCK TEAM -> VÀO TRẬN!'}</span>
              </button>
            )}
          </div>

          {!customVal.valid && (
            <div className="text-[10px] text-error">
              ⚠ {customVal.errors.join(' | ')}
            </div>
          )}

          <div className="flex flex-wrap gap-1">
            {customPicks.map((p, idx) => (
              <button
                key={p.uid}
                type="button"
                onClick={() => setEditingIdx(idx)}
                className={`btn btn-xs h-7 min-h-0 ${idx === customIdx ? 'btn-primary' : 'btn-ghost border border-base-300'}`}
              >
                #{idx + 1} {formatPokemonName(p.name)}
              </button>
            ))}
          </div>

          {customSlot && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              <label className="space-y-0.5">
                <span className="text-[9px] opacity-75">Ability</span>
                <select
                  disabled={customReady}
                  value={customSlot.ability}
                  onChange={(e) =>
                    onUpdateDraftSlot(customSeat, customIdx, { ...customSlot, ability: e.target.value })
                  }
                  className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
                >
                  {(customEntry?.abilities ?? [{ name: customSlot.ability, isHidden: false }]).map((a) => (
                    <option key={a.name} value={a.name}>
                      {formatAbilityName(a.name)} {a.isHidden ? '(HA)' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-0.5">
                <span className="text-[9px] opacity-75">Nature</span>
                <select
                  disabled={customReady}
                  value={customSlot.nature}
                  onChange={(e) =>
                    onUpdateDraftSlot(customSeat, customIdx, { ...customSlot, nature: e.target.value })
                  }
                  className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
                >
                  {natureOpts.map((n) => (
                    <option key={n.key} value={n.key}>
                      {n.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-0.5">
                <span className="text-[9px] opacity-75">Held Item</span>
                <select
                  disabled={customReady}
                  value={customSlot.heldItem}
                  onChange={(e) =>
                    onUpdateDraftSlot(customSeat, customIdx, { ...customSlot, heldItem: e.target.value })
                  }
                  className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
                >
                  <option value="">(None)</option>
                  {heldItems.map((it) => (
                    <option key={it.key} value={it.key}>
                      {it.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-0.5">
                <span className="text-[9px] opacity-75">EV Quick Preset</span>
                <select
                  disabled={customReady}
                  value=""
                  onChange={(e) => {
                    const p = POKEARENA_EV_PRESETS.find((x) => x.id === e.target.value);
                    if (p) {
                      onUpdateDraftSlot(customSeat, customIdx, { ...customSlot, evs: sanitizeEvSpread(p.evs) });
                    }
                  }}
                  className="select select-xs w-full h-6 min-h-0 border-base-300 text-[10px]"
                >
                  <option value="">-- Chọn nhanh EV --</option>
                  {POKEARENA_EV_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>

              {customEntry && (
                <div className="col-span-2 sm:col-span-4 flex items-center gap-2 text-[10px]">
                  <span>Moves: {customSlot.moves.map((m) => formatPokemonName(m.name)).join(' / ')}</span>
                  <button
                    type="button"
                    disabled={customReady}
                    onClick={() =>
                      onUpdateDraftSlot(customSeat, customIdx, {
                        ...customSlot,
                        moves: pickBestMovesForEntry(customEntry),
                      })
                    }
                    className="btn btn-xs btn-info h-5 min-h-0"
                  >
                    Reset Best Moves
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
