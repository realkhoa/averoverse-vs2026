/**
 * @file src/pokemon/Pokedex.tsx
 * @brief Stealth Visual Studio 2026 themed ASCII Pokédex styled as a C# Struct & Debugger Watch Inspector.
 * @details Blends seamlessly into the Visual Studio IDE workspace palette (`base-100`/`base-200`/`base-300`),
 *          displaying only line numbers, entity identifiers, and muted comment-style type tags in the list,
 *          and expanding a full debugger-style ASCII inspection view upon click.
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
 * @brief Renders a muted VS-comment style type tag like `electric`.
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

/**
 * @brief Stealth Visual Studio 2026 ASCII Pokédex workspace component.
 * @return Pokedex JSX element.
 */
export function Pokedex() {
  const [directory, setDirectory] = useState<PokemonSummary[]>(STARTER_POKEDEX_LIST);
  const [directoryLoaded, setDirectoryLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<PokemonType | 'all'>('all');
  const [page, setPage] = useState(0);
  const [showAsciiBuffer, setShowAsciiBuffer] = useState(true);

  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const raw = getQueryParam('poke');
    const parsed = raw ? Number(raw) : NaN;
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  });
  const [detail, setDetail] = useState<PokemonDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [asciiPortrait, setAsciiPortrait] = useState<string | null>(null);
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

  useEffect(() => {
    if (selectedId === null) return;
    let active = true;
    setDetailLoading(true);
    setAsciiPortrait(null);

    void fetchPokemonDetail(selectedId).then(async (loaded) => {
      if (!active) return;
      setDetail(loaded);
      setDetailLoading(false);
      setDirectory((prev) =>
        prev.map((p) => (p.id === loaded.id && p.types.length === 0 ? { ...p, types: loaded.types } : p)),
      );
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

  const statTotal = useMemo(
    () => (detail ? detail.stats.reduce((sum, s) => sum + s.value, 0) : 0),
    [detail],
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
            // {directoryLoaded ? `${directory.length} symbols` : `${directory.length} cached`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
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

          {selectedId !== null && (
            <button
              type="button"
              onClick={handleClearSelection}
              className="border border-base-300 bg-base-100 px-2 py-0.5 text-[11px] text-base-content/75 hover:bg-base-300/60"
            >
              Close Watch
            </button>
          )}
        </div>
      </div>

      {/* Main Split IDE Editor + Watch Window */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left: Code-style Symbol List (Only ID + Name + Attributes) */}
        <section
          aria-label="Entity Symbol Table"
          className={`flex flex-col border-r border-base-300 bg-base-100 min-h-0 ${
            selectedId !== null ? 'hidden md:flex md:w-[370px] shrink-0' : 'flex-1'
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
                    <div className="flex items-center gap-1 shrink-0 text-base-content/60">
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
            <div className="mb-2 flex items-center justify-between md:hidden">
              <button
                type="button"
                onClick={handleClearSelection}
                className="border border-base-300 bg-base-200 px-2 py-0.5 text-[11px]"
              >
                &larr; Back to Symbols
              </button>
            </div>

            {detailLoading && !detail ? (
              <div className="border border-base-300 bg-base-200/40 p-3 text-base-content/70">
                // Evaluating Watch expression for {formatDexId(selectedId)}...
              </div>
            ) : detail ? (
              <div className="space-y-3 max-w-4xl">
                {/* Watch Header */}
                <div className="border border-base-300 bg-base-200/35 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5 mb-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-info/80">struct</span>
                      <span className="font-semibold text-base-content">
                        {formatPokemonName(detail.name)}
                      </span>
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
                      <pre className="overflow-x-auto border border-base-300 bg-base-200/50 p-2 text-[9px] leading-[1.05] text-base-content/70">
                        {asciiPortrait ?? getFallbackAsciiPortrait(detail.id, detail.name)}
                      </pre>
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
                          <div className="text-[10px] text-base-content/50">source</div>
                          <div className="text-base-content/80">
                            {detail.isLiveApi ? 'remote_api' : 'local_cache'}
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
                          |{buildAsciiBar(s.value)}|
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Modifiers & Inheritance Graph */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {typeEffectiveness && (
                    <div className="border border-base-300 bg-base-200/30 p-2.5 space-y-1.5">
                      <div className="border-b border-base-300 pb-1 text-base-content/75">
                        // Damage Multipliers (DefenseMatrix)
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

                {/* Method Table (Moves) */}
                <div className="border border-base-300 bg-base-200/30 p-2.5">
                  <div className="border-b border-base-300 pb-1 mb-1.5 text-base-content/75">
                    // Bound Methods ({detail.moves.length} entries)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {detail.moves.map((m) => (
                      <div
                        key={`${m.name}-${m.level}`}
                        className="flex items-center justify-between border border-base-300/60 bg-base-100 px-2 py-0.5"
                      >
                        <span>
                          <span className="text-info/75">void </span>
                          {formatPokemonName(m.name).replace(/\s+/g, '')}()
                        </span>
                        <span className="text-base-content/45 text-[10px]">
                          // {m.level > 0 ? `lv:${m.level}` : m.learnMethod}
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
