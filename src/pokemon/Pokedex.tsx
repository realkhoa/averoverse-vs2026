/**
 * @file src/pokemon/Pokedex.tsx
 * @brief Stealth Visual Studio 2026 themed ASCII Pokédex with Skill Inspector and 18x18 Type Interaction Matrix.
 * @details Blends into the Visual Studio IDE palette (`base-100`/`base-200`/`base-300`).
 *          The symbol list shows only ID, Name, and Types; clicking any entry opens full data
 *          including a complete Skill/Move table (Type, Category, Power, Accuracy, PP, Effect, STAB coverage)
 *          plus an interactive 18x18 Type Matchup Matrix & dual-type calculator.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PokemonOwnedInstance, PokemonRarity } from '../../shared/types';
import { useStealthFormatter } from '../utils/stealthText';
import { getQueryParam, setQueryParams } from '../utils/urlState';
import { PokemonAsciiAvatar } from './PokemonAsciiAvatar';
import {
  ABILITY_CATALOG,
  classifyPokemonRarity,
  DEX_MILESTONES,
  formatAbilityName,
  RARITY_BADGE_CLASS,
  RARITY_CONFIG,
  recommendPartyCounters,
} from './pokemonEngine';
import {
  ALL_POKEMON_TYPES,
  computeDefensiveTypeEffectiveness,
  computeOffensiveTypeEffectiveness,
  fetchAllAbilities,
  fetchAllBerries,
  fetchAllItems,
  fetchAllMovesCatalog,
  fetchAllNatures,
  fetchPokedexDirectory,
  fetchPokemonDetail,
  fetchPokemonTypes,
  filterPokedexList,
  formatDexId,
  formatPokemonName,
  getFallbackAsciiPortrait,
  getTypeMultiplier,
  recommendPokemonBuild,
  renderSpriteToAscii,
  STARTER_POKEDEX_LIST,
  type PokemonDetail,
  type PokemonMoveInfo,
  type PokemonSummary,
  type PokemonType,
  type StaticAbilityEntry,
  type StaticBerryEntry,
  type StaticItemEntry,
  type StaticMoveCatalogEntry,
  type StaticNatureEntry,
} from './pokedexData';

const PAGE_SIZE = 35;

/**
 * @brief Renders an ASCII progress bar string for a stat value.
 * @param value Stat numeric value.
 * @param max Maximum scale value.
 * @param width Character width of the bar.
 * @return ASCII bar string.
 */
function buildAsciiBar(value: number, max = 180, width = 18): string {
  const filled = Math.max(0, Math.min(width, Math.round((value / max) * width)));
  return `${'█'.repeat(filled)}${'░'.repeat(width - filled)}`;
}

/**
 * @brief Renders a muted VS-comment style type tag.
 * @param type PokemonType string.
 * @return Inline monospace tag.
 */
function VsTypeTag({ type }: { type: PokemonType }) {
  return (
    <span className="inline-block rounded-none border border-base-300 bg-base-200/70 px-1 text-[10px] text-base-content/75">
      {type}
    </span>
  );
}

const ALL_RARITIES: PokemonRarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythical'];

/**
 * @brief Renders a high-contrast, easy-to-read rarity badge for a Pokémon tier.
 * @param props `{ rarity, compact }` where `compact` uses tighter padding for dense lists.
 * @return Inline monospace badge element.
 */
function RarityBadge({ rarity, compact = false }: { rarity: PokemonRarity; compact?: boolean }) {
  return (
    <span
      title={`Rarity: ${RARITY_CONFIG[rarity].label} (Catch Rate ${RARITY_CONFIG[rarity].catchRate}, Reward x${RARITY_CONFIG[rarity].rewardMultiplier})`}
      className={`inline-flex items-center rounded-sm border font-bold uppercase tracking-wider leading-none shrink-0 ${
        compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'
      } ${RARITY_BADGE_CLASS[rarity]}`}
    >
      {RARITY_CONFIG[rarity].label}
    </span>
  );
}

/**
 * @brief Formats a 3-letter abbreviated type code for the compact 18x18 matrix header.
 * @param type PokemonType string.
 * @return Uppercase 3-character abbreviation.
 */
function shortTypeCode(type: PokemonType): string {
  const map: Record<PokemonType, string> = {
    normal: 'NOR',
    fire: 'FIR',
    water: 'WAT',
    grass: 'GRS',
    electric: 'ELC',
    ice: 'ICE',
    fighting: 'FIG',
    poison: 'POI',
    ground: 'GND',
    flying: 'FLY',
    psychic: 'PSY',
    bug: 'BUG',
    rock: 'RCK',
    ghost: 'GHO',
    dragon: 'DRG',
    dark: 'DRK',
    steel: 'STL',
    fairy: 'FAI',
  };
  return map[type];
}

/**
 * @brief Stealth Visual Studio 2026 ASCII Pokédex workspace component.
 * @param props Optional `{ compact }` flag when embedded in the 1/3 split pane of `pokemon.ts`.
 * @return Pokedex JSX element.
 */
/**
 * @brief Live battlefield target passed from PvE/PvP into embedded Pokédex.
 */
export interface PokedexLiveTarget {
  dexId: number;
  name: string;
  types: string[];
  level: number;
  spe: number;
  ability?: string;
  mode: 'pvp' | 'pve';
}

/**
 * @brief Stealth Visual Studio 2026 ASCII Pokédex workspace component.
 * @param props Optional configuration: `compact` embeds 1/3 layout, `liveTarget` pins battle advisor,
 *              `party` feeds counter recommendations, `inspectDexId` and `inspectNonce` jump to selected Pokédex species.
 * @return Pokedex JSX element.
 */
export function Pokedex({
  compact = false,
  liveTarget = null,
  party = [],
  inspectDexId = null,
  inspectNonce = 0,
  caughtDexIds,
  claimedDexMilestones,
  onClaimDexMilestone,
  busy = false,
}: {
  compact?: boolean;
  liveTarget?: PokedexLiveTarget | null;
  party?: PokemonOwnedInstance[];
  inspectDexId?: number | null;
  inspectNonce?: number;
  caughtDexIds?: number[];
  claimedDexMilestones?: number[];
  onClaimDexMilestone?: (threshold: number) => void;
  busy?: boolean;
} = {}) {
  const fmtUi = useStealthFormatter();
  const [livePinned, setLivePinned] = useState(true);
  const [directory, setDirectory] = useState<PokemonSummary[]>(STARTER_POKEDEX_LIST);
  const [directoryLoaded, setDirectoryLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<PokemonType | 'all'>('all');
  const [rarityFilter, setRarityFilter] = useState<PokemonRarity | 'all'>('all');
  const [page, setPage] = useState(0);
  const [showAsciiBuffer, setShowAsciiBuffer] = useState(true);
  const [viewMode, setViewMode] = useState<'inspector' | 'matrix' | 'skills' | 'traits' | 'items'>('inspector');

  // Lazy-loaded global catalogs for Skills, Traits, Items, Natures, Berries
  const [allMoves, setAllMoves] = useState<StaticMoveCatalogEntry[] | null>(null);
  const [allAbilities, setAllAbilities] = useState<StaticAbilityEntry[] | null>(null);
  const [allItems, setAllItems] = useState<StaticItemEntry[] | null>(null);
  const [allNatures, setAllNatures] = useState<StaticNatureEntry[] | null>(null);
  const [allBerries, setAllBerries] = useState<StaticBerryEntry[] | null>(null);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogPage, setCatalogPage] = useState(0);
  const [itemSubTab, setItemSubTab] = useState<'items' | 'natures' | 'berries'>('items');

  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const raw = getQueryParam('poke');
    const parsed = raw ? Number(raw) : NaN;
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  });
  const [detail, setDetail] = useState<PokemonDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [asciiPortrait, setAsciiPortrait] = useState<string | null>(null);
  const [selectedSkill, setSelectedSkill] = useState<PokemonMoveInfo | null>(null);
  const [skillFilter, setSkillFilter] = useState<'all' | 'damage' | 'status'>('all');

  // Interactive 18x18 Matrix Calculator State
  const [matrixAtk, setMatrixAtk] = useState<PokemonType>('electric');
  const [matrixDef1, setMatrixDef1] = useState<PokemonType>('water');
  const [matrixDef2, setMatrixDef2] = useState<PokemonType | 'none'>('flying');

  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let active = true;
    void fetchPokedexDirectory().then((list) => {
      if (!active) return;
      setDirectory(list);
      setDirectoryLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (viewMode === 'skills' && !allMoves) {
      void fetchAllMovesCatalog().then(setAllMoves);
    } else if (viewMode === 'traits' && !allAbilities) {
      void fetchAllAbilities().then(setAllAbilities);
    } else if (viewMode === 'items') {
      if (!allItems) void fetchAllItems().then(setAllItems);
      if (!allNatures) void fetchAllNatures().then(setAllNatures);
      if (!allBerries) void fetchAllBerries().then(setAllBerries);
    }
  }, [viewMode, allMoves, allAbilities, allItems, allNatures, allBerries]);

  const filteredList = useMemo(() => {
    const base = filterPokedexList(directory, query, typeFilter);
    if (rarityFilter === 'all') return base;
    return base.filter((item) => classifyPokemonRarity(item.id, item.bst) === rarityFilter);
  }, [directory, query, typeFilter, rarityFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredList.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = useMemo(
    () => filteredList.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE),
    [filteredList, safePage],
  );

  useEffect(() => {
    const missing = pageItems.filter((item) => item.types.length === 0);
    if (missing.length === 0) return;
    let active = true;

    void Promise.all(
      missing.slice(0, 12).map(async (item) => ({
        id: item.id,
        types: await fetchPokemonTypes(item.id),
      })),
    ).then((resolved) => {
      if (!active) return;
      const updates = new Map<number, PokemonType[]>();
      for (const r of resolved) {
        if (r.types.length > 0) updates.set(r.id, r.types);
      }
      if (updates.size === 0) return;
      setDirectory((prev) =>
        prev.map((entry) => {
          const nextTypes = updates.get(entry.id);
          return nextTypes ? { ...entry, types: nextTypes } : entry;
        }),
      );
    });

    return () => {
      active = false;
    };
  }, [pageItems]);

  const handleSelectPokemon = useCallback((id: number) => {
    setLivePinned(false);
    setSelectedId(id);
    setViewMode('inspector');
    setSelectedSkill(null);
    setQueryParams({ poke: String(id) });
  }, []);

  const handleClearSelection = useCallback(() => {
    setLivePinned(false);
    setSelectedId(null);
    setDetail(null);
    setAsciiPortrait(null);
    setSelectedSkill(null);
    setQueryParams({ poke: null });
  }, []);

  const handleJumpToLive = useCallback(() => {
    if (!liveTarget) return;
    setLivePinned(true);
    setSelectedId(liveTarget.dexId);
    setViewMode('inspector');
    setSelectedSkill(null);
  }, [liveTarget]);

  const liveDexId = liveTarget?.dexId ?? null;
  useEffect(() => {
    if (liveDexId === null) return;
    setLivePinned(true);
    setSelectedId(liveDexId);
    setViewMode('inspector');
    setSelectedSkill(null);
  }, [liveDexId]);

  useEffect(() => {
    if (!inspectDexId || inspectDexId <= 0) return;
    setLivePinned(false);
    setSelectedId(inspectDexId);
    setViewMode('inspector');
    setSelectedSkill(null);
  }, [inspectDexId, inspectNonce]);

  useEffect(() => {
    if (selectedId === null) return;
    let active = true;
    setDetailLoading(true);
    setAsciiPortrait(null);
    setSelectedSkill(null);

    void fetchPokemonDetail(selectedId).then(async (loaded) => {
      if (!active) return;
      setDetail(loaded);
      setDetailLoading(false);
      setDirectory((prev) =>
        prev.map((p) => (p.id === loaded.id && p.types.length === 0 ? { ...p, types: loaded.types } : p)),
      );
      if (loaded.moves.length > 0) {
        setSelectedSkill(loaded.moves[0]);
      }
      const art = await renderSpriteToAscii(loaded.spriteUrl, 36);
      if (active) {
        setAsciiPortrait(art);
      }
    });

    return () => {
      active = false;
    };
  }, [selectedId]);

  const typeEffectiveness = useMemo(
    () => (detail ? computeDefensiveTypeEffectiveness(detail.types) : null),
    [detail],
  );

  const selectedSkillCoverage = useMemo(
    () => (selectedSkill?.type ? computeOffensiveTypeEffectiveness(selectedSkill.type) : null),
    [selectedSkill],
  );

  const filteredMoves = useMemo(() => {
    if (!detail) return [];
    if (skillFilter === 'all') return detail.moves;
    if (skillFilter === 'status') return detail.moves.filter((m) => m.category === 'status');
    return detail.moves.filter((m) => m.category !== 'status');
  }, [detail, skillFilter]);

  const statTotal = useMemo(
    () => (detail ? detail.stats.reduce((sum, s) => sum + s.value, 0) : 0),
    [detail],
  );
  const detailRarity = useMemo(
    () => (detail ? classifyPokemonRarity(detail.id, statTotal) : null),
    [detail, statTotal],
  );

  const matrixTargetTypes = useMemo<PokemonType[]>(
    () => (matrixDef2 === 'none' || matrixDef2 === matrixDef1 ? [matrixDef1] : [matrixDef1, matrixDef2]),
    [matrixDef1, matrixDef2],
  );
  const matrixCalcMult = useMemo(
    () => getTypeMultiplier(matrixAtk, matrixTargetTypes),
    [matrixAtk, matrixTargetTypes],
  );

  const handlePlayCry = () => {
    if (!detail?.cryUrl) return;
    try {
      audioRef.current?.pause();
      const audio = new Audio(detail.cryUrl);
      audio.volume = 0.25;
      audioRef.current = audio;
      void audio.play();
    } catch {
      // Ignore audio playback errors
    }
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-base-100 font-mono text-[11px] text-base-content select-text">
      {/* Visual Studio CodeLens / Symbol Filter Bar */}
      <div className="shrink-0 border-b border-base-300 bg-base-200 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-base-content/70">
          <span className="text-info/80">namespace</span>
          <span className="text-base-content font-semibold">Avero.Registry.Entities</span>
          <span className="text-base-content/40">
            // {directoryLoaded ? `${directory.length} symbols` : `${directory.length} static`}
          </span>
          <div className="flex flex-wrap items-center border border-base-300 bg-base-100 ml-1">
            {(
              [
                { id: 'inspector', label: 'Watch' },
                { id: 'matrix', label: 'Matrix 18x18' },
                { id: 'skills', label: 'Skills' },
                { id: 'traits', label: 'Traits' },
                { id: 'items', label: 'Items/Natures' },
              ] as const
            ).map((t, idx) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setViewMode(t.id);
                  setCatalogSearch('');
                  setCatalogPage(0);
                }}
                className={`px-2 py-0.5 text-[10px] ${idx > 0 ? 'border-l border-base-300' : ''} ${
                  viewMode === t.id ? 'bg-primary/15 text-base-content font-semibold' : 'text-base-content/60'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {viewMode === 'inspector' && (
            <>
              <label className="flex items-center gap-1 border border-base-300 bg-base-100 px-2 py-0.5">
                <span className="text-base-content/50">grep:</span>
                <input
                  type="text"
                  aria-label="Filter entity symbol or ID"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(0);
                  }}
                  placeholder="symbol or id..."
                  className="w-40 bg-transparent text-[11px] text-base-content outline-none placeholder:text-base-content/35"
                />
              </label>

              <select
                aria-label="Filter by attribute"
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value as PokemonType | 'all');
                  setPage(0);
                }}
                className="border border-base-300 bg-base-100 px-1.5 py-0.5 text-[11px] text-base-content/85 outline-none"
              >
                <option value="all">attr: *</option>
                {ALL_POKEMON_TYPES.map((t) => (
                  <option key={t} value={t}>
                    attr: {t}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by rarity"
                value={rarityFilter}
                onChange={(e) => {
                  setRarityFilter(e.target.value as PokemonRarity | 'all');
                  setPage(0);
                }}
                className="border border-base-300 bg-base-100 px-1.5 py-0.5 text-[11px] text-base-content/85 outline-none"
              >
                <option value="all">rarity: *</option>
                {ALL_RARITIES.map((r) => (
                  <option key={r} value={r}>
                    rarity: {r}
                  </option>
                ))}
              </select>

              {selectedId !== null && (
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="border border-base-300 bg-base-100 px-2 py-0.5 text-[11px] text-base-content/75 hover:bg-base-300/60"
                >
                  Close Watch
                </button>
              )}
              {liveTarget && (!livePinned || selectedId !== liveTarget.dexId || viewMode !== 'inspector') && (
                <button
                  type="button"
                  onClick={handleJumpToLive}
                  className="border border-warning/70 bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning hover:bg-warning/25"
                >
                  {fmtUi(`← Quay lại Live (${formatPokemonName(liveTarget.name)})`)}
                </button>
              )}
            </>
          )}
          {(viewMode === 'skills' || viewMode === 'traits' || viewMode === 'items') && (
            <label className="flex items-center gap-1 border border-base-300 bg-base-100 px-2 py-0.5">
              <span className="text-base-content/50">grep:</span>
              <input
                type="text"
                aria-label="Search static catalog"
                value={catalogSearch}
                onChange={(e) => {
                  setCatalogSearch(e.target.value);
                  setCatalogPage(0);
                }}
                placeholder={`filter ${viewMode}...`}
                className="w-44 bg-transparent text-[11px] text-base-content outline-none placeholder:text-base-content/35"
              />
            </label>
          )}
        </div>
        {caughtDexIds && (
          <div className="w-full border-t border-base-300/70 pt-1 flex flex-wrap items-center justify-between gap-1.5 text-[9px]">
            <span className="text-info font-semibold">
              {fmtUi(`📖 Pokédex Caught: ${caughtDexIds.length}/1025`)}
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {DEX_MILESTONES.map((ms) => {
                const claimed = Boolean(claimedDexMilestones?.includes(ms.threshold));
                const unlocked = caughtDexIds.length >= ms.threshold;
                const canClaim = unlocked && !claimed && Boolean(onClaimDexMilestone);
                return (
                  <button
                    key={ms.threshold}
                    type="button"
                    disabled={busy || !canClaim}
                    onClick={() => canClaim && onClaimDexMilestone?.(ms.threshold)}
                    title={`${ms.title} — Quà: +¥${(ms.reward.yen ?? 0).toLocaleString('en-US')}${ms.reward.itemName ? ` +${ms.reward.itemQty ?? 1}x ${ms.reward.itemName}` : ''}`}
                    className={`border px-1.5 py-0 font-semibold ${
                      claimed
                        ? 'border-success/50 bg-success/10 text-success'
                        : canClaim
                          ? 'border-warning bg-warning/20 text-warning hover:bg-warning/30 animate-pulse'
                          : 'border-base-300 text-base-content/45'
                    } disabled:opacity-60`}
                  >
                    {fmtUi(claimed ? `✓ ${ms.threshold}` : canClaim ? `🎁 ${ms.threshold}` : String(ms.threshold))}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Mode 3: Full Skills Catalog (938 Moves) */}
      {viewMode === 'skills' ? (
        <section aria-label="All Skills Catalog" className="flex-1 overflow-auto p-3 space-y-2">
          {!allMoves ? (
            <div className="border border-base-300 bg-base-200/40 p-3 text-base-content/60">
              // Loading movesStatic.json...
            </div>
          ) : (() => {
            const q = catalogSearch.trim().toLowerCase();
            const matched = q
              ? allMoves.filter(
                  (m) =>
                    m.name.includes(q) ||
                    m.type.includes(q) ||
                    m.effect.toLowerCase().includes(q),
                )
              : allMoves;
            const pageCount = Math.max(1, Math.ceil(matched.length / 50));
            const curPage = Math.min(catalogPage, pageCount - 1);
            const slice = matched.slice(curPage * 50, (curPage + 1) * 50);
            return (
              <>
                <div className="flex items-center justify-between text-[10px] text-base-content/60">
                  <span>// Global Skills Registry: {matched.length} entries</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={curPage <= 0}
                      onClick={() => setCatalogPage((p) => Math.max(0, p - 1))}
                      className="border border-base-300 bg-base-100 px-2 py-0.5 disabled:opacity-35"
                    >
                      Prev
                    </button>
                    <span>
                      {curPage + 1}/{pageCount}
                    </span>
                    <button
                      type="button"
                      disabled={curPage >= pageCount - 1}
                      onClick={() => setCatalogPage((p) => Math.min(pageCount - 1, p + 1))}
                      className="border border-base-300 bg-base-100 px-2 py-0.5 disabled:opacity-35"
                    >
                      Next
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto border border-base-300 bg-base-100">
                  <table className="w-full text-left text-[10px]">
                    <thead>
                      <tr className="border-b border-base-300 bg-base-200/70 text-base-content/60">
                        <th className="px-2 py-1">SKILL</th>
                        <th className="px-2 py-1">TYPE</th>
                        <th className="px-2 py-1">CAT</th>
                        <th className="px-2 py-1 text-right">PWR</th>
                        <th className="px-2 py-1 text-right">ACC</th>
                        <th className="px-2 py-1 text-right">PP</th>
                        <th className="px-2 py-1">EFFECT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-base-300/40">
                      {slice.map((m) => (
                        <tr key={m.name} className="hover:bg-base-200/50">
                          <td className="px-2 py-1 font-medium whitespace-nowrap">{formatPokemonName(m.name)}</td>
                          <td className="px-2 py-1"><VsTypeTag type={m.type} /></td>
                          <td className="px-2 py-1 uppercase text-base-content/70">{m.category.slice(0, 3)}</td>
                          <td className="px-2 py-1 text-right font-semibold">{m.power ?? '—'}</td>
                          <td className="px-2 py-1 text-right text-base-content/70">{m.accuracy ? `${m.accuracy}%` : '—'}</td>
                          <td className="px-2 py-1 text-right text-base-content/70">{m.pp}</td>
                          <td className="px-2 py-1 text-base-content/75">{m.effect}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()}
        </section>
      ) : viewMode === 'traits' ? (
        <section aria-label="All Abilities Catalog" className="flex-1 overflow-auto p-3 space-y-2">
          {!allAbilities ? (
            <div className="border border-base-300 bg-base-200/40 p-3 text-base-content/60">
              // Loading abilitiesStatic.json...
            </div>
          ) : (() => {
            const q = catalogSearch.trim().toLowerCase();
            const matched = q
              ? allAbilities.filter(
                  (a) => a.name.includes(q) || a.effect.toLowerCase().includes(q),
                )
              : allAbilities;
            const pageCount = Math.max(1, Math.ceil(matched.length / 50));
            const curPage = Math.min(catalogPage, pageCount - 1);
            const slice = matched.slice(curPage * 50, (curPage + 1) * 50);
            return (
              <>
                <div className="flex items-center justify-between text-[10px] text-base-content/60">
                  <span>// Global Traits / Abilities Registry: {matched.length} entries</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={curPage <= 0}
                      onClick={() => setCatalogPage((p) => Math.max(0, p - 1))}
                      className="border border-base-300 bg-base-100 px-2 py-0.5 disabled:opacity-35"
                    >
                      Prev
                    </button>
                    <span>
                      {curPage + 1}/{pageCount}
                    </span>
                    <button
                      type="button"
                      disabled={curPage >= pageCount - 1}
                      onClick={() => setCatalogPage((p) => Math.min(pageCount - 1, p + 1))}
                      className="border border-base-300 bg-base-100 px-2 py-0.5 disabled:opacity-35"
                    >
                      Next
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto border border-base-300 bg-base-100">
                  <table className="w-full text-left text-[10px]">
                    <thead>
                      <tr className="border-b border-base-300 bg-base-200/70 text-base-content/60">
                        <th className="px-2 py-1">ID</th>
                        <th className="px-2 py-1">TRAIT</th>
                        <th className="px-2 py-1">DESCRIPTION</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-base-300/40">
                      {slice.map((a) => (
                        <tr key={a.id} className="hover:bg-base-200/50">
                          <td className="px-2 py-1 text-base-content/50">{String(a.id).padStart(4, '0')}</td>
                          <td className="px-2 py-1 font-medium whitespace-nowrap">{formatPokemonName(a.name)}</td>
                          <td className="px-2 py-1 text-base-content/75">{a.effect}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()}
        </section>
      ) : viewMode === 'items' ? (
        <section aria-label="Items Natures and Berries" className="flex-1 overflow-auto p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center border border-base-300 bg-base-100 text-[10px]">
              {(
                [
                  { id: 'items', label: `Items (${allItems?.length ?? '...'})` },
                  { id: 'natures', label: `Natures (${allNatures?.length ?? '...'})` },
                  { id: 'berries', label: `Berries (${allBerries?.length ?? '...'})` },
                ] as const
              ).map((sub, idx) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => {
                    setItemSubTab(sub.id);
                    setCatalogPage(0);
                  }}
                  className={`px-2 py-0.5 ${idx > 0 ? 'border-l border-base-300' : ''} ${
                    itemSubTab === sub.id ? 'bg-primary/15 text-base-content font-semibold' : 'text-base-content/60'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          </div>

          {itemSubTab === 'items' && allItems && (() => {
            const q = catalogSearch.trim().toLowerCase();
            const matched = q
              ? allItems.filter(
                  (it) => it.name.includes(q) || it.category.includes(q) || it.effect.toLowerCase().includes(q),
                )
              : allItems;
            const pageCount = Math.max(1, Math.ceil(matched.length / 50));
            const curPage = Math.min(catalogPage, pageCount - 1);
            const slice = matched.slice(curPage * 50, (curPage + 1) * 50);
            return (
              <>
                <div className="flex items-center justify-between text-[10px] text-base-content/60">
                  <span>// Items Registry: {matched.length} entries</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={curPage <= 0}
                      onClick={() => setCatalogPage((p) => Math.max(0, p - 1))}
                      className="border border-base-300 bg-base-100 px-2 py-0.5 disabled:opacity-35"
                    >
                      Prev
                    </button>
                    <span>
                      {curPage + 1}/{pageCount}
                    </span>
                    <button
                      type="button"
                      disabled={curPage >= pageCount - 1}
                      onClick={() => setCatalogPage((p) => Math.min(pageCount - 1, p + 1))}
                      className="border border-base-300 bg-base-100 px-2 py-0.5 disabled:opacity-35"
                    >
                      Next
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto border border-base-300 bg-base-100">
                  <table className="w-full text-left text-[10px]">
                    <thead>
                      <tr className="border-b border-base-300 bg-base-200/70 text-base-content/60">
                        <th className="px-2 py-1">ID</th>
                        <th className="px-2 py-1">ITEM</th>
                        <th className="px-2 py-1">CATEGORY</th>
                        <th className="px-2 py-1 text-right">COST</th>
                        <th className="px-2 py-1">EFFECT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-base-300/40">
                      {slice.map((it) => (
                        <tr key={it.id} className="hover:bg-base-200/50">
                          <td className="px-2 py-1 text-base-content/50">{String(it.id).padStart(4, '0')}</td>
                          <td className="px-2 py-1 font-medium whitespace-nowrap">{formatPokemonName(it.name)}</td>
                          <td className="px-2 py-1 text-base-content/65 whitespace-nowrap">{it.category}</td>
                          <td className="px-2 py-1 text-right">{it.cost}</td>
                          <td className="px-2 py-1 text-base-content/75">{it.effect}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()}

          {itemSubTab === 'natures' && allNatures && (
            <div className="overflow-x-auto border border-base-300 bg-base-100">
              <table className="w-full text-left text-[10px]">
                <thead>
                  <tr className="border-b border-base-300 bg-base-200/70 text-base-content/60">
                    <th className="px-2 py-1">NATURE</th>
                    <th className="px-2 py-1">+10% STAT</th>
                    <th className="px-2 py-1">-10% STAT</th>
                    <th className="px-2 py-1">LIKES FLAVOR</th>
                    <th className="px-2 py-1">HATES FLAVOR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-base-300/40">
                  {allNatures.map((nt) => (
                    <tr key={nt.id} className="hover:bg-base-200/50">
                      <td className="px-2 py-1 font-medium">{formatPokemonName(nt.name)}</td>
                      <td className="px-2 py-1 text-success">{nt.increasedStat ?? '—'}</td>
                      <td className="px-2 py-1 text-warning">{nt.decreasedStat ?? '—'}</td>
                      <td className="px-2 py-1 text-base-content/70">{nt.likesFlavor ?? '—'}</td>
                      <td className="px-2 py-1 text-base-content/70">{nt.hatesFlavor ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {itemSubTab === 'berries' && allBerries && (
            <div className="overflow-x-auto border border-base-300 bg-base-100">
              <table className="w-full text-left text-[10px]">
                <thead>
                  <tr className="border-b border-base-300 bg-base-200/70 text-base-content/60">
                    <th className="px-2 py-1">BERRY</th>
                    <th className="px-2 py-1 text-right">GROWTH (h)</th>
                    <th className="px-2 py-1 text-right">MAX HARVEST</th>
                    <th className="px-2 py-1 text-right">SIZE (mm)</th>
                    <th className="px-2 py-1">NATURAL GIFT</th>
                    <th className="px-2 py-1 text-right">PWR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-base-300/40">
                  {allBerries.map((br) => (
                    <tr key={br.id} className="hover:bg-base-200/50">
                      <td className="px-2 py-1 font-medium">{formatPokemonName(br.name)}</td>
                      <td className="px-2 py-1 text-right">{br.growthTime}</td>
                      <td className="px-2 py-1 text-right">{br.maxHarvest}</td>
                      <td className="px-2 py-1 text-right">{br.sizeMm}</td>
                      <td className="px-2 py-1"><VsTypeTag type={br.naturalGiftType} /></td>
                      <td className="px-2 py-1 text-right font-semibold">{br.naturalGiftPower}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : viewMode === 'matrix' ? (
        <section aria-label="18x18 Type Interaction Matrix" className="flex-1 overflow-auto p-3 space-y-3">
          {/* Interactive Dual-Type Calculator */}
          <div className="border border-base-300 bg-base-200/35 p-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base-content/60">// MatchupEval(</span>
              <label className="flex items-center gap-1">
                <span className="text-info/80">atk:</span>
                <select
                  aria-label="Attacking Type"
                  value={matrixAtk}
                  onChange={(e) => setMatrixAtk(e.target.value as PokemonType)}
                  className="border border-base-300 bg-base-100 px-1.5 py-0.5 text-[11px] outline-none"
                >
                  {ALL_POKEMON_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <span className="text-base-content/50">-&gt;</span>
              <label className="flex items-center gap-1">
                <span className="text-info/80">def1:</span>
                <select
                  aria-label="Primary Defending Type"
                  value={matrixDef1}
                  onChange={(e) => setMatrixDef1(e.target.value as PokemonType)}
                  className="border border-base-300 bg-base-100 px-1.5 py-0.5 text-[11px] outline-none"
                >
                  {ALL_POKEMON_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1">
                <span className="text-info/80">def2:</span>
                <select
                  aria-label="Secondary Defending Type"
                  value={matrixDef2}
                  onChange={(e) => setMatrixDef2(e.target.value as PokemonType | 'none')}
                  className="border border-base-300 bg-base-100 px-1.5 py-0.5 text-[11px] outline-none"
                >
                  <option value="none">(none)</option>
                  {ALL_POKEMON_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <span className="text-base-content/60">)</span>
            </div>

            <div className="flex items-center gap-2 border border-base-300 bg-base-100 px-2.5 py-1">
              <span className="text-base-content/60">result =</span>
              <span
                className={`font-bold ${
                  matrixCalcMult >= 2
                    ? 'text-success'
                    : matrixCalcMult === 0
                      ? 'text-error'
                      : matrixCalcMult < 1
                        ? 'text-warning'
                        : 'text-base-content'
                }`}
              >
                {matrixCalcMult}x
              </span>
              <span className="text-[10px] text-base-content/50">
                {matrixCalcMult >= 4
                  ? '// 4x critical'
                  : matrixCalcMult >= 2
                    ? '// super effective'
                    : matrixCalcMult === 0
                      ? '// immune'
                      : matrixCalcMult < 1
                        ? '// resisted'
                        : '// neutral'}
              </span>
            </div>
          </div>

          {/* 18x18 Matrix Grid */}
          <div className="border border-base-300 bg-base-100 overflow-x-auto">
            <table className="w-full border-collapse text-center text-[10px]">
              <thead>
                <tr className="bg-base-200/80 border-b border-base-300">
                  <th className="border-r border-base-300 px-2 py-1 text-left text-base-content/60">
                    ATK \ DEF
                  </th>
                  {ALL_POKEMON_TYPES.map((def) => (
                    <th
                      key={def}
                      className={`border-r border-base-300/60 px-1 py-1 font-semibold ${
                        def === matrixDef1 || def === matrixDef2 ? 'bg-primary/15 text-base-content' : 'text-base-content/70'
                      }`}
                      title={def}
                    >
                      {shortTypeCode(def)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ALL_POKEMON_TYPES.map((atk) => (
                  <tr
                    key={atk}
                    className={`border-b border-base-300/50 ${
                      atk === matrixAtk ? 'bg-primary/10' : 'hover:bg-base-200/40'
                    }`}
                  >
                    <td
                      className={`border-r border-base-300 px-2 py-1 text-left font-semibold ${
                        atk === matrixAtk ? 'text-info' : 'text-base-content/80'
                      }`}
                    >
                      {shortTypeCode(atk)}
                    </td>
                    {ALL_POKEMON_TYPES.map((def) => {
                      const mult = getTypeMultiplier(atk, [def]);
                      const isSelectedCell = atk === matrixAtk && (def === matrixDef1 || def === matrixDef2);
                      return (
                        <td
                          key={def}
                          onClick={() => {
                            setMatrixAtk(atk);
                            setMatrixDef1(def);
                            setMatrixDef2('none');
                          }}
                          title={`${atk} -> ${def}: ${mult}x`}
                          className={`cursor-pointer border-r border-base-300/40 px-1 py-1 transition-colors ${
                            isSelectedCell ? 'ring-1 ring-inset ring-info font-bold' : ''
                          } ${
                            mult === 2
                              ? 'bg-success/15 text-success font-semibold'
                              : mult === 0.5
                                ? 'bg-warning/10 text-warning/85'
                                : mult === 0
                                  ? 'bg-error/15 text-error/85'
                                  : 'text-base-content/30'
                          }`}
                        >
                          {fmtUi(mult === 2 ? '2' : mult === 0.5 ? '½' : mult === 0 ? '0' : '·')}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        /* Mode 1: Split IDE Symbol List + Watch Inspector */
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Left: Code-style Symbol List (Only ID + Name + Attributes) */}
          <section
            aria-label="Entity Symbol Table"
            className={`flex flex-col border-r border-base-300 bg-base-100 min-h-0 ${
              selectedId !== null
                ? compact
                  ? 'hidden'
                  : 'hidden md:flex md:w-[370px] shrink-0'
                : 'flex-1'
            }`}
          >
            <div className="shrink-0 border-b border-base-300 bg-base-200/60 px-3 py-1 text-[10px] text-base-content/50 flex justify-between">
              <span>LN   | SYMBOL               // ATTRIBUTES</span>
              <span>
                {safePage + 1}/{totalPages}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto">
              {pageItems.length === 0 ? (
                <div className="p-4 text-center text-base-content/50">
                  // 0 symbols matched &quot;{query}&quot;
                </div>
              ) : (
                pageItems.map((item) => {
                  const isSelected = item.id === selectedId;
                  const itemRarity = classifyPokemonRarity(item.id, item.bst);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectPokemon(item.id)}
                      className={`w-full text-left px-2 py-0.5 flex items-center justify-between gap-2 border-b border-base-300/30 transition-colors hover:bg-base-200/70 ${
                        isSelected ? 'bg-primary/15 text-base-content' : 'text-base-content/85'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-10 shrink-0 text-right text-base-content/40 select-none">
                          {String(item.id).padStart(4, '0')}
                        </span>
                        <span className="text-base-content/25">|</span>
                        <span className="text-info/80 shrink-0">record</span>
                        <span className="truncate font-medium">{formatPokemonName(item.name)}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 text-base-content/60">
                        <RarityBadge rarity={itemRarity} compact />
                        <span className="text-success/60">//</span>
                        {item.types.length > 0 ? (
                          item.types.map((t) => <VsTypeTag key={t} type={t} />)
                        ) : (
                          <span className="text-[10px] text-base-content/40">...</span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Subtle VS Pagination Bar */}
            <div className="shrink-0 border-t border-base-300 bg-base-200/60 px-2 py-1 flex items-center justify-between text-[10px] text-base-content/70">
              <button
                type="button"
                disabled={safePage <= 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="border border-base-300 bg-base-100 px-2 py-0.5 disabled:opacity-35 hover:bg-base-300/50"
              >
                Prev
              </button>
              <span>{filteredList.length} items</span>
              <button
                type="button"
                disabled={safePage >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                className="border border-base-300 bg-base-100 px-2 py-0.5 disabled:opacity-35 hover:bg-base-300/50"
              >
                Next
              </button>
            </div>
          </section>

          {/* Right: Debugger Watch & Struct Inspector (Full Data on Click) */}
          {selectedId !== null && (
            <section
              aria-label="Entity Watch Inspector"
              className="flex-1 min-w-0 overflow-y-auto bg-base-100 p-3"
            >
              <div className={compact ? 'mb-2 flex flex-wrap items-center justify-between gap-1.5' : 'mb-2 flex flex-wrap items-center justify-between gap-1.5 md:hidden'}>
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="border border-base-300 bg-base-200 px-2 py-0.5 text-[11px]"
                >
                  &larr; Back to Symbols
                </button>
                {liveTarget && selectedId !== liveTarget.dexId && (
                  <button
                    type="button"
                    onClick={handleJumpToLive}
                    className="border border-warning/70 bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning"
                  >
                    {fmtUi(`← Quay lại Live (${formatPokemonName(liveTarget.name)})`)}
                  </button>
                )}
              </div>

              {detailLoading && !detail ? (
                <div className="border border-base-300 bg-base-200/40 p-3 text-base-content/70">
                  // Evaluating Watch expression for {formatDexId(selectedId)}...
                </div>
              ) : detail ? (
                <div className="space-y-3 max-w-4xl">
                  {/* Live Battle Counter & Team Recommendation Advisor */}
                  {(() => {
                    const isLiveMatch = liveTarget?.dexId === detail.id;
                    const targetTypes = isLiveMatch ? liveTarget.types : detail.types;
                    const targetSpe = isLiveMatch
                      ? liveTarget.spe
                      : (detail.stats.find((s) => s.shortName.trim() === 'SPE')?.value ?? 60);
                    const targetAbility = isLiveMatch ? liveTarget.ability : undefined;
                    const defChart = computeDefensiveTypeEffectiveness(targetTypes as PokemonType[]);
                    const abImmune = targetAbility ? (ABILITY_CATALOG[targetAbility]?.immuneTypes ?? []) : [];
                    const weakEntries = [
                      ...defChart.weak4x.filter((t) => !abImmune.includes(t)).map((t) => `${t.toUpperCase()} x4`),
                      ...defChart.weak2x.filter((t) => !abImmune.includes(t)).map((t) => `${t.toUpperCase()} x2`),
                    ];
                    const resistEntries = [
                      ...abImmune.map((t) => `${t.toUpperCase()} x0(Trait)`),
                      ...defChart.immune.filter((t) => !abImmune.includes(t)).map((t) => `${t.toUpperCase()} x0`),
                      ...defChart.resistQuarter.filter((t) => !abImmune.includes(t)).map((t) => `${t.toUpperCase()} x0.25`),
                      ...defChart.resistHalf.filter((t) => !abImmune.includes(t)).map((t) => `${t.toUpperCase()} x0.5`),
                    ];
                    const ranked = recommendPartyCounters(party, {
                      types: targetTypes,
                      spe: targetSpe,
                      ability: targetAbility,
                    });
                    const bestPick = ranked[0];

                    return (
                      <div
                        className={`border p-2.5 space-y-1.5 text-[10px] ${
                          isLiveMatch ? 'border-warning/60 bg-warning/10' : 'border-info/40 bg-info/5'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1 border-b border-base-300 pb-1">
                          <span className={`font-semibold ${isLiveMatch ? 'text-warning' : 'text-info'}`}>
                            {isLiveMatch
                              ? `// LIVE ${liveTarget.mode.toUpperCase()} COUNTER ADVISOR — ${formatPokemonName(detail.name)} Lv.${liveTarget.level}`
                              : `// COUNTER ADVISOR — ${formatPokemonName(detail.name)}`}
                          </span>
                          {targetAbility && (
                            <span className="text-success font-semibold">
                              Trait: {formatAbilityName(targetAbility)}
                              {abImmune.length > 0 ? ` (Miễn nhiễm: ${abImmune.join(', ').toUpperCase()})` : ''}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-x-3 gap-y-1">
                          <div>
                            <span className="text-success font-semibold">Nên dùng (Khắc hệ): </span>
                            {weakEntries.length > 0 ? weakEntries.join(', ') : 'Không có điểm yếu x2'}
                          </div>
                          <div>
                            <span className="text-error/80 font-semibold">Tránh dùng: </span>
                            {resistEntries.length > 0 ? resistEntries.slice(0, 6).join(', ') : 'Không'}
                          </div>
                        </div>

                        {bestPick ? (
                          <div className="border-t border-base-300/70 pt-1.5 space-y-1">
                            <div className="font-semibold text-info">
                              {fmtUi(
                                `★ Gợi ý hợp nhất trong đội (#1): ${bestPick.mon.name.toUpperCase()} (Lv.${bestPick.mon.level})${
                                  bestPick.bestMove
                                    ? ` — Dùng ${formatPokemonName(bestPick.bestMove.name)} [${bestPick.bestMove.type.toUpperCase()} x${bestPick.bestMoveMult}]`
                                    : ''
                                } | ${bestPick.faster ? 'Nhanh hơn ✓' : 'Chậm hơn'} | Chịu dmg: x${bestPick.incomingMaxMult}`,
                              )}
                            </div>
                            {ranked.length > 1 && (
                              <div className="text-base-content/70 flex flex-wrap gap-x-2 gap-y-0.5">
                                <span>Dự bị:</span>
                                {ranked.slice(1, 3).map((alt, i) => (
                                  <span key={alt.mon.uid}>
                                    #{i + 2} {alt.mon.name.toUpperCase()} (
                                    {alt.bestMove ? `${formatPokemonName(alt.bestMove.name)} x${alt.bestMoveMult}` : '—'})
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="text-base-content/55">
                            // Chưa có Pokémon còn sống trong đội hình để so sánh.
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  {/* Watch Header */}
                  <div className="border border-base-300 bg-base-200/35 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5 mb-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-info/80">struct</span>
                        <span className="font-semibold text-base-content">
                          {formatPokemonName(detail.name)}
                        </span>
                        {detailRarity && <RarityBadge rarity={detailRarity} />}
                        <span className="text-base-content/50">
                          ({formatDexId(detail.id)}) // {detail.genus}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {detail.types.map((t) => (
                          <VsTypeTag key={t} type={t} />
                        ))}
                        <button
                          type="button"
                          onClick={() => setShowAsciiBuffer((v) => !v)}
                          className="border border-base-300 bg-base-100 px-1.5 py-0.5 text-[10px] text-base-content/70 hover:bg-base-300/60"
                        >
                          {showAsciiBuffer ? 'Hide Buffer' : 'Show Buffer'}
                        </button>
                        {detail.cryUrl && (
                          <button
                            type="button"
                            onClick={handlePlayCry}
                            className="border border-base-300 bg-base-100 px-1.5 py-0.5 text-[10px] text-base-content/70 hover:bg-base-300/60"
                          >
                            Audio.Test()
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-[auto_1fr] gap-3 items-start">
                      {showAsciiBuffer && (
                        <PokemonAsciiAvatar
                          dexId={detail.id}
                          name={detail.name}
                          spriteUrl={detail.spriteUrl}
                          ascii={asciiPortrait ?? getFallbackAsciiPortrait(detail.id, detail.name)}
                          preClassName="overflow-x-auto border border-base-300 bg-base-200/50 p-2 text-[9px] leading-[1.05] text-base-content/70"
                        />
                      )}

                      {/* Watch Key-Value Properties */}
                      <div className="space-y-1.5 text-[11px]">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          <div className="border border-base-300/70 bg-base-200/25 px-2 py-1">
                            <div className="text-[10px] text-base-content/50">height_m</div>
                            <div className="font-semibold">{detail.heightMeters}</div>
                          </div>
                          <div className="border border-base-300/70 bg-base-200/25 px-2 py-1">
                            <div className="text-[10px] text-base-content/50">weight_kg</div>
                            <div className="font-semibold">{detail.weightKg}</div>
                          </div>
                          <div className="border border-base-300/70 bg-base-200/25 px-2 py-1">
                            <div className="text-[10px] text-base-content/50">base_exp</div>
                            <div className="font-semibold">{detail.baseExperience}</div>
                          </div>
                          <div className="border border-base-300/70 bg-base-200/25 px-2 py-1">
                            <div className="text-[10px] text-base-content/50">rarity</div>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              {detailRarity && <RarityBadge rarity={detailRarity} compact />}
                              {detailRarity && (
                                <span className="text-[10px] text-base-content/60">
                                  x{RARITY_CONFIG[detailRarity].rewardMultiplier}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="border border-base-300/70 bg-base-200/25 px-2.5 py-1.5 text-base-content/80 leading-relaxed">
                          <span className="text-success/70">/// &lt;summary&gt; </span>
                          {detail.flavorText}
                          <span className="text-success/70"> &lt;/summary&gt;</span>
                        </div>

                        <div className="border border-base-300/70 bg-base-200/25 px-2.5 py-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="text-base-content/50">traits:</span>
                          {detail.abilities.map((ab) => (
                            <span
                              key={ab.name}
                              className="border border-base-300 bg-base-100 px-1.5 py-0 text-[10px] text-base-content/85"
                            >
                              {formatPokemonName(ab.name)}
                              {ab.isHidden ? ' /* hidden */' : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Profiler Counters (Base Stats) */}
                  <div className="border border-base-300 bg-base-200/30 p-2.5">
                    <div className="flex items-center justify-between border-b border-base-300 pb-1 mb-1.5 text-base-content/75">
                      <span>// Telemetry Counters (BaseStats)</span>
                      <span>Sum = {statTotal}</span>
                    </div>
                    <div className="space-y-0.5">
                      {detail.stats.map((s) => (
                        <div key={s.name} className="flex items-center gap-2 text-[11px]">
                          <span className="w-8 text-base-content/60">{s.shortName}</span>
                          <span className="w-8 text-right font-semibold">{s.value}</span>
                          <span className="text-info/70 tracking-tighter">
                            |{fmtUi(buildAsciiBar(s.value))}|
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Recommended Build Guide (Role, Stats, Nature, Trait, Held Items, 4-Move Set) */}
                  {(() => {
                    const guide = recommendPokemonBuild(detail);
                    return (
                      <div className="border border-success/45 bg-success/5 p-2.5 space-y-2 text-[10px]">
                        <div className="flex flex-wrap items-center justify-between gap-1 border-b border-base-300 pb-1">
                          <span className="font-semibold text-success">
                            // RECOMMENDED BUILD GUIDE — {formatPokemonName(detail.name)}
                          </span>
                          <span className="border border-info/50 bg-info/10 px-1.5 py-0 text-[9px] font-semibold text-info">
                            Role: {guide.role}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="border border-base-300/70 bg-base-100/70 px-2 py-1.5 space-y-0.5">
                            <div className="text-base-content/55">Chỉ số ưu tiên & Vitamin:</div>
                            <div className="font-semibold text-base-content">
                              {guide.priorityStats.join(' > ')}
                            </div>
                            <div className="text-[9px] text-info">
                              Vitamin: {guide.vitamins.join(', ')}
                            </div>
                          </div>

                          <div className="border border-base-300/70 bg-base-100/70 px-2 py-1.5 space-y-0.5">
                            <div className="text-base-content/55">Nature khuyên dùng:</div>
                            <div className="font-semibold text-info">
                              {guide.natures.join(' / ')}
                            </div>
                          </div>
                        </div>

                        {guide.bestTrait && (
                          <div className="border border-base-300/70 bg-base-100/70 px-2 py-1.5">
                            <span className="text-base-content/55">Trait tốt nhất: </span>
                            <span className="font-semibold text-success">
                              {guide.bestTrait.name}
                              {guide.bestTrait.isHidden ? ' (Hidden)' : ''}
                            </span>
                            <span className="text-base-content/75"> — {guide.bestTrait.description}</span>
                          </div>
                        )}

                        {guide.heldItems.length > 0 && (
                          <div className="border border-base-300/70 bg-base-100/70 px-2 py-1.5 space-y-1">
                            <div className="text-base-content/55">Held Item đề xuất:</div>
                            <div className="flex flex-wrap gap-1.5">
                              {guide.heldItems.map((it) => (
                                <span
                                  key={it.key}
                                  title={it.description}
                                  className="border border-warning/50 bg-warning/10 px-1.5 py-0.5 text-[9px] font-semibold text-warning"
                                >
                                  {it.name}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {guide.moveset.length > 0 && (
                          <div className="border border-base-300/70 bg-base-100/70 px-2 py-1.5 space-y-1">
                            <div className="text-base-content/55">Bộ 4 Skill tối ưu:</div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                              {guide.moveset.map((mv, idx) => (
                                <div
                                  key={`${mv.name}-${idx}`}
                                  className="border border-base-300 bg-base-200/40 px-2 py-1 flex items-center justify-between gap-1"
                                >
                                  <div>
                                    <span className="font-semibold text-base-content">
                                      #{idx + 1} {formatPokemonName(mv.name)}
                                    </span>{' '}
                                    <span className="text-[9px] text-info">[{mv.type.toUpperCase()}]</span>
                                    <div className="text-[9px] text-base-content/60">
                                      {fmtUi(`${mv.category.toUpperCase()} · PWR ${mv.power ?? '—'} · ACC ${mv.accuracy ?? '—'}% (${mv.learnNote})`)}
                                    </div>
                                  </div>
                                  <span
                                    className={`border px-1 py-0 text-[8px] font-bold uppercase ${
                                      mv.roleTag === 'STAB'
                                        ? 'border-success/60 bg-success/15 text-success'
                                        : 'border-info/60 bg-info/15 text-info'
                                    }`}
                                  >
                                    {mv.roleTag}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Modifiers & Inheritance Graph */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {typeEffectiveness && (
                      <div className="border border-base-300 bg-base-200/30 p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between border-b border-base-300 pb-1 text-base-content/75">
                          <span>// Damage Multipliers (DefenseMatrix)</span>
                          <button
                            type="button"
                            onClick={() => {
                              setMatrixDef1(detail.types[0] ?? 'normal');
                              setMatrixDef2(detail.types[1] ?? 'none');
                              setViewMode('matrix');
                            }}
                            className="text-[10px] text-info hover:underline"
                          >
                            Open 18x18 &rarr;
                          </button>
                        </div>
                        {typeEffectiveness.weak4x.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="w-16 text-error/85">mul_4.0x:</span>
                            {typeEffectiveness.weak4x.map((t) => (
                              <VsTypeTag key={t} type={t} />
                            ))}
                          </div>
                        )}
                        {typeEffectiveness.weak2x.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="w-16 text-warning/85">mul_2.0x:</span>
                            {typeEffectiveness.weak2x.map((t) => (
                              <VsTypeTag key={t} type={t} />
                            ))}
                          </div>
                        )}
                        {typeEffectiveness.resistHalf.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="w-16 text-success/80">mul_0.5x:</span>
                            {typeEffectiveness.resistHalf.map((t) => (
                              <VsTypeTag key={t} type={t} />
                            ))}
                          </div>
                        )}
                        {typeEffectiveness.resistQuarter.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="w-16 text-success/90">mul_0.25:</span>
                            {typeEffectiveness.resistQuarter.map((t) => (
                              <VsTypeTag key={t} type={t} />
                            ))}
                          </div>
                        )}
                        {typeEffectiveness.immune.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="w-16 text-base-content/50">mul_0.0x:</span>
                            {typeEffectiveness.immune.map((t) => (
                              <VsTypeTag key={t} type={t} />
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="border border-base-300 bg-base-200/30 p-2.5 space-y-1.5">
                      <div className="border-b border-base-300 pb-1 text-base-content/75">
                        // Inheritance Chain (Transitions)
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {detail.evolutions.map((evo, idx) => (
                          <div key={`${evo.id}-${idx}`} className="flex items-center gap-1.5">
                            {idx > 0 && (
                              <span className="text-base-content/45">
                                --[{evo.trigger ?? 'next'}]-&gt;
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleSelectPokemon(evo.id)}
                              className={`border px-1.5 py-0.5 hover:bg-base-300/60 ${
                                evo.id === detail.id
                                  ? 'border-info/70 bg-info/10 text-base-content font-semibold'
                                  : 'border-base-300 bg-base-100 text-base-content/80'
                              }`}
                            >
                              {formatDexId(evo.id)} {formatPokemonName(evo.name)}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Skill / Moveset Table + Selected Skill Interaction */}
                  <div className="border border-base-300 bg-base-200/30 p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1">
                      <span className="text-base-content/75">
                        // Skills &amp; Methods ({filteredMoves.length}/{detail.moves.length}) — click row to inspect
                      </span>
                      <div className="flex items-center gap-1 text-[10px]">
                        {(['all', 'damage', 'status'] as const).map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setSkillFilter(f)}
                            className={`border px-1.5 py-0 ${
                              skillFilter === f
                                ? 'border-info/70 bg-info/10 text-base-content font-semibold'
                                : 'border-base-300 bg-base-100 text-base-content/60'
                            }`}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Selected Skill Detail + Offensive Matchup */}
                    {selectedSkill && (
                      <div className="border border-info/40 bg-base-100 p-2 space-y-1.5 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-info font-semibold">
                              {formatPokemonName(selectedSkill.name)}()
                            </span>
                            {selectedSkill.type && <VsTypeTag type={selectedSkill.type} />}
                            <span className="text-base-content/60 text-[10px]">
                              [{selectedSkill.category ?? 'status'}]
                            </span>
                            {selectedSkill.type && detail.types.includes(selectedSkill.type) && selectedSkill.power && (
                              <span className="border border-success/50 bg-success/10 px-1 text-[10px] text-success">
                                STAB x1.5 = {Math.round(selectedSkill.power * 1.5)}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-base-content/60">
                            PWR: {selectedSkill.power ?? '—'} | ACC: {selectedSkill.accuracy ?? '—'}% | PP: {selectedSkill.pp ?? '—'}
                          </span>
                        </div>
                        <div className="text-base-content/80">
                          <span className="text-success/70">// </span>
                          {selectedSkill.effect ?? 'No effect details.'}
                        </div>
                        {selectedSkillCoverage && selectedSkill.category !== 'status' && (
                          <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-base-300/60 text-[10px]">
                            {selectedSkillCoverage.super2x.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-success">2x vs:</span>
                                {selectedSkillCoverage.super2x.map((t) => (
                                  <VsTypeTag key={t} type={t} />
                                ))}
                              </div>
                            )}
                            {selectedSkillCoverage.notVery05x.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-warning">0.5x vs:</span>
                                {selectedSkillCoverage.notVery05x.map((t) => (
                                  <VsTypeTag key={t} type={t} />
                                ))}
                              </div>
                            )}
                            {selectedSkillCoverage.immune0x.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-error">0x vs:</span>
                                {selectedSkillCoverage.immune0x.map((t) => (
                                  <VsTypeTag key={t} type={t} />
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Skill Table */}
                    <div className="overflow-x-auto border border-base-300 bg-base-100">
                      <table className="w-full text-left text-[10px]">
                        <thead>
                          <tr className="border-b border-base-300 bg-base-200/70 text-base-content/60">
                            <th className="px-2 py-1">SRC</th>
                            <th className="px-2 py-1">METHOD</th>
                            <th className="px-2 py-1">TYPE</th>
                            <th className="px-2 py-1">CAT</th>
                            <th className="px-2 py-1 text-right">PWR</th>
                            <th className="px-2 py-1 text-right">ACC</th>
                            <th className="px-2 py-1 text-right">PP</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-base-300/40">
                          {filteredMoves.map((m) => {
                            const isChosen = selectedSkill?.name === m.name && selectedSkill?.level === m.level;
                            const isStab = Boolean(m.type && detail.types.includes(m.type) && m.power);
                            return (
                              <tr
                                key={`${m.name}-${m.level}`}
                                onClick={() => setSelectedSkill(m)}
                                className={`cursor-pointer ${
                                  isChosen ? 'bg-primary/15 text-base-content' : 'hover:bg-base-200/60'
                                }`}
                              >
                                <td className="px-2 py-1 text-base-content/50">
                                  {m.level > 0 ? `lv:${m.level}` : m.learnMethod}
                                </td>
                                <td className="px-2 py-1 font-medium">
                                  {formatPokemonName(m.name)}
                                  {isStab && <span className="ml-1 text-[9px] text-success">*</span>}
                                </td>
                                <td className="px-2 py-1">{m.type ? <VsTypeTag type={m.type} /> : '—'}</td>
                                <td className="px-2 py-1 text-base-content/70 uppercase">
                                  {m.category ? m.category.slice(0, 3) : '—'}
                                </td>
                                <td className="px-2 py-1 text-right font-semibold">
                                  {m.power ?? '—'}
                                </td>
                                <td className="px-2 py-1 text-right text-base-content/70">
                                  {m.accuracy ? `${m.accuracy}%` : '—'}
                                </td>
                                <td className="px-2 py-1 text-right text-base-content/70">{m.pp ?? '—'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : null}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
