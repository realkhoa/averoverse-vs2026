/**
 * @file src/pokemon/Pokedex.tsx
 * @brief ASCII Terminal Pokédex component inside the Pokemon folder.
 * @details Displays a clean ASCII list showing only Pokémon ID, Name, and Types,
 *          and reveals full Pokédex data (ASCII sprite portrait, base stats, abilities,
 *          defensive type chart, evolution chain, moves, and flavor text) upon selection.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getQueryParam, setQueryParams } from '../utils/urlState';
import {
  ALL_POKEMON_TYPES,
  computeDefensiveTypeEffectiveness,
  fetchPokedexDirectory,
  fetchPokemonDetail,
  fetchPokemonTypes,
  filterPokedexList,
  formatDexId,
  formatPokemonName,
  getFallbackAsciiPortrait,
  renderSpriteToAscii,
  STARTER_POKEDEX_LIST,
  type PokemonDetail,
  type PokemonSummary,
  type PokemonType,
} from './pokedexData';

const PAGE_SIZE = 30;

const TYPE_COLOR_CLASS: Record<PokemonType, string> = {
  normal: 'text-zinc-300 border-zinc-500/60',
  fire: 'text-orange-400 border-orange-500/60',
  water: 'text-sky-400 border-sky-500/60',
  grass: 'text-emerald-400 border-emerald-500/60',
  electric: 'text-yellow-300 border-yellow-400/60',
  ice: 'text-cyan-300 border-cyan-400/60',
  fighting: 'text-red-400 border-red-500/60',
  poison: 'text-purple-400 border-purple-500/60',
  ground: 'text-amber-400 border-amber-500/60',
  flying: 'text-indigo-300 border-indigo-400/60',
  psychic: 'text-pink-400 border-pink-500/60',
  bug: 'text-lime-400 border-lime-500/60',
  rock: 'text-stone-300 border-stone-500/60',
  ghost: 'text-violet-400 border-violet-500/60',
  dragon: 'text-indigo-400 border-indigo-500/60',
  dark: 'text-neutral-300 border-neutral-500/60',
  steel: 'text-slate-300 border-slate-400/60',
  fairy: 'text-rose-300 border-rose-400/60',
};

/**
 * @brief Renders an ASCII progress bar string for a stat value (0..255).
 * @param value Stat numeric value.
 * @param max Maximum scale value (default 180 for visual balance).
 * @param width Character width of the bar.
 * @return ASCII bar string like `████████░░░░░░░░`.
 */
function buildAsciiBar(value: number, max = 180, width = 20): string {
  const filled = Math.max(0, Math.min(width, Math.round((value / max) * width)));
  return `${'█'.repeat(filled)}${'░'.repeat(width - filled)}`;
}

/**
 * @brief Renders an ASCII type badge like `[FIRE]`.
 * @param type PokemonType enum string.
 * @return Styled ASCII badge JSX element.
 */
function AsciiTypeBadge({ type }: { type: PokemonType }) {
  return (
    <span className={`inline-block border px-1 py-0 text-[10px] leading-tight uppercase ${TYPE_COLOR_CLASS[type]}`}>
      [{type}]
    </span>
  );
}

/**
 * @brief Main ASCII Pokédex workspace component.
 * @return Pokedex JSX element.
 */
export function Pokedex() {
  const [directory, setDirectory] = useState<PokemonSummary[]>(STARTER_POKEDEX_LIST);
  const [directoryLoaded, setDirectoryLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<PokemonType | 'all'>('all');
  const [page, setPage] = useState(0);

  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const raw = getQueryParam('poke');
    const parsed = raw ? Number(raw) : NaN;
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  });
  const [detail, setDetail] = useState<PokemonDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [asciiPortrait, setAsciiPortrait] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Hydrate full 1025-entry directory from PokeAPI on mount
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

  const filteredList = useMemo(
    () => filterPokedexList(directory, query, typeFilter),
    [directory, query, typeFilter],
  );

  const totalPages = Math.max(1, Math.ceil(filteredList.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = useMemo(
    () => filteredList.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE),
    [filteredList, safePage],
  );

  // Lazily hydrate types for visible page items whose types are still empty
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
    setSelectedId(id);
    setQueryParams({ poke: String(id) });
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedId(null);
    setDetail(null);
    setAsciiPortrait(null);
    setQueryParams({ poke: null });
  }, []);

  // Load full detail + ASCII portrait whenever selectedId changes
  useEffect(() => {
    if (selectedId === null) return;
    let active = true;
    setDetailLoading(true);
    setAsciiPortrait(null);

    void fetchPokemonDetail(selectedId).then(async (loaded) => {
      if (!active) return;
      setDetail(loaded);
      setDetailLoading(false);
      // Also backfill directory entry types if needed
      setDirectory((prev) =>
        prev.map((p) => (p.id === loaded.id && p.types.length === 0 ? { ...p, types: loaded.types } : p)),
      );
      const art = await renderSpriteToAscii(loaded.spriteUrl, 40);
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

  const statTotal = useMemo(
    () => (detail ? detail.stats.reduce((sum, s) => sum + s.value, 0) : 0),
    [detail],
  );

  const handlePlayCry = () => {
    if (!detail?.cryUrl) return;
    try {
      audioRef.current?.pause();
      const audio = new Audio(detail.cryUrl);
      audio.volume = 0.4;
      audioRef.current = audio;
      void audio.play();
    } catch {
      // Ignore audio playback errors
    }
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#141414] font-mono text-xs text-zinc-200 select-text">
      {/* ASCII Header */}
      <div className="shrink-0 border-b border-zinc-700/80 bg-[#1b1b1c] px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-emerald-400 font-bold tracking-wider">
              +==[ POKEDEX // ASCII TERMINAL v1.0 ]==+
            </span>
            <span className="text-[10px] text-zinc-400">
              [{directoryLoaded ? `${directory.length} ENTRIES` : `${directory.length} STARTER`}]
            </span>
          </div>
          <div className="flex items-center gap-2 text-[10px] text-zinc-400">
            <span>LIST: ID + NAME + TYPE</span>
            <span>|</span>
            <span>CLICK ROW FOR FULL DATA</span>
          </div>
        </div>

        {/* Search & Type Filter */}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 border border-zinc-700 bg-[#111] px-2 py-1">
            <span className="text-emerald-400">&gt;</span>
            <input
              type="text"
              aria-label="Search Pokemon by name or ID"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              placeholder="name or #id (e.g. pikachu, 25)..."
              className="w-52 bg-transparent text-xs text-zinc-100 outline-none placeholder:text-zinc-500"
            />
          </label>

          <select
            aria-label="Filter by Pokemon type"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as PokemonType | 'all');
              setPage(0);
            }}
            className="border border-zinc-700 bg-[#111] px-2 py-1 text-xs text-zinc-200 outline-none uppercase"
          >
            <option value="all">[TYPE: ALL]</option>
            {ALL_POKEMON_TYPES.map((t) => (
              <option key={t} value={t}>
                [{t.toUpperCase()}]
              </option>
            ))}
          </select>

          {selectedId !== null && (
            <button
              type="button"
              onClick={handleClearSelection}
              className="border border-zinc-600 bg-zinc-800/70 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
            >
              [X CLOSE DETAIL]
            </button>
          )}
        </div>
      </div>

      {/* Main Split Area: ASCII List (Name + Types only) + Full Detail Inspector */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left: Compact ASCII List (Only ID + Name + Attributes/Types) */}
        <section
          aria-label="Pokemon ASCII List"
          className={`flex flex-col border-r border-zinc-700/80 bg-[#141414] min-h-0 ${
            selectedId !== null ? 'hidden md:flex md:w-[380px] shrink-0' : 'flex-1'
          }`}
        >
          <div className="shrink-0 border-b border-zinc-800 bg-[#181819] px-3 py-1.5 text-[10px] text-zinc-400 flex justify-between">
            <span>+--- ID ---- NAME ---------------- TYPE(S) ---+</span>
            <span>
              PG {safePage + 1}/{totalPages}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/60">
            {pageItems.length === 0 ? (
              <div className="p-4 text-center text-zinc-500">
                +-- No Pokemon matched &quot;{query}&quot; --+
              </div>
            ) : (
              pageItems.map((item) => {
                const isSelected = item.id === selectedId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectPokemon(item.id)}
                    className={`w-full text-left px-3 py-1.5 flex items-center justify-between gap-2 transition-colors hover:bg-emerald-950/30 ${
                      isSelected ? 'bg-emerald-950/50 text-emerald-300' : 'text-zinc-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-emerald-400 shrink-0 w-3">
                        {isSelected ? '>' : ' '}
                      </span>
                      <span className="text-zinc-400 shrink-0">{formatDexId(item.id)}</span>
                      <span className="truncate font-semibold">{formatPokemonName(item.name)}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.types.length > 0 ? (
                        item.types.map((t) => <AsciiTypeBadge key={t} type={t} />)
                      ) : (
                        <span className="text-[10px] text-zinc-500">[...]</span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* ASCII Pagination */}
          <div className="shrink-0 border-t border-zinc-800 bg-[#181819] px-3 py-1.5 flex items-center justify-between text-[11px]">
            <button
              type="button"
              disabled={safePage <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="border border-zinc-700 px-2 py-0.5 disabled:opacity-40 hover:bg-zinc-800"
            >
              [&lt; PREV]
            </button>
            <span className="text-zinc-400 text-[10px]">
              {filteredList.length} POKEMON
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="border border-zinc-700 px-2 py-0.5 disabled:opacity-40 hover:bg-zinc-800"
            >
              [NEXT &gt;]
            </button>
          </div>
        </section>

        {/* Right: Full ASCII Pokédex Data Panel (shown when a Pokémon is clicked) */}
        {selectedId !== null && (
          <section
            aria-label="Pokemon Full Data"
            className="flex-1 min-w-0 overflow-y-auto bg-[#111112] p-4"
          >
            <div className="mb-3 flex items-center justify-between md:hidden">
              <button
                type="button"
                onClick={handleClearSelection}
                className="border border-zinc-600 px-2 py-1 text-[11px] text-emerald-300"
              >
                [&lt; BACK TO LIST]
              </button>
            </div>

            {detailLoading && !detail ? (
              <div className="border border-zinc-700 bg-[#161618] p-4 text-emerald-400">
                [ LOADING POKEDEX DATA FOR {formatDexId(selectedId)} ... ]
              </div>
            ) : detail ? (
              <div className="space-y-4 max-w-4xl">
                {/* Top Summary Box + ASCII Portrait */}
                <div className="border border-zinc-700 bg-[#161618] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-700/80 pb-2 mb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-emerald-400 font-bold text-sm">
                        {formatDexId(detail.id)} {formatPokemonName(detail.name).toUpperCase()}
                      </span>
                      <span className="text-zinc-400">// {detail.genus}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {detail.types.map((t) => (
                        <AsciiTypeBadge key={t} type={t} />
                      ))}
                      {detail.cryUrl && (
                        <button
                          type="button"
                          onClick={handlePlayCry}
                          className="border border-emerald-600/70 px-2 py-0.5 text-[10px] text-emerald-300 hover:bg-emerald-950/50"
                        >
                          [PLAY CRY]
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-[auto_1fr] gap-4 items-start">
                    <pre className="overflow-x-auto border border-zinc-800 bg-[#0c0c0d] p-2.5 text-[10px] leading-[1.05] text-emerald-300">
                      {asciiPortrait ?? getFallbackAsciiPortrait(detail.id, detail.name)}
                    </pre>

                    <div className="space-y-2">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                        <div className="border border-zinc-800 bg-[#121214] p-2">
                          <div className="text-zinc-500 text-[10px]">HEIGHT</div>
                          <div className="text-zinc-100 font-bold">{detail.heightMeters} m</div>
                        </div>
                        <div className="border border-zinc-800 bg-[#121214] p-2">
                          <div className="text-zinc-500 text-[10px]">WEIGHT</div>
                          <div className="text-zinc-100 font-bold">{detail.weightKg} kg</div>
                        </div>
                        <div className="border border-zinc-800 bg-[#121214] p-2">
                          <div className="text-zinc-500 text-[10px]">BASE EXP</div>
                          <div className="text-zinc-100 font-bold">{detail.baseExperience}</div>
                        </div>
                        <div className="border border-zinc-800 bg-[#121214] p-2">
                          <div className="text-zinc-500 text-[10px]">SOURCE</div>
                          <div className="text-emerald-400 font-bold">
                            {detail.isLiveApi ? 'POKEAPI' : 'OFFLINE'}
                          </div>
                        </div>
                      </div>

                      <div className="border border-zinc-800 bg-[#121214] p-2.5 text-[11px] leading-relaxed text-zinc-300">
                        <span className="text-zinc-500">ENTRY&gt; </span>
                        {detail.flavorText}
                      </div>

                      <div className="border border-zinc-800 bg-[#121214] p-2.5">
                        <div className="text-zinc-500 text-[10px] mb-1">ABILITIES</div>
                        <div className="flex flex-wrap gap-2">
                          {detail.abilities.map((ab) => (
                            <span
                              key={ab.name}
                              className={`border px-2 py-0.5 text-[11px] ${
                                ab.isHidden
                                  ? 'border-amber-500/60 text-amber-300'
                                  : 'border-zinc-700 text-zinc-200'
                              }`}
                            >
                              {formatPokemonName(ab.name)}
                              {ab.isHidden ? ' [HIDDEN]' : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Base Stats ASCII Bars */}
                <div className="border border-zinc-700 bg-[#161618] p-3">
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-1.5 mb-2">
                    <span className="text-emerald-400 font-bold">+-- BASE STATS --+</span>
                    <span className="text-zinc-300">TOTAL: {statTotal}</span>
                  </div>
                  <div className="space-y-1">
                    {detail.stats.map((s) => (
                      <div key={s.name} className="flex items-center gap-2 text-[11px]">
                        <span className="w-8 text-zinc-400">{s.shortName}</span>
                        <span className="w-9 text-right text-zinc-100 font-bold">{s.value}</span>
                        <span className="text-emerald-400 tracking-tighter">
                          |{buildAsciiBar(s.value)}|
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Type Effectiveness + Evolution Chain */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {typeEffectiveness && (
                    <div className="border border-zinc-700 bg-[#161618] p-3 space-y-2">
                      <div className="border-b border-zinc-800 pb-1 text-emerald-400 font-bold">
                        +-- TYPE DEFENSE --+
                      </div>
                      {typeEffectiveness.weak4x.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="w-20 text-rose-400 font-bold">4x WEAK:</span>
                          {typeEffectiveness.weak4x.map((t) => (
                            <AsciiTypeBadge key={t} type={t} />
                          ))}
                        </div>
                      )}
                      {typeEffectiveness.weak2x.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="w-20 text-orange-400">2x WEAK:</span>
                          {typeEffectiveness.weak2x.map((t) => (
                            <AsciiTypeBadge key={t} type={t} />
                          ))}
                        </div>
                      )}
                      {typeEffectiveness.resistHalf.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="w-20 text-emerald-400">0.5x RES:</span>
                          {typeEffectiveness.resistHalf.map((t) => (
                            <AsciiTypeBadge key={t} type={t} />
                          ))}
                        </div>
                      )}
                      {typeEffectiveness.resistQuarter.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="w-20 text-teal-300">0.25x RES:</span>
                          {typeEffectiveness.resistQuarter.map((t) => (
                            <AsciiTypeBadge key={t} type={t} />
                          ))}
                        </div>
                      )}
                      {typeEffectiveness.immune.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="w-20 text-zinc-400">0x IMMUNE:</span>
                          {typeEffectiveness.immune.map((t) => (
                            <AsciiTypeBadge key={t} type={t} />
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="border border-zinc-700 bg-[#161618] p-3 space-y-2">
                    <div className="border-b border-zinc-800 pb-1 text-emerald-400 font-bold">
                      +-- EVOLUTION CHAIN --+
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {detail.evolutions.map((evo, idx) => (
                        <div key={`${evo.id}-${idx}`} className="flex items-center gap-1.5">
                          {idx > 0 && (
                            <span className="text-zinc-500">
                              --({evo.trigger ?? 'Evolve'})--&gt;
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleSelectPokemon(evo.id)}
                            className={`border px-2 py-0.5 hover:bg-emerald-950/40 ${
                              evo.id === detail.id
                                ? 'border-emerald-400 text-emerald-300 font-bold'
                                : 'border-zinc-700 text-zinc-200'
                            }`}
                          >
                            {formatDexId(evo.id)} {formatPokemonName(evo.name)}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Moves ASCII Table */}
                <div className="border border-zinc-700 bg-[#161618] p-3">
                  <div className="border-b border-zinc-800 pb-1 mb-2 text-emerald-400 font-bold">
                    +-- MOVES ({detail.moves.length} SHOWN) --+
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
                    {detail.moves.map((m) => (
                      <div
                        key={`${m.name}-${m.level}`}
                        className="flex items-center justify-between border border-zinc-800/80 bg-[#121214] px-2 py-1"
                      >
                        <span className="text-zinc-200">{formatPokemonName(m.name)}</span>
                        <span className="text-zinc-500 text-[10px]">
                          {m.level > 0 ? `LV ${m.level}` : m.learnMethod.toUpperCase()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </section>
        )}
      </div>
    </div>
  );
}
