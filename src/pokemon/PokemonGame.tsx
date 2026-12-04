/**
 * @file src/pokemon/PokemonGame.tsx
 * @brief Stealth Visual Studio 2026 ASCII Pokémon PvE & PvP Arena (`pokemon.ts`).
 * @details Splits the workspace into 2/3 ASCII Gameplay (left) and 1/3 collapsible Pokédex (right).
 *          Supports 5 selectable Starter Pokémon with Starter Kit (5 Red Balls + 1 Master Ball),
 *          PvE wild encounters across 1,025 static species, and real-time PvP challenges via `/api/pokemon/ws`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  PokemonActionPayload,
  PokemonArenaClientMessage,
  PokemonArenaServerEvent,
  PokemonBattleMove,
  PokemonMirrorOpponent,
  PokemonOnlineTrainer,
  PokemonOwnedInstance,
  PokemonPublicProfile,
  PokemonPvpLeaderboardSnapshot,
  PokemonPvpMatchSnapshot,
  PokemonPvpTurnAction,
  PokemonRarity,
  PokemonStarterId,
  PokemonTowerLeaderboardSnapshot,
  PokemonTradeListing,
  PokemonTrainerState,
  PokemonWildEncounter,
  PokemonWorldRaidOverview,
} from '../../shared/types';
import {
  AUTH_CHANGED_EVENT,
  buildPokemonArenaWebSocketUrl,
  fetchPokemonMirrorOpponents,
  fetchPokemonPublicProfile,
  fetchPokemonPvpLeaderboard,
  fetchPokemonTowerLeaderboard,
  fetchPokemonTradeListings,
  fetchPokemonTrainerState,
  fetchPokemonWorldRaid,
  getStoredAuthToken,
  postPokemonAction,
  postPokemonRaidAttack,
  postPokemonRaidClaim,
  postPokemonTradeBuy,
  postPokemonTradeCancel,
  postPokemonTradeList,
  postPokemonWonderTrade,
} from '../services/workerApi';
import { useStealthFormatter } from '../utils/stealthText';
import { Pokedex, type PokedexLiveTarget } from './Pokedex';
import { PokemonAsciiAvatar } from './PokemonAsciiAvatar';
import { PokemonStatPopover, type PopoverAnchorRect } from './PokemonStatPopover';
import {
  PokemonMirrorArenaPanel,
  PokemonPvpSeasonPanel,
} from './PokemonMirrorAndRankedPanel';
import { PokemonRaidPanel } from './PokemonRaidPanel';
import { PokemonTradePanel } from './PokemonTradePanel';
import {
  PokemonPublicProfileModal,
  PokemonQuestsPanel,
  PokemonTrainerProfileCard,
} from './PokemonQuestsAndProfile';
import {
  buildPokemonEffectBadges,
  buildTeamEffectBadges,
  formatCompactStatusIcon,
  PokemonEffectBadgeBar,
  TeamEffectBadgeBar,
} from './PokemonEffectBadges';
import {
  BP_SHOP_CATALOG,
  getBattleTowerFloorProfile,
  getEffectiveShinyRate,
  getPvpRankTier,
  TOWER_FLOOR_BASE_YEN,
  TOWER_TICKET_BREAK_EVEN_FLOOR,
  TOWER_TICKET_ITEM_KEY,
  TOWER_TICKET_PRICE_YEN,
} from './pokemonCompetitive';
import {
  evaluateMoveAgainstBuild,
  fetchAllMovesCatalog,
  fetchPokedexDirectory,
  fetchPokemonDetail,
  formatDexId,
  formatPokemonName,
  getFallbackAsciiPortrait,
  type PokemonBuildGuide,
  recommendPokemonBuild,
  renderSpriteToAscii,
} from './pokedexData';
import {
  ABILITY_CATALOG,
  ALL_SHOP_ITEM_KEYS,
  applyWildRarityBoost,
  BAG_ITEM_CATALOG,
  BERRY_GROWTH_SPECS,
  classifyPokemonRarity,
  computeCatchProbability,
  computeDispatchSuccessRate,
  computeScaledStats,
  createInitialTrainerState,
  DEX_MILESTONES,
  DISPATCH_MISSIONS,
  EGG_HATCH_COST_YEN,
  EV_REDUCING_BERRIES,
  formatAbilityName,
  formatBreedCooldownRemaining,
  formatNatureTag,
  getBattleTypeMultiplier,
  getDailyEggHatchStatus,
  getDispatchedUidSet,
  getDispatchDailyStatus,
  getMatchingMegaStone,
  getOwnedHeldItems,
  getTrainerLevelCap,
  getWildRarityWorldMultipliers,
  getWorldBoss,
  getWorldTierIndex,
  isWildRarityBoosted,
  isZoneUnlocked,
  MAX_ACTIVE_DISPATCHES,
  MAX_AUTO_CLIMB_FLOORS,
  MAX_DAILY_DISPATCHES,
  MAX_DAILY_EGG_HATCHES,
  MAX_DAILY_LEGENDARY_DISPATCHES,
  MAX_TEAM_PRESETS,
  normalizeTrainerState,
  pickWeightedWildIds,
  POKEMON_SHOP_PRICES,
  RARITY_BADGE_CLASS,
  RARITY_CONFIG,
  rollAbilityForDex,
  rollInitialTeraType,
  rollIsShiny,
  rollIvsForRarity,
  rollRandomNature,
  STARTER_PRESETS,
  suggestOptimalCatchBalls,
  summarizePokemonCombatMetrics,
  syncQuestBoard,
  TERA_ORB_ITEM_KEY,
  TERA_ORB_PRICE_YEN,
  TERA_TYPES,
  TM_HM_CATALOG,
  TM_HM_KEYS,
} from './pokemonEngine';

const GUEST_ID_KEY = 'averoverse_garden_guest_id';

type GameTab = 'pve' | 'tower' | 'raid' | 'quests' | 'trade' | 'pvp' | 'party' | 'dispatch' | 'farm' | 'daycare' | 'bag' | 'mart';

interface WildZoneSpec {
  id: string;
  label: string;
  minLv: number;
  maxLv: number;
  maxDexId: number;
  allowedRarities: ReadonlySet<PokemonRarity>;
  rareBonusMult?: number;
}

const WILD_ZONES: WildZoneSpec[] = [
  {
    id: 'route-1',
    label: 'Route 01 (Lv.3-10)',
    minLv: 3,
    maxLv: 10,
    maxDexId: 251,
    allowedRarities: new Set(['common', 'uncommon', 'rare']),
  },
  {
    id: 'cerulean',
    label: 'Cerulean Sector (Lv.11-24)',
    minLv: 11,
    maxLv: 24,
    maxDexId: 493,
    allowedRarities: new Set(['common', 'uncommon', 'rare', 'epic']),
  },
  {
    id: 'mt-silver',
    label: 'Mt. Silver Node (Lv.25-44)',
    minLv: 25,
    maxLv: 44,
    maxDexId: 809,
    allowedRarities: new Set(['common', 'uncommon', 'rare', 'epic', 'legendary']),
  },
  {
    id: 'victory-road',
    label: 'Victory Road (Lv.45-70)',
    minLv: 45,
    maxLv: 70,
    maxDexId: 1025,
    allowedRarities: new Set(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythical']),
  },
  {
    id: 'sinnoh-peak',
    label: 'Mt. Coronet Peak (Lv.71-98)',
    minLv: 71,
    maxLv: 98,
    maxDexId: 1025,
    allowedRarities: new Set(['uncommon', 'rare', 'epic', 'legendary', 'mythical']),
    rareBonusMult: 1.05,
  },
  {
    id: 'kalos-citadel',
    label: 'Lumiose Citadel (Lv.99-122)',
    minLv: 99,
    maxLv: 122,
    maxDexId: 1025,
    allowedRarities: new Set(['rare', 'epic', 'legendary', 'mythical']),
    rareBonusMult: 1.1,
  },
  {
    id: 'ultra-space',
    label: 'Ultra Megalopolis (Lv.123-148)',
    minLv: 123,
    maxLv: 148,
    maxDexId: 1025,
    allowedRarities: new Set(['rare', 'epic', 'legendary', 'mythical']),
    rareBonusMult: 1.15,
  },
  {
    id: 'hall-of-origin',
    label: 'Hall of Origin (Lv.149-180)',
    minLv: 149,
    maxLv: 180,
    maxDexId: 1025,
    allowedRarities: new Set(['epic', 'legendary', 'mythical']),
    rareBonusMult: 1.2,
  },
  {
    id: 'paldea-crater',
    label: 'Area Zero Crater (Lv.181-205)',
    minLv: 181,
    maxLv: 205,
    maxDexId: 1025,
    allowedRarities: new Set(['epic', 'legendary', 'mythical']),
    rareBonusMult: 1.25,
  },
  {
    id: 'galar-summit',
    label: 'Crown Tundra Summit (Lv.206-230)',
    minLv: 206,
    maxLv: 230,
    maxDexId: 1025,
    allowedRarities: new Set(['epic', 'legendary', 'mythical']),
    rareBonusMult: 1.35,
  },
  {
    id: 'distortion-abyss',
    label: 'Distortion Abyss (Lv.231-258)',
    minLv: 231,
    maxLv: 258,
    maxDexId: 1025,
    allowedRarities: new Set(['epic', 'legendary', 'mythical']),
    rareBonusMult: 1.45,
  },
  {
    id: 'astral-nexus',
    label: 'Astral Nexus Apex (Lv.259-292)',
    minLv: 259,
    maxLv: 292,
    maxDexId: 1025,
    allowedRarities: new Set(['epic', 'legendary', 'mythical']),
    rareBonusMult: 1.6,
  },
  {
    id: 'aether-rift',
    label: 'Aether Rift Sanctuary (Lv.295-365)',
    minLv: 295,
    maxLv: 365,
    maxDexId: 1025,
    allowedRarities: new Set(['epic', 'legendary', 'mythical']),
    rareBonusMult: 1.75,
  },
  {
    id: 'paradox-trench',
    label: 'Paradox Trench Zero (Lv.366-440)',
    minLv: 366,
    maxLv: 440,
    maxDexId: 1025,
    allowedRarities: new Set(['epic', 'legendary', 'mythical']),
    rareBonusMult: 1.9,
  },
  {
    id: 'eclipse-sanctum',
    label: 'Eclipse Sanctum (Lv.441-515)',
    minLv: 441,
    maxLv: 515,
    maxDexId: 1025,
    allowedRarities: new Set(['epic', 'legendary', 'mythical']),
    rareBonusMult: 2.05,
  },
  {
    id: 'tempest-spire',
    label: 'Tempest Spire Zenith (Lv.516-590)',
    minLv: 516,
    maxLv: 590,
    maxDexId: 1025,
    allowedRarities: new Set(['epic', 'legendary', 'mythical']),
    rareBonusMult: 2.2,
  },
  {
    id: 'chronos-citadel',
    label: 'Chronos Citadel (Lv.591-690)',
    minLv: 591,
    maxLv: 690,
    maxDexId: 1025,
    allowedRarities: new Set(['epic', 'legendary', 'mythical']),
    rareBonusMult: 2.4,
  },
  {
    id: 'stellar-forge',
    label: 'Stellar Forge Core (Lv.691-790)',
    minLv: 691,
    maxLv: 790,
    maxDexId: 1025,
    allowedRarities: new Set(['epic', 'legendary', 'mythical']),
    rareBonusMult: 2.6,
  },
  {
    id: 'void-horizon',
    label: 'Void Horizon Singularity (Lv.791-890)',
    minLv: 791,
    maxLv: 890,
    maxDexId: 1025,
    allowedRarities: new Set(['epic', 'legendary', 'mythical']),
    rareBonusMult: 2.8,
  },
  {
    id: 'omega-pantheon',
    label: 'Omega Pantheon (Lv.891-990)',
    minLv: 891,
    maxLv: 990,
    maxDexId: 1025,
    allowedRarities: new Set(['epic', 'legendary', 'mythical']),
    rareBonusMult: 3.0,
  },
];

/**
 * @brief Returns or generates the persistent guest ID shared across AveroVerse modules.
 * @return Guest ID string.
 */
function getOrCreateGuestId(): string {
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

/**
 * @brief Renders an ASCII HP bar such as `|████████░░|`.
 * @param hp Current HP.
 * @param maxHp Maximum HP.
 * @param width Character width.
 * @return ASCII progress bar string.
 */
function buildHpBar(hp: number, maxHp: number, width = 16): string {
  const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
  const filled = Math.round(ratio * width);
  return `|${'█'.repeat(filled)}${'░'.repeat(width - filled)}|`;
}

/**
 * @brief Extracts a plain viewport rectangle snapshot from a clicked DOM element for {@link PokemonStatPopover}.
 * @param el Clicked Party or PC Box card DOM node.
 * @return Clamped {@link PopoverAnchorRect} values.
 */
function toPopoverAnchorRect(el: HTMLElement): PopoverAnchorRect {
  const rect = el.getBoundingClientRect();
  return {
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

/**
 * @brief Renders a battle skill button with effectiveness-colored border (green/amber/red) and hover overlay.
 * @param props Skill metadata, attacker/opponent types, disabled flag, optional effect text, and click handler.
 * @return Interactive button with hover detail overlay.
 */
function BattleSkillButton({
  move,
  attackerTypes,
  opponentTypes,
  disabled,
  effectText,
  onClick,
}: {
  move: PokemonBattleMove;
  attackerTypes: string[];
  opponentTypes: string[];
  disabled?: boolean;
  effectText?: string;
  onClick: () => void;
}) {
  const fmtUi = useStealthFormatter();
  const mult = move.category === 'status' ? 1 : getBattleTypeMultiplier(move.type, opponentTypes);
  const isStab = attackerTypes.includes(move.type) && (move.power ?? 0) > 0;

  const borderClass =
    mult >= 2
      ? 'border-success/80 bg-success/5 hover:bg-success/15'
      : mult === 0
        ? 'border-error/80 bg-error/5 hover:bg-error/15'
        : mult < 1
          ? 'border-warning/80 bg-warning/5 hover:bg-warning/15'
          : 'border-base-300 bg-base-100 hover:border-info/70';

  const badgeClass =
    mult >= 2
      ? 'border-success/60 bg-success/15 text-success'
      : mult === 0
        ? 'border-error/60 bg-error/15 text-error'
        : mult < 1
          ? 'border-warning/60 bg-warning/15 text-warning'
          : 'border-base-300 bg-base-200 text-base-content/60';

  const multLabel =
    move.category === 'status'
      ? 'STA'
      : mult === 4
        ? '4x'
        : mult === 2
          ? '2x'
          : mult === 0.5
            ? '0.5x'
            : mult === 0.25
              ? '0.25x'
              : mult === 0
                ? '0x'
                : '1x';

  const effSummary =
    move.category === 'status'
      ? 'Status / Buff'
      : mult >= 2
        ? `Siêu hiệu quả (${mult}x)`
        : mult === 0
          ? 'Vô hiệu (0x)'
          : mult < 1
            ? `Không hiệu quả (${mult}x)`
            : 'Trung tính (1x)';

  return (
    <div className="relative group">
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className={`w-full text-left border px-2 py-1 transition-colors disabled:opacity-40 ${borderClass}`}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="font-semibold truncate">{formatPokemonName(move.name)}</span>
          <span className={`shrink-0 border px-1 text-[9px] leading-tight ${badgeClass}`}>
            {multLabel}
          </span>
        </div>
        <div className="text-[9px] text-base-content/65">
          {fmtUi(`[${move.type}] ${move.category.slice(0, 3)} pwr:${move.power ?? '—'} pp:${move.pp}/${move.maxPp}`)}
        </div>
      </button>

      {/* Hover Overlay Tooltip */}
      <div className="pointer-events-none hidden group-hover:block absolute bottom-full left-0 z-30 mb-1 w-56 border border-base-300 bg-base-200 p-2 shadow-lg text-[10px]">
        <div className="flex items-center justify-between border-b border-base-300 pb-1 mb-1">
          <span className="font-semibold text-base-content">{formatPokemonName(move.name)}()</span>
          <span className={`border px-1 text-[9px] ${badgeClass}`}>{effSummary}</span>
        </div>
        <div className="text-base-content/75">
          {fmtUi(
            `[${move.type.toUpperCase()}] ${move.category.toUpperCase()} | PWR: ${move.power ?? '—'} | ACC: ${move.accuracy ?? '—'}%${isStab ? ' | STAB x1.5' : ''}`,
          )}
        </div>
        {effectText && (
          <div className="mt-1 text-base-content/70 leading-snug">// {effectText}</div>
        )}
      </div>
    </div>
  );
}

/**
 * @brief Main ASCII Pokémon PvE & PvP Arena component (`pokemon.ts`).
 * @return PokemonGame JSX element.
 */
export function PokemonGame() {
  const fmtUi = useStealthFormatter();
  const [guestId] = useState<string>(() => getOrCreateGuestId());
  const [trainer, setTrainer] = useState<PokemonTrainerState>(() => createInitialTrainerState());
  const [hydrated, setHydrated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showPokedex, setShowPokedex] = useState(true);
  const [tab, setTab] = useState<GameTab>('pve');
  const [selectedZone, setSelectedZone] = useState<WildZoneSpec>(WILD_ZONES[0]);
  const [bagTargetIdx, setBagTargetIdx] = useState(0);
  const [tmSlotIdx, setTmSlotIdx] = useState(0);
  const [bagTargetMoves, setBagTargetMoves] = useState<Set<string> | null>(null);
  const [bagTargetBuildGuide, setBagTargetBuildGuide] = useState<PokemonBuildGuide | null>(null);
  const [editingSkill, setEditingSkill] = useState<{ partyIndex: number; moveSlot: number } | null>(null);
  const [editingAllowedMoves, setEditingAllowedMoves] = useState<Set<string> | null>(null);
  const [editingBuildGuide, setEditingBuildGuide] = useState<PokemonBuildGuide | null>(null);
  const [swapPartySlot, setSwapPartySlot] = useState<number | null>(null);
  const [statPopover, setStatPopover] = useState<
    | {
        location: 'party';
        partyIndex: number;
        anchorRect: PopoverAnchorRect | null;
      }
    | {
        location: 'box';
        boxUid: string;
        anchorRect: PopoverAnchorRect | null;
      }
    | null
  >(null);
  const [pcSearch, setPcSearch] = useState('');
  const [pcFilter, setPcFilter] = useState<
    | 'all'
    | 'usable'
    | 'locked'
    | 'shiny'
    | 'favorite'
    | 'legendary'
    | 'high_iv'
    | 'evolvable'
    | 'perfect_6iv'
    | 'breed_ready'
    | 'max_ev'
  >('all');
  const [pcTypeFilter, setPcTypeFilter] = useState<string>('all');
  const [hyperStat, setHyperStat] = useState<'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe'>('atk');
  const ownedHeldItems = useMemo(() => getOwnedHeldItems(trainer.bag.items), [trainer.bag.items]);
  const [pcSort, setPcSort] = useState<
    'recent' | 'level_desc' | 'level_asc' | 'rarity_desc' | 'dex' | 'bst_desc' | 'iv_desc' | 'spe_desc'
  >('recent');
  const [compareUids, setCompareUids] = useState<string[]>([]);
  const [renameDraft, setRenameDraft] = useState<{ uid: string; value: string } | null>(null);
  const [teraPickerIdx, setTeraPickerIdx] = useState<number | null>(null);
  const [radarDexInput, setRadarDexInput] = useState('133');
  const [autoClimbFloors, setAutoClimbFloors] = useState<number>(MAX_AUTO_CLIMB_FLOORS);
  const [presetName, setPresetName] = useState('');
  const [martSearch, setMartSearch] = useState('');
  const [martCategory, setMartCategory] = useState<
    'all' | 'ball' | 'medicine' | 'vitamin' | 'stone' | 'held' | 'berry' | 'loot' | 'tm'
  >('all');
  const [dispatchUid, setDispatchUid] = useState('');
  const [dispatchMissionId, setDispatchMissionId] = useState(DISPATCH_MISSIONS[0]?.id ?? 'patrol-1m');
  const [breedParentA, setBreedParentA] = useState(0);
  const [breedParentB, setBreedParentB] = useState(1);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [authRev, setAuthRev] = useState(0);
  const [towerLeaderboard, setTowerLeaderboard] = useState<PokemonTowerLeaderboardSnapshot | null>(null);
  const [towerLbLoading, setTowerLbLoading] = useState(false);
  const [mirrorOpponents, setMirrorOpponents] = useState<PokemonMirrorOpponent[]>([]);
  const [mirrorLoading, setMirrorLoading] = useState(false);
  const [pvpLeaderboard, setPvpLeaderboard] = useState<PokemonPvpLeaderboardSnapshot | null>(null);
  const [pvpLbLoading, setPvpLbLoading] = useState(false);
  const [raidOverview, setRaidOverview] = useState<PokemonWorldRaidOverview | null>(null);
  const [raidLoading, setRaidLoading] = useState(false);
  const [lastRaidTurnLogs, setLastRaidTurnLogs] = useState<string[]>([]);
  const [tradeListings, setTradeListings] = useState<PokemonTradeListing[]>([]);
  const [tradeLoading, setTradeLoading] = useState(false);
  const [lastWonderResult, setLastWonderResult] = useState<{
    pokemon: PokemonOwnedInstance;
    partnerName: string;
  } | null>(null);
  const [expandedTowerOwnerId, setExpandedTowerOwnerId] = useState<string | null>(null);
  const [inspectedDex, setInspectedDex] = useState<{ dexId: number; nonce: number } | null>(null);
  const [selectedBoxUid, setSelectedBoxUid] = useState<string | null>(null);
  const [inspectedProfile, setInspectedProfile] = useState<PokemonPublicProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  /**
   * @brief Loads another trainer's safe public profile card via `GET /api/pokemon/profile/:username`.
   * @param identifier Target trainer username or owner ID.
   */
  const openPublicProfile = useCallback(async (identifier: string) => {
    setProfileLoading(true);
    setProfileError(null);
    setInspectedProfile(null);
    try {
      const profile = await fetchPokemonPublicProfile(identifier);
      setInspectedProfile(profile);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Không tải được hồ sơ người chơi.');
    } finally {
      setProfileLoading(false);
    }
  }, []);

  /**
   * @brief Opens the Pokédex inspector for the clicked Party or PC Box species.
   * @param dexId National Pokédex ID to display.
   */
  const inspectPokemonInDex = useCallback((dexId: number) => {
    setInspectedDex({ dexId, nonce: Date.now() });
    setShowPokedex(true);
  }, []);

  // ASCII sprites cache for active PvE and PvP combatant portraits
  const [enemyAscii, setEnemyAscii] = useState<string | null>(null);
  const [playerAscii, setPlayerAscii] = useState<string | null>(null);
  const [pvpYourAscii, setPvpYourAscii] = useState<string | null>(null);
  const [pvpOppAscii, setPvpOppAscii] = useState<string | null>(null);
  const [moveEffects, setMoveEffects] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    void fetchAllMovesCatalog().then((list) => {
      if (!active) return;
      const map: Record<string, string> = {};
      for (const m of list) map[m.name] = m.effect;
      setMoveEffects(map);
    });
    return () => {
      active = false;
    };
  }, []);

  // PvP Arena WebSocket state
  const [wsConnected, setWsConnected] = useState(false);
  const [onlineTrainers, setOnlineTrainers] = useState<PokemonOnlineTrainer[]>([]);
  const [incomingChallenge, setIncomingChallenge] = useState<{
    challengeId: string;
    fromOwnerId: string;
    fromUsername: string;
    fromDisplayName: string;
    leadName: string;
    leadLevel: number;
  } | null>(null);
  const [pvpMatch, setPvpMatch] = useState<PokemonPvpMatchSnapshot | null>(null);
  const pvpClockOffsetRef = useRef(0);
  const pvpTimeoutClaimedTurnRef = useRef<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const loadTrainer = useCallback(async () => {
    try {
      const state = await fetchPokemonTrainerState(guestId);
      setTrainer(normalizeTrainerState(state));
      setHydrated(true);
    } catch {
      setHydrated(true);
    }
  }, [guestId]);

  const loadTowerLeaderboard = useCallback(async () => {
    setTowerLbLoading(true);
    try {
      const lb = await fetchPokemonTowerLeaderboard(guestId);
      setTowerLeaderboard(lb);
    } catch {
      // Ignore transient leaderboard fetch failures
    } finally {
      setTowerLbLoading(false);
    }
  }, [guestId]);

  const loadMirrorAndPvpData = useCallback(async () => {
    setMirrorLoading(true);
    setPvpLbLoading(true);
    try {
      const [opps, lb] = await Promise.all([
        fetchPokemonMirrorOpponents(guestId),
        fetchPokemonPvpLeaderboard(guestId),
      ]);
      setMirrorOpponents(opps);
      setPvpLeaderboard(lb);
    } catch {
      // Ignore transient fetches cleanly
    } finally {
      setMirrorLoading(false);
      setPvpLbLoading(false);
    }
  }, [guestId]);

  const loadRaidOverview = useCallback(async () => {
    setRaidLoading(true);
    try {
      const data = await fetchPokemonWorldRaid(guestId);
      setRaidOverview(data);
    } catch {
      // Ignore transient raid fetch errors cleanly
    } finally {
      setRaidLoading(false);
    }
  }, [guestId]);

  const loadTradeListings = useCallback(async () => {
    setTradeLoading(true);
    try {
      const list = await fetchPokemonTradeListings();
      setTradeListings(list);
    } catch {
      // Ignore transient market fetch errors cleanly
    } finally {
      setTradeLoading(false);
    }
  }, []);

  const handleTradeList = useCallback(
    async (boxIndex: number, priceYen: number) => {
      setBusy(true);
      try {
        const res = await postPokemonTradeList(guestId, boxIndex, priceYen);
        if (res.trainer) setTrainer(normalizeTrainerState(res.trainer));
        if (res.listings) setTradeListings(res.listings);
        setFeedback({ ok: res.ok, text: res.actionLog ?? res.error ?? 'Không thể đăng bán Pokémon.' });
      } catch (err) {
        setFeedback({
          ok: false,
          text: err instanceof Error ? err.message : 'Lỗi kết nối Chợ P2P.',
        });
      } finally {
        setBusy(false);
      }
    },
    [guestId],
  );

  const handleTradeBuy = useCallback(
    async (listingId: string) => {
      setBusy(true);
      try {
        const res = await postPokemonTradeBuy(guestId, listingId);
        if (res.trainer) setTrainer(normalizeTrainerState(res.trainer));
        if (res.listings) setTradeListings(res.listings);
        setFeedback({ ok: res.ok, text: res.actionLog ?? res.error ?? 'Không thể mua Pokémon.' });
      } catch (err) {
        setFeedback({
          ok: false,
          text: err instanceof Error ? err.message : 'Lỗi kết nối Chợ P2P.',
        });
      } finally {
        setBusy(false);
      }
    },
    [guestId],
  );

  const handleTradeCancel = useCallback(
    async (listingId: string) => {
      setBusy(true);
      try {
        const res = await postPokemonTradeCancel(guestId, listingId);
        if (res.trainer) setTrainer(normalizeTrainerState(res.trainer));
        if (res.listings) setTradeListings(res.listings);
        setFeedback({ ok: res.ok, text: res.actionLog ?? res.error ?? 'Không thể hủy đơn bán.' });
      } catch (err) {
        setFeedback({
          ok: false,
          text: err instanceof Error ? err.message : 'Lỗi kết nối Chợ P2P.',
        });
      } finally {
        setBusy(false);
      }
    },
    [guestId],
  );

  const handleWonderTrade = useCallback(
    async (boxIndex: number) => {
      setBusy(true);
      try {
        const res = await postPokemonWonderTrade(guestId, boxIndex);
        if (res.trainer) setTrainer(normalizeTrainerState(res.trainer));
        if (res.ok && res.receivedPokemon) {
          setLastWonderResult({
            pokemon: res.receivedPokemon,
            partnerName: res.partnerName ?? 'Unknown Trainer',
          });
        }
        setFeedback({ ok: res.ok, text: res.actionLog ?? res.error ?? 'Wonder Trade thất bại.' });
      } catch (err) {
        setFeedback({
          ok: false,
          text: err instanceof Error ? err.message : 'Lỗi kết nối Wonder Trade.',
        });
      } finally {
        setBusy(false);
      }
    },
    [guestId],
  );

  const handleRaidAttack = useCallback(
    async (partyIndices: number[]) => {
      setBusy(true);
      try {
        const res = await postPokemonRaidAttack(guestId, partyIndices);
        setTrainer(res.trainer);
        setRaidOverview(res.overview);
        if (res.turnLogs.length > 0) setLastRaidTurnLogs(res.turnLogs);
        setFeedback({ ok: res.ok, text: res.actionLog });
      } catch (err) {
        setFeedback({
          ok: false,
          text: err instanceof Error ? err.message : 'Lỗi kết nối World Raid Boss.',
        });
      } finally {
        setBusy(false);
      }
    },
    [guestId],
  );

  const handleRaidClaim = useCallback(
    async (raidId: string) => {
      setBusy(true);
      try {
        const res = await postPokemonRaidClaim(guestId, raidId);
        setTrainer(res.trainer);
        setRaidOverview(res.overview);
        setFeedback({ ok: res.ok, text: res.actionLog });
      } catch (err) {
        setFeedback({
          ok: false,
          text: err instanceof Error ? err.message : 'Không thể nhận thưởng World Raid.',
        });
      } finally {
        setBusy(false);
      }
    },
    [guestId],
  );

  useEffect(() => {
    void loadTrainer();
  }, [loadTrainer, authRev]);

  useEffect(() => {
    if (!hydrated) return;
    if (tab === 'tower' || (trainer.battleTowerBest ?? 0) > 0) {
      void loadTowerLeaderboard();
    }
    if (tab === 'pvp') {
      void loadMirrorAndPvpData();
    }
    if (tab === 'raid') {
      void loadRaidOverview();
    }
    if (tab === 'trade') {
      void loadTradeListings();
    }
  }, [
    hydrated,
    tab,
    trainer.battleTowerBest,
    trainer.battleTowerStreak,
    loadTowerLeaderboard,
    loadMirrorAndPvpData,
    loadRaidOverview,
    loadTradeListings,
  ]);

  useEffect(() => {
    const onAuth = () => setAuthRev((v) => v + 1);
    window.addEventListener(AUTH_CHANGED_EVENT, onAuth);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, onAuth);
  }, []);

  useEffect(() => {
    const hasActiveDispatch = tab === 'dispatch' && (trainer.dispatches?.length ?? 0) > 0;
    const hasGrowingBerry = tab === 'farm' && (trainer.berryPlots?.some((p) => Boolean(p.berryKey)) ?? false);
    const hasIncubatingEgg = tab === 'daycare' && (trainer.eggs?.length ?? 0) > 0;
    const hasBreedCooldown =
      tab === 'daycare' && trainer.party.some((m) => (m.breedCooldownUntilMs ?? 0) > Date.now());
    if (!hasActiveDispatch && !hasGrowingBerry && !hasIncubatingEgg && !hasBreedCooldown) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [tab, trainer.dispatches?.length, trainer.berryPlots, trainer.eggs?.length, trainer.party]);

  useEffect(() => {
    if (tab !== 'party') {
      setStatPopover(null);
    }
  }, [tab]);

  useEffect(() => {
    if (tab !== 'party' || !editingSkill) {
      setEditingAllowedMoves(null);
      setEditingBuildGuide(null);
      return;
    }
    const targetMon = trainer.party[editingSkill.partyIndex];
    if (!targetMon) {
      setEditingAllowedMoves(null);
      setEditingBuildGuide(null);
      return;
    }
    let active = true;
    void fetchPokemonDetail(targetMon.dexId).then((detail) => {
      if (!active) return;
      setEditingAllowedMoves(new Set(detail.moves.map((m) => m.name)));
      setEditingBuildGuide(recommendPokemonBuild(detail));
    });
    return () => {
      active = false;
    };
  }, [tab, editingSkill, trainer.party]);

  useEffect(() => {
    if (tab !== 'bag') return;
    const targetMon = trainer.party[bagTargetIdx] ?? trainer.party[0];
    if (!targetMon) {
      setBagTargetMoves(null);
      setBagTargetBuildGuide(null);
      return;
    }
    let active = true;
    void fetchPokemonDetail(targetMon.dexId).then((detail) => {
      if (!active) return;
      setBagTargetMoves(new Set(detail.moves.map((m) => m.name)));
      setBagTargetBuildGuide(recommendPokemonBuild(detail));
    });
    return () => {
      active = false;
    };
  }, [tab, bagTargetIdx, trainer.party]);

  const sendWs = useCallback((msg: PokemonArenaClientMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  }, []);

  // Connect to /api/pokemon/ws for real-time PvP lobby & duels
  useEffect(() => {
    if (!hydrated) return;
    let closed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      try {
        const ws = new WebSocket(buildPokemonArenaWebSocketUrl(guestId));
        wsRef.current = ws;
        ws.onopen = () => {
          if (!closed) setWsConnected(true);
        };
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(String(evt.data)) as PokemonArenaServerEvent;
            if (msg.type === 'lobby_sync') {
              setOnlineTrainers(msg.onlineTrainers);
            } else if (msg.type === 'pvp_challenge_received') {
              setIncomingChallenge({
                challengeId: msg.challengeId,
                fromOwnerId: msg.fromOwnerId,
                fromUsername: msg.fromUsername,
                fromDisplayName: msg.fromDisplayName,
                leadName: msg.leadName,
                leadLevel: msg.leadLevel,
              });
            } else if (msg.type === 'pvp_challenge_declined') {
              setFeedback({
                ok: false,
                text: `${msg.targetDisplayName} đã từ chối lời mời PvP.`,
              });
            } else if (msg.type === 'pvp_match_state') {
              pvpClockOffsetRef.current = (msg.match.serverNowMs ?? Date.now()) - Date.now();
              setPvpMatch((prevMatch) => {
                const justTerastallized =
                  msg.match.youTerastallized &&
                  !(prevMatch?.matchId === msg.match.matchId && prevMatch?.youTerastallized);
                if (msg.match.status === 'finished' || justTerastallized) {
                  void loadTrainer();
                }
                return msg.match;
              });
              setTab('pvp');
            } else if (msg.type === 'pvp_error') {
              setFeedback({ ok: false, text: msg.error });
            }
          } catch {
            // Ignore malformed socket frames
          }
        };
        ws.onclose = () => {
          setWsConnected(false);
          if (!closed) {
            reconnectTimer = window.setTimeout(connect, 4000);
          }
        };
      } catch {
        setWsConnected(false);
      }
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        wsRef.current?.close();
      } catch {
        // Ignore close error
      }
    };
  }, [guestId, hydrated, authRev, loadTrainer]);

  // Keep lobby presence updated whenever lead or PvP record changes
  useEffect(() => {
    const dispatched = getDispatchedUidSet(trainer);
    const availableParty = trainer.party.filter((m) => !dispatched.has(m.uid));
    const curLead = trainer.party[trainer.activePartyIndex];
    const lead = (curLead && !dispatched.has(curLead.uid) ? curLead : availableParty[0]) ?? availableParty[0];
    if (!wsConnected) return;
    sendWs({
      type: 'presence_update',
      leadName: lead?.name ?? 'no-starter',
      leadLevel: lead?.level ?? 0,
      partyCount: availableParty.length,
      pvpWins: trainer.pvpWins,
      pvpLosses: trainer.pvpLosses,
      pvpElo: trainer.pvpElo ?? 1000,
    });
  }, [
    wsConnected,
    trainer.party,
    trainer.dispatches,
    trainer.activePartyIndex,
    trainer.pvpWins,
    trainer.pvpLosses,
    trainer.pvpElo,
    sendWs,
  ]);

  const activeLead = trainer.party[trainer.activePartyIndex] ?? trainer.party[0] ?? null;
  const levelCap = getTrainerLevelCap(trainer);
  const defeatedBossSet = useMemo(() => new Set(trainer.defeatedBossZones ?? []), [trainer.defeatedBossZones]);

  // Render ASCII sprites for active PvE encounter & lead
  useEffect(() => {
    let active = true;
    const enc = trainer.activeEncounter;
    if (!enc) {
      setEnemyAscii(null);
      return;
    }
    const url = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${enc.dexId}.png`;
    void renderSpriteToAscii(url, 26).then((art) => {
      if (active) setEnemyAscii(art);
    });
    return () => {
      active = false;
    };
  }, [trainer.activeEncounter?.uid, trainer.activeEncounter?.dexId]);

  useEffect(() => {
    let active = true;
    if (!activeLead) {
      setPlayerAscii(null);
      return;
    }
    const url = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${activeLead.dexId}.png`;
    void renderSpriteToAscii(url, 24).then((art) => {
      if (active) setPlayerAscii(art);
    });
    return () => {
      active = false;
    };
  }, [activeLead?.dexId]);

  const pvpYourDexId = pvpMatch?.you.party[pvpMatch.you.activeIndex]?.dexId;
  const pvpOppDexId = pvpMatch?.opponent.party[pvpMatch.opponent.activeIndex]?.dexId;

  useEffect(() => {
    let active = true;
    if (!pvpYourDexId) {
      setPvpYourAscii(null);
      return;
    }
    const url = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${pvpYourDexId}.png`;
    void renderSpriteToAscii(url, 24).then((art) => {
      if (active) setPvpYourAscii(art);
    });
    return () => {
      active = false;
    };
  }, [pvpYourDexId]);

  useEffect(() => {
    let active = true;
    if (!pvpOppDexId) {
      setPvpOppAscii(null);
      return;
    }
    const url = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${pvpOppDexId}.png`;
    void renderSpriteToAscii(url, 26).then((art) => {
      if (active) setPvpOppAscii(art);
    });
    return () => {
      active = false;
    };
  }, [pvpOppDexId]);

  const runAction = useCallback(
    async (action: PokemonActionPayload) => {
      setBusy(true);
      try {
        const res = await postPokemonAction(guestId, action);
        setTrainer(res.state);
        setFeedback({ ok: res.ok, text: res.actionLog });
        if (res.ok && (action.type === 'start_battle_tower' || action.type === 'start_mirror_pvp')) {
          setTab('pve');
        }
      } catch (err) {
        setFeedback({
          ok: false,
          text: err instanceof Error ? err.message : 'Lỗi kết nối máy chủ.',
        });
      } finally {
        setBusy(false);
      }
    },
    [guestId],
  );

  const buildWildCandidates = useCallback(
    async (count: number): Promise<PokemonWildEncounter[]> => {
      const dir = await fetchPokedexDirectory();
      const pool = dir
        .filter((p) => p.id <= selectedZone.maxDexId)
        .map((p) => ({
          id: p.id,
          rarity: classifyPokemonRarity(p.id, p.bst),
        }));
      const activeRadar =
        trainer.activeRadar && trainer.activeRadar.remainingUses > 0 && trainer.activeRadar.zoneId === selectedZone.id
          ? trainer.activeRadar
          : null;
      const pickedIds = pickWeightedWildIds(
        pool,
        count,
        selectedZone.allowedRarities,
        Math.random,
        selectedZone.rareBonusMult ?? 1,
        activeRadar ? { dexId: activeRadar.dexId, bonusMult: activeRadar.bonusMult } : null,
      );
      const candidates: PokemonWildEncounter[] = [];

      for (let i = 0; i < pickedIds.length; i += 1) {
        const pickedId = pickedIds[i]!;
        const detail = await fetchPokemonDetail(pickedId);
        const lv =
          selectedZone.minLv +
          Math.floor(Math.random() * (selectedZone.maxLv - selectedZone.minLv + 1));

        const statMap: Record<string, number> = {};
        for (const s of detail.stats) statMap[s.shortName.trim()] = s.value;
        const baseStats = {
          hp: statMap.HP ?? 50,
          atk: statMap.ATK ?? 55,
          def: statMap.DEF ?? 50,
          spa: statMap.SPA ?? 55,
          spd: statMap.SPD ?? 50,
          spe: statMap.SPE ?? 55,
        };
        const bst =
          baseStats.hp + baseStats.atk + baseStats.def + baseStats.spa + baseStats.spd + baseStats.spe;
        const rarity = classifyPokemonRarity(detail.id, bst);
        const nature = rollRandomNature();
        const ability = rollAbilityForDex(detail.id);
        const ivs = rollIvsForRarity(rarity);
        const radarShinyBoost =
          activeRadar && activeRadar.dexId === detail.id ? (activeRadar.shinyMult ?? 1) : 1;
        const isShiny = rollIsShiny(
          Math.random,
          getEffectiveShinyRate(trainer, detail.id) * radarShinyBoost,
        );
        const teraType = rollInitialTeraType(detail.types);
        const scaled = computeScaledStats(baseStats, lv, nature, ivs, undefined, rarity);

        const damagingMoves = detail.moves.filter((m) => (m.power ?? 0) > 0);
        const levelUpMoves = damagingMoves
          .filter((m) => m.level > 0 && m.level <= lv)
          .sort((a, b) => b.level - a.level);
        const movePool = [
          ...levelUpMoves,
          ...damagingMoves.filter((m) => !levelUpMoves.includes(m)),
        ];
        const chosenMoves: PokemonBattleMove[] = (
          movePool.length > 0 ? movePool : detail.moves
        )
          .slice(0, 4)
          .map((m) => ({
            name: m.name,
            type: m.type ?? detail.types[0] ?? 'normal',
            category: m.category ?? 'physical',
            power: m.power ?? 40,
            accuracy: m.accuracy ?? 100,
            pp: m.pp ?? 20,
            maxPp: m.pp ?? 20,
          }));

        if (chosenMoves.length === 0) {
          chosenMoves.push({
            name: 'tackle',
            type: 'normal',
            category: 'physical',
            power: 40,
            accuracy: 100,
            pp: 35,
            maxPp: 35,
          });
        }

        let nextEvolution: PokemonWildEncounter['nextEvolution'];
        let evolutionBranches: PokemonWildEncounter['evolutionBranches'];
        const BRANCHED_DEX_IDS = new Set([44, 61, 79, 133, 236, 265, 281, 290, 361, 366, 840, 924]);
        const curEvoIdx = detail.evolutions.findIndex((e) => e.id === detail.id);
        if (curEvoIdx >= 0 && BRANCHED_DEX_IDS.has(detail.id)) {
          const branchNodes = detail.evolutions.slice(curEvoIdx + 1, curEvoIdx + 9);
          if (branchNodes.length > 1) {
            const resolvedBranches = await Promise.all(
              branchNodes.map(async (bn) => {
                const bDetail = await fetchPokemonDetail(bn.id);
                const lvMatch = bn.trigger?.match(/Lv\s+(\d+)/i);
                const bStatMap: Record<string, number> = {};
                for (const s of bDetail.stats) bStatMap[s.shortName.trim()] = s.value;
                return {
                  dexId: bn.id,
                  name: bn.name,
                  types: [...bDetail.types],
                  minLevel: lvMatch ? Number(lvMatch[1]) : Math.max(lv + 5, 20),
                  trigger: bn.trigger,
                  baseStats: {
                    hp: bStatMap.HP ?? 65,
                    atk: bStatMap.ATK ?? 65,
                    def: bStatMap.DEF ?? 65,
                    spa: bStatMap.SPA ?? 65,
                    spd: bStatMap.SPD ?? 65,
                    spe: bStatMap.SPE ?? 65,
                  },
                };
              }),
            );
            evolutionBranches = resolvedBranches;
          }
        }
        if (!evolutionBranches) {
          const nextEvoNode = curEvoIdx >= 0 ? detail.evolutions[curEvoIdx + 1] : undefined;
          if (nextEvoNode) {
            const nextDetail = await fetchPokemonDetail(nextEvoNode.id);
            const lvMatch = nextEvoNode.trigger?.match(/Lv\s+(\d+)/i);
            const minLevel = lvMatch ? Number(lvMatch[1]) : Math.max(lv + 5, 20);
            const nStatMap: Record<string, number> = {};
            for (const s of nextDetail.stats) nStatMap[s.shortName.trim()] = s.value;
            nextEvolution = {
              dexId: nextEvoNode.id,
              name: nextEvoNode.name,
              types: [...nextDetail.types],
              minLevel,
              baseStats: {
                hp: nStatMap.HP ?? 65,
                atk: nStatMap.ATK ?? 65,
                def: nStatMap.DEF ?? 65,
                spa: nStatMap.SPA ?? 65,
                spd: nStatMap.SPD ?? 65,
                spe: nStatMap.SPE ?? 65,
              },
            };
          }
        }

        candidates.push(
          applyWildRarityBoost({
            uid: `wild-${detail.id}-${Date.now().toString(36)}-${i}`,
            dexId: detail.id,
            name: detail.name,
            types: [...detail.types],
            rarity,
            nature,
            ability,
            ivs,
            isShiny,
            level: lv,
            hp: scaled.maxHp,
            maxHp: scaled.maxHp,
            atk: scaled.atk,
            def: scaled.def,
            spa: scaled.spa,
            spd: scaled.spd,
            spe: scaled.spe,
            baseStats,
            moves: chosenMoves,
            catchRate: RARITY_CONFIG[rarity].catchRate,
            zoneId: selectedZone.id,
            teraType,
            nextEvolution,
            evolutionBranches,
          }),
        );
      }
      return candidates;
    },
    [selectedZone, trainer],
  );

  const handleQuickWildBattle = async () => {
    setBusy(true);
    try {
      const [encounter] = await buildWildCandidates(1);
      if (encounter) {
        await runAction({ type: 'start_pve', encounter });
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Không thể tạo trận PvE.',
      });
      setBusy(false);
    }
  };

  const handleExploreZone = async () => {
    setBusy(true);
    try {
      const candidates = await buildWildCandidates(6);
      await runAction({ type: 'explore_zone', zoneId: selectedZone.id, candidates });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Không thể Explore khu vực.',
      });
      setBusy(false);
    }
  };

  const handleSubmitPvpTurn = (action: PokemonPvpTurnAction) => {
    if (!pvpMatch || pvpMatch.status !== 'active') return;
    sendWs({ type: 'submit_turn', matchId: pvpMatch.matchId, action });
  };

  useEffect(() => {
    if (!pvpMatch || pvpMatch.status !== 'active') return;
    pvpTimeoutClaimedTurnRef.current = null;
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      const serverNow = now + pvpClockOffsetRef.current;
      if (serverNow >= pvpMatch.turnDeadlineMs && pvpTimeoutClaimedTurnRef.current !== pvpMatch.turn) {
        pvpTimeoutClaimedTurnRef.current = pvpMatch.turn;
        sendWs({ type: 'claim_afk_timeout', matchId: pvpMatch.matchId });
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [pvpMatch?.matchId, pvpMatch?.status, pvpMatch?.turn, pvpMatch?.turnDeadlineMs, sendWs]);

  const starterList = useMemo(() => Object.values(STARTER_PRESETS), []);
  const claimableCount = useMemo(() => {
    if (!trainer.starterChosen) return 0;
    const syncedQuests = syncQuestBoard(trainer.questBoard, nowMs).items;
    const questReady = syncedQuests.filter((q) => !q.claimed && q.progress >= q.target).length;
    const claimedDex = new Set(trainer.claimedDexMilestones ?? []);
    const dexReady = DEX_MILESTONES.filter(
      (ms) => trainer.caughtDexIds.length >= ms.threshold && !claimedDex.has(ms.threshold),
    ).length;
    return questReady + dexReady;
  }, [trainer.starterChosen, trainer.questBoard, trainer.claimedDexMilestones, trainer.caughtDexIds.length, nowMs]);

  return (
    <div className="flex h-full w-full overflow-hidden bg-base-100 font-mono text-[11px] text-base-content select-text">
      {/* LEFT 2/3 (or 100% when Pokedex is collapsed): ASCII Gameplay */}
      <section
        aria-label="Pokemon Runtime Console"
        className={`flex flex-col min-w-0 min-h-0 ${
          showPokedex ? 'w-full md:w-2/3 border-r border-base-300' : 'w-full'
        }`}
      >
        {/* Top VS CodeLens Header */}
        <div className="shrink-0 border-b border-base-300 bg-base-200 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-info/80">async</span>
            <span className="font-semibold">PokemonRuntime.Main()</span>
            {trainer.starterChosen && (
              <span className="text-base-content/60">
                // ¥{trainer.yen.toLocaleString('en-US')} | BP:{trainer.battlePoints ?? 0} | Cap: Lv.{levelCap} | ELO:{trainer.pvpElo ?? 1000} [{getPvpRankTier(trainer.pvpElo ?? 1000).tier}] | Red:{trainer.bag.redBall} | Master:{trainer.bag.masterBall} | W/L:{trainer.pvpWins}/{trainer.pvpLosses}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
            {trainer.starterChosen && (
              <div className="flex flex-wrap items-center gap-1 text-[10px]">
                {(
                  [
                    { id: 'pve', label: 'PvE Wild' },
                    { id: 'tower', label: `🗼 Tower (F${trainer.battleTowerBest ?? 0})` },
                    {
                      id: 'raid',
                      label:
                        (raidOverview?.claimableRaids?.length ?? 0) > 0
                          ? `🐉 Raid (${raidOverview!.claimableRaids.length}🎁)`
                          : '🐉 Raid Boss',
                    },
                    { id: 'quests', label: claimableCount > 0 ? `📋 Quests (${claimableCount})` : '📋 Quests' },
                    { id: 'trade', label: '🤝 Trade' },
                    { id: 'pvp', label: `PvP (${onlineTrainers.length})` },
                    { id: 'party', label: `Party (${trainer.party.length}/6)` },
                    { id: 'dispatch', label: `Dispatch (${trainer.dispatches?.length ?? 0}/${MAX_ACTIVE_DISPATCHES})` },
                    { id: 'farm', label: 'Berry Farm' },
                    { id: 'daycare', label: `🥚 Daycare (${trainer.eggs?.length ?? 0})` },
                    { id: 'bag', label: 'Bag' },
                    { id: 'mart', label: 'Mart & Center' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`border px-2 py-0.5 whitespace-nowrap ${
                      tab === item.id
                        ? 'border-primary/60 bg-primary/15 text-base-content font-semibold'
                        : 'border-base-300 bg-base-100 text-base-content/70 hover:bg-base-300/40'
                    }`}
                  >
                    {fmtUi(item.label)}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowPokedex((v) => !v)}
              className="border border-base-300 bg-base-100 px-2 py-0.5 whitespace-nowrap text-[10px] text-base-content/80 hover:bg-base-300/60"
            >
              {fmtUi(showPokedex ? 'Hide Pokedex »' : '« Show Pokedex')}
            </button>
          </div>
        </div>

        {/* Incoming PvP Challenge Banner */}
        {incomingChallenge && (
          <div className="shrink-0 border-b border-warning/50 bg-warning/10 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span>
              [PvP INVITE] <strong>{incomingChallenge.fromDisplayName}</strong> (Lead:{' '}
              {formatPokemonName(incomingChallenge.leadName)} Lv.{incomingChallenge.leadLevel}) đang gạ PvP!
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  sendWs({
                    type: 'respond_challenge',
                    challengeId: incomingChallenge.challengeId,
                    accept: true,
                  });
                  setIncomingChallenge(null);
                }}
                className="border border-success/60 bg-success/15 px-2 py-0.5 text-success font-semibold"
              >
                [Accept]
              </button>
              <button
                type="button"
                onClick={() => {
                  sendWs({
                    type: 'respond_challenge',
                    challengeId: incomingChallenge.challengeId,
                    accept: false,
                  });
                  setIncomingChallenge(null);
                }}
                className="border border-error/60 bg-error/10 px-2 py-0.5 text-error"
              >
                [Decline]
              </button>
            </div>
          </div>
        )}

        {/* Action Status Feedback */}
        {feedback && (
          <div
            className={`shrink-0 border-b px-3 py-1 flex items-center justify-between text-[10px] ${
              feedback.ok
                ? 'border-base-300 bg-base-200/40 text-base-content/85'
                : 'border-error/40 bg-error/10 text-error'
            }`}
          >
            <span>// {fmtUi(feedback.text)}</span>
            <button type="button" onClick={() => setFeedback(null)} className="opacity-60 hover:opacity-100">
              [x]
            </button>
          </div>
        )}

        {/* Main Scrollable Console Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
          {!trainer.starterChosen ? (
            /* Starter Kit Selection Screen */
            <div className="border border-base-300 bg-base-200/30 p-3 space-y-3 max-w-3xl">
              <div className="border-b border-base-300 pb-2">
                <div className="font-semibold text-base-content">
                  // InitTrainer(): Select 1 of 5 Starter Entities
                </div>
                <div className="text-[10px] text-base-content/60 mt-0.5">
                  Starter Kit included: <strong>5x Red Ball</strong> + <strong>1x Master Ball (100% catch)</strong> + <strong>2x Potion</strong> + <strong>5,000 ¥</strong>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {starterList.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void runAction({ type: 'choose_starter', starterId: st.id as PokemonStarterId })}
                    className="text-left border border-base-300 bg-base-100 p-2.5 hover:border-info/70 hover:bg-base-200/60 transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-info">
                        {formatDexId(st.dexId)} {formatPokemonName(st.name)}
                      </span>
                      <span className="text-[10px] text-base-content/60">Lv.5</span>
                    </div>
                    <div className="text-[10px] text-base-content/70">
                      // [{st.types.join(', ')}]
                    </div>
                    <div className="text-[10px] text-base-content/55">
                      HP:{st.baseStats.hp} ATK:{st.baseStats.atk} SPE:{st.baseStats.spe}
                    </div>
                    <div className="pt-1 text-[10px] text-success/85">
                      &gt; Select Starter()
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : tab === 'pve' ? (
            /* PvE Wild Encounter & Combat */
            <div className="space-y-3 max-w-4xl">
              {!trainer.activeEncounter ? (
                <div className="border border-base-300 bg-base-200/30 p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-2">
                    <span>// PvE Wild Encounter Scanner</span>
                    <span className="text-[10px] text-base-content/60">
                      Caught: {trainer.caughtDexIds.length}/1025 | PvE Wins: {trainer.pveWins}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-1">
                    {WILD_ZONES.map((z) => {
                      const boss = getWorldBoss(z.id);
                      const bossDefeated = defeatedBossSet.has(z.id);
                      const unlocked = isZoneUnlocked(trainer, z.id);
                      const reqBoss = boss?.requiresZoneId ? getWorldBoss(boss.requiresZoneId) : undefined;
                      const worldTier = getWorldTierIndex(z.id);
                      const worldAuraTiers = (['epic', 'legendary', 'mythical'] as const).filter((r) =>
                        z.allowedRarities.has(r),
                      );
                      const worldAuraSummary = worldAuraTiers
                        .map((r) => {
                          const m = getWildRarityWorldMultipliers(r, z.id);
                          return `${r.toUpperCase()} ×${m.hpMult} HP / ×${m.statMult} STAT / ×${m.speMult} SPE`;
                        })
                        .join(' | ');
                      return (
                        <button
                          key={z.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => unlocked && setSelectedZone(z)}
                          title={
                            unlocked
                              ? z.label
                              : `Chưa mở khóa — hãy hạ ${reqBoss?.bossName ?? 'Boss trước đó'} tại ${reqBoss?.zoneName ?? ''}`
                          }
                          className={`text-left border p-2 ${
                            !unlocked
                              ? 'border-base-300/60 bg-base-200/40 text-base-content/40 cursor-not-allowed'
                              : selectedZone.id === z.id
                                ? 'border-info/70 bg-info/10 text-base-content font-semibold'
                                : 'border-base-300 bg-base-100 text-base-content/75'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span>{z.label}</span>
                            <div className="flex items-center gap-1">
                              {worldTier >= 2 && worldAuraTiers.length > 0 && (
                                <span
                                  title={`World ${worldTier} Buff chỉ số hoang dã: ${worldAuraSummary}`}
                                  className="border border-error/50 bg-error/10 px-1 text-[9px] font-semibold text-error"
                                >
                                  {fmtUi(`⚡ W${worldTier} Aura`)}
                                </span>
                              )}
                              {(z.rareBonusMult ?? 1) > 1 && (
                                <span
                                  title={`Tỉ lệ gặp Pokémon hiếm (Rare+) tăng +${Math.round(((z.rareBonusMult ?? 1) - 1) * 100)}% tại khu vực này`}
                                  className="border border-purple-400/50 bg-purple-500/15 px-1 text-[9px] font-semibold text-purple-300"
                                >
                                  +{Math.round(((z.rareBonusMult ?? 1) - 1) * 100)}% Rare
                                </span>
                              )}
                              {!unlocked && (
                                <span className="border border-error/50 bg-error/10 px-1 text-[9px] font-bold text-error uppercase">
                                  LOCKED
                                </span>
                              )}
                            </div>
                          </div>
                          {boss && (
                            <div className="mt-0.5 text-[10px] font-normal flex items-center justify-between gap-2">
                              <span className="text-base-content/65">
                                {!unlocked
                                  ? `Cần hạ ${reqBoss?.bossName ?? 'Boss trước'} (${reqBoss?.zoneName ?? ''})`
                                  : boss.team && boss.team.length > 1
                                    ? `Boss: ${boss.bossName} (${boss.team.length} Pokémon — Ace: ${formatPokemonName(boss.pokemonName)} Lv.${boss.level})`
                                    : `Boss: ${boss.bossName} (${formatPokemonName(boss.pokemonName)} Lv.${boss.level})`}
                              </span>
                              <span className={bossDefeated ? 'text-success font-semibold' : 'text-warning'}>
                                {fmtUi(bossDefeated ? `[DEFEATED → Lv.${boss.unlocksCap}]` : `[Cap → Lv.${boss.unlocksCap}]`)}
                              </span>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy || !isZoneUnlocked(trainer, selectedZone.id)}
                      onClick={() => void handleQuickWildBattle()}
                      className="border border-info/70 bg-info/15 px-3 py-1.5 font-semibold text-base-content hover:bg-info/25 disabled:opacity-40"
                    >
                      [1] Quick Wild Battle ({selectedZone.label})
                    </button>
                    <button
                      type="button"
                      disabled={busy || !isZoneUnlocked(trainer, selectedZone.id)}
                      onClick={() => void handleExploreZone()}
                      className="border border-success/70 bg-success/15 px-3 py-1.5 font-semibold text-success hover:bg-success/25 disabled:opacity-40"
                    >
                      [2] World Explorer (List + Berry + EXP)
                    </button>
                    {(() => {
                      const zBoss = getWorldBoss(selectedZone.id);
                      if (!zBoss) return null;
                      const reqMissing = Boolean(zBoss.requiresZoneId && !defeatedBossSet.has(zBoss.requiresZoneId));
                      const alreadyDefeated = defeatedBossSet.has(selectedZone.id);
                      return (
                        <button
                          type="button"
                          disabled={busy || reqMissing}
                          onClick={() => void runAction({ type: 'challenge_boss', zoneId: selectedZone.id })}
                          title={
                            reqMissing
                              ? `Cần hạ Boss ở ${getWorldBoss(zBoss.requiresZoneId!)?.zoneName ?? zBoss.requiresZoneId} trước`
                              : `Thách đấu ${zBoss.bossName} để mở khóa Lv.${zBoss.unlocksCap}`
                          }
                          className="border border-error/70 bg-error/15 px-3 py-1.5 font-semibold text-error hover:bg-error/25 disabled:opacity-40"
                        >
                          [3]{' '}
                          {alreadyDefeated
                            ? `Re-Challenge ${zBoss.bossName}`
                            : zBoss.team && zBoss.team.length > 1
                              ? `Boss: ${zBoss.bossName} (${zBoss.team.length} Poke, Ace Lv.${zBoss.level})`
                              : `Boss: ${zBoss.bossName} (Lv.${zBoss.level})`}
                        </button>
                      );
                    })()}
                    {(() => {
                      const nextFloor = (trainer.battleTowerStreak ?? 0) + 1;
                      const towerPreview = getBattleTowerFloorProfile(nextFloor);
                      const isNextFirstClear = nextFloor > (trainer.battleTowerBest ?? 0);
                      const expectedBp = isNextFirstClear ? towerPreview.rewardBp : 1;
                      const ticketCount = trainer.bag.items?.[TOWER_TICKET_ITEM_KEY] ?? 0;
                      const needsTicket = nextFloor === 1;
                      const missingTicket = needsTicket && ticketCount <= 0;
                      return (
                        <>
                          <button
                            type="button"
                            disabled={busy || missingTicket}
                            onClick={() => void runAction({ type: 'start_battle_tower' })}
                            title={
                              missingTicket
                                ? `Cần 1x Tower Ticket (¥${TOWER_TICKET_PRICE_YEN.toLocaleString('en-US')}) để bắt đầu lượt leo Tháp từ Tầng 1`
                                : `Thử thách Tháp Vô Hạn Tầng #${nextFloor} (Lv.${towerPreview.enemyLevel}, ${towerPreview.teamSize} Pokémon, HP x${towerPreview.hpMultiplier}) — thưởng +${expectedBp} BP (${isNextFirstClear ? 'Vượt lần đầu' : 'Leo lại: 1 BP'})`
                            }
                            className="border border-purple-400/70 bg-purple-500/15 px-3 py-1.5 font-semibold text-purple-300 hover:bg-purple-500/25 disabled:opacity-40"
                          >
                            {fmtUi(
                              `[4] 🗼 Tower F${nextFloor} (Lv.${towerPreview.enemyLevel} · +${expectedBp} BP${needsTicket ? ` · Vé:${ticketCount}` : ' · Tiếp'})`,
                            )}
                          </button>
                          {missingTicket && (
                            <button
                              type="button"
                              disabled={busy || trainer.yen < TOWER_TICKET_PRICE_YEN}
                              onClick={() =>
                                void runAction({ type: 'buy_item', itemId: TOWER_TICKET_ITEM_KEY, qty: 1 })
                              }
                              title={`Mua 1x Tower Ticket (¥${TOWER_TICKET_PRICE_YEN.toLocaleString('en-US')}) — huề vốn tiền ở Tầng ${TOWER_TICKET_BREAK_EVEN_FLOOR}`}
                              className="border border-warning/70 bg-warning/15 px-2.5 py-1.5 font-semibold text-warning hover:bg-warning/25 disabled:opacity-40"
                            >
                              {fmtUi(`[🎫 Mua Vé (¥${TOWER_TICKET_PRICE_YEN.toLocaleString('en-US')})]`)}
                            </button>
                          )}
                        </>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => setTab('tower')}
                      title="Xem chi tiết Tháp Vô Hạn & Bảng Xếp Hạng Leo Tháp"
                      className="border border-purple-400/50 bg-base-100 px-2.5 py-1.5 text-purple-300 hover:bg-purple-500/15"
                    >
                      {fmtUi('[🏆 BXH Tháp]')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction({ type: 'heal_center' })}
                      className="border border-base-300 bg-base-100 px-3 py-1.5 text-base-content/80 hover:bg-base-200"
                    >
                      [PokéCenter Heal All]
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction({
                          type: 'toggle_qol_setting',
                          key: 'autoHealAfterPve',
                          value: !(trainer.qolSettings?.autoHealAfterPve ?? false),
                        })
                      }
                      title="Tự động hồi 100% HP & PP đội hình ngay sau khi thắng Wild PvE"
                      className={`border px-2.5 py-1.5 text-[10px] font-semibold ${
                        trainer.qolSettings?.autoHealAfterPve
                          ? 'border-success/70 bg-success/15 text-success'
                          : 'border-base-300 bg-base-100 text-base-content/70 hover:border-success/50'
                      }`}
                    >
                      {fmtUi(`[🏥 Auto-Heal PvE: ${trainer.qolSettings?.autoHealAfterPve ? 'ON' : 'OFF'}]`)}
                    </button>
                  </div>

                  <div className="border border-base-300/80 bg-base-100 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-info">{fmtUi('📡 Poké Radar / Shiny Lure:')}</span>
                      {trainer.activeRadar && trainer.activeRadar.remainingUses > 0 ? (
                        <span className="border border-success/60 bg-success/15 px-1.5 py-0.5 text-success font-semibold">
                          Đang khóa {formatDexId(trainer.activeRadar.dexId)}{' '}
                          {formatPokemonName(trainer.activeRadar.pokemonName)} @ {trainer.activeRadar.zoneId} ·{' '}
                          {trainer.activeRadar.remainingUses} lượt (×{trainer.activeRadar.bonusMult} gặp
                          {(trainer.activeRadar.shinyMult ?? 1) > 1 ? `, ×${trainer.activeRadar.shinyMult} Shiny` : ''})
                        </span>
                      ) : (
                        <span className="text-base-content/60">
                          Chưa kích hoạt (Radar x{trainer.bag.items?.['poke-radar'] ?? 0} · Lure x
                          {trainer.bag.items?.['shiny-lure'] ?? 0})
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <input
                        type="number"
                        min={1}
                        max={selectedZone.maxDexId}
                        value={radarDexInput}
                        onChange={(e) => setRadarDexInput(e.target.value)}
                        title="Nhập National Dex ID muốn săn (ví dụ 133 = Eevee, 149 = Dragonite)"
                        className="w-20 border border-base-300 bg-base-100 px-1.5 py-0.5 text-[10px] outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy || (trainer.bag.items?.['poke-radar'] ?? 0) <= 0}
                        onClick={() => {
                          const targetDexId = Math.max(1, Number.parseInt(radarDexInput, 10) || 1);
                          void runAction({
                            type: 'activate_radar',
                            itemKey: 'poke-radar',
                            zoneId: selectedZone.id,
                            dexId: targetDexId,
                            pokemonName: `#${targetDexId}`,
                          });
                        }}
                        className="border border-info/60 bg-info/10 px-2 py-0.5 text-[10px] text-info font-semibold disabled:opacity-40"
                      >
                        Dùng Radar ({trainer.bag.items?.['poke-radar'] ?? 0})
                      </button>
                      <button
                        type="button"
                        disabled={busy || (trainer.bag.items?.['shiny-lure'] ?? 0) <= 0}
                        onClick={() => {
                          const targetDexId = Math.max(1, Number.parseInt(radarDexInput, 10) || 1);
                          void runAction({
                            type: 'activate_radar',
                            itemKey: 'shiny-lure',
                            zoneId: selectedZone.id,
                            dexId: targetDexId,
                            pokemonName: `#${targetDexId}`,
                          });
                        }}
                        className="border border-warning/70 bg-warning/15 px-2 py-0.5 text-[10px] text-warning font-semibold disabled:opacity-40"
                      >
                        Dùng Shiny Lure ({trainer.bag.items?.['shiny-lure'] ?? 0})
                      </button>
                    </div>
                  </div>

                  {(trainer.hasShinyCharm || (trainer.shinyChainCount ?? 0) > 0) && (
                    <div className="flex flex-wrap items-center gap-2 text-[10px]">
                      {trainer.hasShinyCharm && (
                        <span className="border border-purple-400/60 bg-purple-500/15 px-1.5 py-0.5 text-purple-300 font-semibold">
                          {fmtUi('🔮 Shiny Charm Active (3x Shiny)')}
                        </span>
                      )}
                      {(trainer.shinyChainCount ?? 0) > 0 && trainer.shinyChainDexId && (
                        <span className="border border-warning/60 bg-warning/10 px-1.5 py-0.5 text-warning font-semibold">
                          {fmtUi(`✨ Shiny Chain ${formatDexId(trainer.shinyChainDexId)}: ${trainer.shinyChainCount} liên tiếp`)}
                        </span>
                      )}
                    </div>
                  )}

                  {(trainer.towerLootLogs?.length ?? 0) > 0 && (() => {
                    const latestLoot = trainer.towerLootLogs![0]!;
                    return (
                      <div className="border border-purple-400/50 bg-purple-500/10 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                        <div className="min-w-0">
                          <span className="font-semibold text-purple-300">
                            {fmtUi(`🎁 Vừa nhặt tại Tháp F#${latestLoot.floor}:`)}
                          </span>{' '}
                          <span className="text-base-content/85">
                            {fmtUi(`+${latestLoot.bp} BP · ${latestLoot.items.map((it) => `${it.name} x${it.qty}`).join(', ')}`)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTab('tower')}
                          className="shrink-0 border border-purple-400/60 bg-base-100 px-2 py-0.5 text-[9px] text-purple-300 hover:bg-purple-500/15"
                        >
                          [Nhật ký Tháp ({trainer.towerLootLogs!.length})]
                        </button>
                      </div>
                    );
                  })()}

                  {/* Spotted Wild Pokémon List from World Explorer */}
                  {(trainer.spottedWild?.length ?? 0) > 0 && (
                    <div className="border border-base-300 bg-base-100 p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-[10px] text-base-content/65">
                        <span>// Spotted Entities ({trainer.spottedWild?.length ?? 0}) — Chọn Pokémon để đánh:</span>
                        <span>22% Ambush Risk on Explore</span>
                      </div>
                      <div className="divide-y divide-base-300/50 border border-base-300">
                        {trainer.spottedWild?.map((sp) => (
                          <div key={sp.uid} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-base-content/50">{formatDexId(sp.dexId)}</span>{' '}
                              <span className="font-semibold">{formatPokemonName(sp.name)}</span>{' '}
                              <span className="text-info">Lv.{sp.level}</span>{' '}
                              <span className="text-[10px] text-base-content/60">[{sp.types.join('/')}]</span>{' '}
                              {sp.rarity && (
                                <span
                                  className={`inline-flex items-center rounded-sm border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider leading-none ${RARITY_BADGE_CLASS[sp.rarity]}`}
                                >
                                  {sp.rarity}
                                </span>
                              )}
                              {sp.rarity && (sp.wildBoosted || isWildRarityBoosted(sp.rarity)) && (() => {
                                const aura = getWildRarityWorldMultipliers(sp.rarity, sp.zoneId);
                                return (
                                  <span
                                    title={`Wild W${aura.worldTier} ${sp.rarity.toUpperCase()} Aura: HP ×${aura.hpMult} · STAT ×${aura.statMult} · SPE ×${aura.speMult}`}
                                    className="ml-1 inline-flex items-center rounded-sm border border-error/60 bg-error/15 px-1 py-0.5 text-[8px] font-bold uppercase tracking-wider text-error leading-none"
                                  >
                                    {fmtUi(`⚡ W${aura.worldTier} ×${aura.hpMult}`)}
                                  </span>
                                );
                              })()}
                            </div>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void runAction({ type: 'engage_spotted', uid: sp.uid })}
                              className="border border-warning/60 bg-warning/10 px-2.5 py-0.5 text-[10px] text-warning font-semibold hover:bg-warning/20 disabled:opacity-40"
                            >
                              [Battle]
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Active PvE Battle Console */
                <div className="space-y-3">
                  {/* Turn Order & Combat Feed Banner */}
                  {activeLead && (
                    <div className="border border-base-300 bg-base-200/40 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                      <div className="flex items-center gap-2">
                        <span
                          className={`border px-1.5 py-0.5 font-semibold ${
                            activeLead.spe >= trainer.activeEncounter.spe
                              ? 'border-success/60 bg-success/10 text-success'
                              : 'border-warning/60 bg-warning/10 text-warning'
                          }`}
                        >
                          {fmtUi(
                            activeLead.spe >= trainer.activeEncounter.spe
                              ? `⚡ Đánh trước (SPE ${activeLead.spe} ≥ ${trainer.activeEncounter.spe})`
                              : `🐢 Đánh sau (SPE ${activeLead.spe} < ${trainer.activeEncounter.spe})`,
                          )}
                        </span>
                        <span className="text-base-content/60">
                          ATK:{activeLead.atk} DEF:{activeLead.def} SPA:{activeLead.spa} SPD:{activeLead.spd}
                        </span>
                      </div>
                      <span className="text-base-content/60">
                        EXP: {activeLead.exp}/{activeLead.nextLevelExp}
                      </span>
                    </div>
                  )}

                  <TeamEffectBadgeBar
                    label="Hiệu ứng trận & đội"
                    badges={buildTeamEffectBadges({
                      party: trainer.party,
                      weather: trainer.battleField?.weather,
                      weatherTurns: trainer.battleField?.weatherTurns,
                      terrain: trainer.battleField?.terrain,
                      terrainTurns: trainer.battleField?.terrainTurns,
                      side: trainer.battleField?.playerSide,
                      hasShinyCharm: trainer.hasShinyCharm,
                      hasExpCharm: trainer.hasExpCharm,
                      hasAmuletCrown: trainer.hasAmuletCrown,
                      dispatchedUids: getDispatchedUidSet(trainer),
                      levelCap,
                    })}
                  />
                  <TeamEffectBadgeBar
                    label="Sân đối thủ"
                    badges={buildTeamEffectBadges({
                      party: [],
                      side: trainer.battleField?.enemySide,
                    })}
                  />

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {/* Player Active Pokemon */}
                    {activeLead && (
                      <div className="border border-base-300 bg-base-200/25 p-2.5 space-y-1.5">
                        <PokemonEffectBadgeBar
                          badges={buildPokemonEffectBadges({
                            dexId: activeLead.dexId,
                            name: activeLead.name,
                            status: activeLead.status,
                            statusTurns: activeLead.statusTurns,
                            stages: trainer.battleField?.playerStages,
                            volatile: trainer.battleField?.playerVolatile,
                            isProtected: trainer.battleField?.playerProtected,
                            isMega: activeLead.isMega,
                            ability: activeLead.ability,
                            heldItem: activeLead.heldItem,
                            weather: trainer.battleField?.weather,
                            terrain: trainer.battleField?.terrain,
                            isFainted: activeLead.hp <= 0,
                          })}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-semibold text-info">
                            YOU:{' '}
                            {activeLead.nickname
                              ? `${activeLead.nickname} (${formatPokemonName(activeLead.name)})`
                              : formatPokemonName(activeLead.name)}{' '}
                            Lv.{activeLead.level}
                            {activeLead.isShiny && (
                              <span className="ml-1 border border-warning bg-warning/20 px-1 text-[8px] font-bold text-warning">
                                {fmtUi('★ SHINY')}
                              </span>
                            )}
                            {trainer.battleField?.playerTerastallized && trainer.battleField.playerTeraType && (
                              <span className="ml-1 border border-cyan-400 bg-cyan-500/20 px-1 text-[8px] font-bold text-cyan-300 uppercase">
                                {fmtUi(`💎 TERA ${trainer.battleField.playerTeraType}`)}
                              </span>
                            )}
                          </span>
                          <span className="text-[10px] text-base-content/60">
                            [
                            {trainer.battleField?.playerTerastallized && trainer.battleField.playerTeraType
                              ? `TERA ${trainer.battleField.playerTeraType.toUpperCase()}`
                              : activeLead.types.join('/')}
                            ]
                            {!trainer.battleField?.playerTerastallized && activeLead.teraType
                              ? fmtUi(` · 💎${activeLead.teraType.toUpperCase()}`)
                              : ''}
                          </span>
                        </div>
                        <div className="text-[11px]">
                          <span
                            className={
                              activeLead.hp / activeLead.maxHp > 0.5
                                ? 'text-success'
                                : activeLead.hp / activeLead.maxHp > 0.2
                                  ? 'text-warning'
                                  : 'text-error'
                            }
                          >
                            {fmtUi(buildHpBar(activeLead.hp, activeLead.maxHp))}
                          </span>{' '}
                          <span>
                            {activeLead.hp}/{activeLead.maxHp} HP
                          </span>
                        </div>
                        <PokemonAsciiAvatar
                          dexId={activeLead.dexId}
                          name={activeLead.name}
                          isShiny={activeLead.isShiny}
                          ascii={playerAscii ?? getFallbackAsciiPortrait(activeLead.dexId, activeLead.name)}
                          preClassName="overflow-x-auto border border-base-300/60 bg-base-100 p-1.5 text-[8px] leading-[1.0] text-base-content/70"
                        />
                        {trainer.party.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-base-300/60">
                            <span className="text-[9px] text-base-content/60">Đổi:</span>
                            {trainer.party.map((mon, idx) => {
                              const compactStatus = formatCompactStatusIcon(mon.status);
                              return (
                                <button
                                  key={mon.uid}
                                  type="button"
                                  disabled={
                                    busy ||
                                    idx === trainer.activePartyIndex ||
                                    mon.hp <= 0 ||
                                    mon.level > levelCap ||
                                    getDispatchedUidSet(trainer).has(mon.uid)
                                  }
                                  onClick={() => void runAction({ type: 'pve_switch', partyIndex: idx })}
                                  className={`border px-1.5 py-0.5 text-[9px] disabled:opacity-35 ${
                                    idx === trainer.activePartyIndex
                                      ? 'border-info bg-info/15 text-info font-semibold'
                                      : 'border-base-300 bg-base-100 hover:border-info/60'
                                  }`}
                                >
                                  {formatPokemonName(mon.name)} Lv.{mon.level} ({mon.hp}/{mon.maxHp})
                                  {compactStatus ? ` ${fmtUi(compactStatus)}` : ''}
                                  {mon.isMega ? fmtUi(' ⚡M') : ''}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Wild Enemy */}
                    <div className="border border-base-300 bg-base-200/25 p-2.5 space-y-1.5">
                      <PokemonEffectBadgeBar
                        badges={buildPokemonEffectBadges({
                          dexId: trainer.activeEncounter.dexId,
                          name: trainer.activeEncounter.name,
                          status: trainer.activeEncounter.status,
                          statusTurns: trainer.activeEncounter.statusTurns,
                          stages: trainer.battleField?.enemyStages,
                          volatile: trainer.battleField?.enemyVolatile,
                          isProtected: trainer.battleField?.enemyProtected,
                          ability: trainer.activeEncounter.ability,
                          heldItem: trainer.activeEncounter.heldItem,
                          weather: trainer.battleField?.weather,
                          terrain: trainer.battleField?.terrain,
                          isFainted: trainer.activeEncounter.hp <= 0,
                        })}
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-warning">
                          <span className="mr-1.5 border border-base-300 bg-base-100 px-1 text-[9px] text-base-content/75">
                            Turn #{trainer.battleField?.battleTurn ?? 1}
                          </span>
                          {fmtUi(
                            trainer.activeEncounter.isMirrorPvp
                              ? `🤖 MIRROR PVP (${trainer.activeEncounter.bossTitle ?? 'AI'} · NO ELO): `
                              : trainer.activeEncounter.isTower
                                ? `TOWER #${trainer.activeEncounter.towerFloor ?? 1}: `
                                : trainer.activeEncounter.isBoss
                                  ? `BOSS (${trainer.activeEncounter.bossTitle}): `
                                  : (trainer.activeEncounter.bossPartyTotal ?? 1) > 1
                                    ? `AMBUSH ×${trainer.activeEncounter.bossPartyTotal}: `
                                    : 'WILD: ',
                          )}
                          {formatPokemonName(trainer.activeEncounter.name)} Lv.{trainer.activeEncounter.level}
                          {trainer.activeEncounter.isMirrorPvp && (
                            <span className="ml-1 border border-error/70 bg-error/15 px-1 text-[8px] font-bold text-error uppercase">
                              0 ELO
                            </span>
                          )}
                          {trainer.activeEncounter.isShiny && (
                            <span className="ml-1 border border-warning bg-warning/20 px-1 text-[8px] font-bold text-warning">
                              {fmtUi('★ SHINY')}
                            </span>
                          )}
                          {trainer.battleField?.enemyTerastallized && trainer.battleField.enemyTeraType && (
                            <span className="ml-1 border border-cyan-400 bg-cyan-500/20 px-1 text-[8px] font-bold text-cyan-300 uppercase">
                              {fmtUi(`💎 TERA ${trainer.battleField.enemyTeraType}`)}
                            </span>
                          )}
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          {trainer.activeEncounter.rarity && (
                            <span
                              className={`inline-flex items-center rounded-sm border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider leading-none ${RARITY_BADGE_CLASS[trainer.activeEncounter.rarity]}`}
                            >
                              {trainer.activeEncounter.rarity}
                            </span>
                          )}
                          {!trainer.activeEncounter.isBoss &&
                            !trainer.activeEncounter.isTower &&
                            !trainer.activeEncounter.isMirrorPvp &&
                            trainer.activeEncounter.rarity &&
                            (trainer.activeEncounter.wildBoosted ||
                              isWildRarityBoosted(trainer.activeEncounter.rarity)) && (() => {
                              const aura = getWildRarityWorldMultipliers(
                                trainer.activeEncounter.rarity,
                                trainer.activeEncounter.zoneId,
                              );
                              return (
                                <span
                                  title={`Khí chất hoang dã W${aura.worldTier} ${trainer.activeEncounter.rarity.toUpperCase()} — SPE ×${aura.speMult}, AI thông minh & tăng chỉ số theo World`}
                                  className="inline-flex items-center rounded-sm border border-error/70 bg-error/15 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-error leading-none"
                                >
                                  {fmtUi(`⚡ W${aura.worldTier} ×${aura.hpMult} HP / ×${aura.statMult} STAT`)}
                                </span>
                              );
                            })()}
                          <span className="text-[10px] text-base-content/60">
                            [
                            {trainer.battleField?.enemyTerastallized && trainer.battleField.enemyTeraType
                              ? `TERA ${trainer.battleField.enemyTeraType.toUpperCase()}`
                              : trainer.activeEncounter.types.join('/')}
                            ]
                          </span>
                          {trainer.activeEncounter.nature && (
                            <span className="text-[9px] text-info">
                              {formatNatureTag(trainer.activeEncounter.nature)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-[11px]">
                        <span
                          className={
                            trainer.activeEncounter.hp / trainer.activeEncounter.maxHp > 0.5
                              ? 'text-warning'
                              : 'text-error'
                          }
                        >
                          {fmtUi(buildHpBar(trainer.activeEncounter.hp, trainer.activeEncounter.maxHp))}
                        </span>{' '}
                        <span>
                          {trainer.activeEncounter.hp}/{trainer.activeEncounter.maxHp} HP
                        </span>
                      </div>
                      <PokemonAsciiAvatar
                        dexId={trainer.activeEncounter.dexId}
                        name={trainer.activeEncounter.name}
                        isShiny={trainer.activeEncounter.isShiny}
                        ascii={
                          enemyAscii ??
                          getFallbackAsciiPortrait(
                            trainer.activeEncounter.dexId,
                            trainer.activeEncounter.name,
                          )
                        }
                        preClassName="overflow-x-auto border border-base-300/60 bg-base-100 p-1.5 text-[8px] leading-[1.0] text-base-content/70"
                      />
                      {(trainer.activeEncounter.bossPartyTotal ?? 1) > 1 && (
                        <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-base-300/60">
                          <span className="text-[9px] text-warning font-semibold">
                            {trainer.activeEncounter.isMirrorPvp
                              ? 'Đội Mirror'
                              : trainer.activeEncounter.isTower
                                ? 'Đội Tháp'
                                : trainer.activeEncounter.isBoss
                                  ? 'Đội Boss'
                                  : 'Bầy Ambush'}{' '}
                            (
                            {1 + (trainer.activeEncounter.bossQueue?.length ?? 0)}/
                            {trainer.activeEncounter.bossPartyTotal} còn lại):
                          </span>
                          <span className="border border-warning bg-warning/15 px-1.5 py-0.5 text-[9px] font-semibold text-warning">
                            {fmtUi(`● ${formatPokemonName(trainer.activeEncounter.name)} Lv.${trainer.activeEncounter.level}`)}
                          </span>
                          {(trainer.activeEncounter.bossQueue ?? []).map((queued) => (
                            <span
                              key={queued.uid}
                              className="border border-base-300 bg-base-100 px-1.5 py-0.5 text-[9px] text-base-content/70"
                            >
                              {formatPokemonName(queued.name)} Lv.{queued.level}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Live Turn-by-Turn Combat Log */}
                  {trainer.logs.length > 0 && (
                    <div className="border border-base-300 bg-base-100 px-2.5 py-1.5 space-y-0.5 text-[10px]">
                      <div className="text-base-content/50">// Battle Feed (Lượt gần nhất):</div>
                      {trainer.logs.slice(0, 4).map((entry, i) => (
                        <div
                          key={`${i}-${entry.slice(0, 12)}`}
                          className={i === 0 ? 'text-base-content font-semibold' : 'text-base-content/65'}
                        >
                          &gt; {fmtUi(entry)}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Combat Commands */}
                  {activeLead && (() => {
                    const effectiveAttackerTypes =
                      trainer.battleField?.playerTerastallized && trainer.battleField.playerTeraType
                        ? Array.from(new Set([...activeLead.types, trainer.battleField.playerTeraType]))
                        : activeLead.types;
                    const effectiveOpponentTypes =
                      trainer.battleField?.enemyTerastallized && trainer.battleField.enemyTeraType
                        ? [trainer.battleField.enemyTeraType]
                        : trainer.activeEncounter?.types ?? [];
                    const catchContext = {
                      battleTurn: trainer.battleField?.battleTurn ?? 1,
                      caughtDexIds: trainer.caughtDexIds,
                      nowMs,
                    };
                    const ownedBallInputs = [
                      { key: 'redBall', name: 'Red Ball', qty: trainer.bag.redBall, buyYen: POKEMON_SHOP_PRICES.redBall, fallbackMult: 1.0 },
                      { key: 'greatBall', name: 'Great Ball', qty: trainer.bag.greatBall, buyYen: POKEMON_SHOP_PRICES.greatBall, fallbackMult: 1.5 },
                      { key: 'masterBall', name: 'Master Ball', qty: trainer.bag.masterBall, buyYen: Number.MAX_SAFE_INTEGER, fallbackMult: 255 },
                      ...Object.entries(trainer.bag.items ?? {})
                        .filter(([k, qty]) => qty > 0 && BAG_ITEM_CATALOG[k]?.kind === 'ball')
                        .map(([k, qty]) => ({
                          key: k,
                          name: BAG_ITEM_CATALOG[k]!.name,
                          qty,
                          buyYen: BAG_ITEM_CATALOG[k]!.buyYen,
                          fallbackMult: BAG_ITEM_CATALOG[k]!.catchMult ?? 1.0,
                        })),
                    ];
                    const ballSuggestion = suggestOptimalCatchBalls(
                      trainer.activeEncounter,
                      ownedBallInputs,
                      catchContext,
                    );
                    const estimateBallPct = (ballKey: string) => {
                      const cached = ballSuggestion.evaluatedByKey[ballKey];
                      if (cached) {
                        return { pct: cached.pct, mult: cached.mult, reason: cached.reason };
                      }
                      const res = computeCatchProbability(
                        trainer.activeEncounter!,
                        ballKey,
                        catchContext,
                        BAG_ITEM_CATALOG[ballKey]?.catchMult ?? 1.0,
                      );
                      return { pct: res.pct, mult: res.mult, reason: res.reason };
                    };
                    const isWildCatchable = !Boolean(
                      trainer.activeEncounter.isBoss ||
                        trainer.activeEncounter.isTower ||
                        trainer.activeEncounter.isMirrorPvp,
                    );
                    const ballBlinkSet = new Set(ballSuggestion.blinkingKeys);
                    const ballBtnClass = (ballKey: string, defaultClass: string, disabledBall: boolean) => {
                      if (disabledBall || !ballBlinkSet.has(ballKey)) {
                        return defaultClass;
                      }
                      const isMaster = ballKey === 'masterBall' || ballKey === 'master-ball';
                      return isMaster
                        ? 'vs-ball-suggest-blink border-2 border-warning bg-warning/25 px-2 py-0.5 text-[10px] font-bold text-warning'
                        : 'vs-ball-suggest-blink border-2 border-success bg-success/25 px-2 py-0.5 text-[10px] font-bold text-success';
                    };
                    return (
                      <div className="border border-base-300 bg-base-200/30 p-2.5 space-y-2">
                        <div className="text-[10px] text-base-content/60">// FIGHT (Select Skill):</div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {activeLead.moves.map((mv, idx) => (
                            <BattleSkillButton
                              key={`${mv.name}-${idx}`}
                              move={mv}
                              attackerTypes={effectiveAttackerTypes}
                              opponentTypes={effectiveOpponentTypes}
                              disabled={busy || mv.pp <= 0 || activeLead.hp <= 0}
                              effectText={moveEffects[mv.name]}
                              onClick={() => void runAction({ type: 'pve_fight', moveIndex: idx })}
                            />
                          ))}
                        </div>

                        {isWildCatchable && ballSuggestion.bannerText && (
                          <div
                            className={`border px-2 py-1 text-[10px] font-semibold flex flex-wrap items-center justify-between gap-1 ${
                              ballSuggestion.blinkingKeys.length > 0
                                ? 'border-success/70 bg-success/10 text-success'
                                : 'border-warning/60 bg-warning/10 text-warning'
                            }`}
                          >
                            <span>{fmtUi(ballSuggestion.bannerText)}</span>
                            {ballSuggestion.blinkingKeys.length > 0 && (
                              <span className="text-[9px] uppercase tracking-wider opacity-85">
                                {fmtUi('Bóng nhấp nháy = Tối ưu')}
                              </span>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-base-300/60">
                          <span className="text-[10px] text-base-content/60">TACTIC / BALL / HEAL:</span>
                          {!trainer.battleField?.playerTerastallized && (() => {
                            const teraOrbCount = trainer.bag.items?.[TERA_ORB_ITEM_KEY] ?? 0;
                            const teraLabel = (activeLead.teraType ?? activeLead.types[0] ?? 'normal').toUpperCase();
                            return (
                              <button
                                type="button"
                                disabled={busy || activeLead.hp <= 0 || teraOrbCount <= 0}
                                onClick={() => void runAction({ type: 'pve_terastallize' })}
                                title={
                                  teraOrbCount <= 0
                                    ? `Cần 1x Tera Orb (mua tại Mart ${TERA_ORB_PRICE_YEN.toLocaleString('en-US')} ¥ hoặc BP Shop 3 BP) để kích hoạt Terastal!`
                                    : `Tiêu hao 1x Tera Orb → hệ ${teraLabel} (x2.0 STAB nếu trùng hệ gốc, x1.5 hệ Tera, đổi hệ phòng thủ 1 lần/trận)`
                                }
                                className="border border-cyan-400/80 bg-cyan-500/20 px-2 py-0.5 text-[10px] text-cyan-300 font-bold hover:bg-cyan-500/30 disabled:opacity-35"
                              >
                                {fmtUi(`💎 TERASTAL (${teraLabel} · x${teraOrbCount})`)}
                              </button>
                            );
                          })()}
                          {(() => {
                            const megaSpec = getMatchingMegaStone(activeLead);
                            if (!megaSpec) return null;
                            return (
                              <button
                                type="button"
                                disabled={busy || activeLead.hp <= 0}
                                onClick={() => void runAction({ type: 'pve_mega_evolve' })}
                                className="border border-warning bg-warning/20 px-2 py-0.5 text-[10px] text-warning font-bold hover:bg-warning/30 disabled:opacity-35"
                              >
                                {fmtUi(`⚡ MEGA EVOLVE → ${megaSpec.megaName}`)}
                              </button>
                            );
                          })()}
                          <button
                            type="button"
                            disabled={busy || activeLead.hp <= 0}
                            onClick={() => void runAction({ type: 'pve_guard' })}
                            title="Đỡ đòn (giảm 50% sát thương nhận), hồi +12% HP & +2 PP tất cả chiêu"
                            className="border border-info/60 bg-info/10 px-2 py-0.5 text-[10px] text-info font-semibold disabled:opacity-35"
                          >
                            Guard (+HP/+2 PP)
                          </button>
                          <button
                            type="button"
                            disabled={busy || activeLead.hp <= 0 || trainer.bag.redBall <= 0 || !isWildCatchable}
                            onClick={() => void runAction({ type: 'pve_throw_ball', ballType: 'redBall' })}
                            title={`Tỉ lệ bắt ước tính: ~${estimateBallPct('redBall').pct}%`}
                            className={ballBtnClass(
                              'redBall',
                              'border border-error/50 bg-error/10 px-2 py-0.5 text-[10px] disabled:opacity-35',
                              busy || activeLead.hp <= 0 || trainer.bag.redBall <= 0 || !isWildCatchable,
                            )}
                          >
                            {ballSuggestion.bestKey === 'redBall' ? '★ ' : ''}Red Ball ({trainer.bag.redBall}) · ~
                            {estimateBallPct('redBall').pct}%
                          </button>
                          <button
                            type="button"
                            disabled={busy || activeLead.hp <= 0 || trainer.bag.greatBall <= 0 || !isWildCatchable}
                            onClick={() => void runAction({ type: 'pve_throw_ball', ballType: 'greatBall' })}
                            title={`Tỉ lệ bắt ước tính: ~${estimateBallPct('greatBall').pct}%`}
                            className={ballBtnClass(
                              'greatBall',
                              'border border-info/50 bg-info/10 px-2 py-0.5 text-[10px] disabled:opacity-35',
                              busy || activeLead.hp <= 0 || trainer.bag.greatBall <= 0 || !isWildCatchable,
                            )}
                          >
                            {ballSuggestion.bestKey === 'greatBall' ? '★ ' : ''}Great Ball ({trainer.bag.greatBall}) · ~
                            {estimateBallPct('greatBall').pct}%
                          </button>
                          <button
                            type="button"
                            disabled={busy || activeLead.hp <= 0 || trainer.bag.masterBall <= 0 || !isWildCatchable}
                            onClick={() => void runAction({ type: 'pve_throw_ball', ballType: 'masterBall' })}
                            className={ballBtnClass(
                              'masterBall',
                              'border border-warning/60 bg-warning/15 px-2 py-0.5 text-[10px] font-semibold disabled:opacity-35',
                              busy || activeLead.hp <= 0 || trainer.bag.masterBall <= 0 || !isWildCatchable,
                            )}
                          >
                            {ballSuggestion.bestKey === 'masterBall' ? '★ ' : ''}Master Ball ({trainer.bag.masterBall}) · 100%
                          </button>
                          {Object.entries(trainer.bag.items ?? {})
                            .filter(([k, qty]) => qty > 0 && BAG_ITEM_CATALOG[k]?.kind === 'ball')
                            .map(([k, qty]) => {
                              const est = estimateBallPct(k);
                              const disabledDyn = busy || activeLead.hp <= 0 || !isWildCatchable;
                              return (
                                <button
                                  key={k}
                                  type="button"
                                  disabled={disabledDyn}
                                  onClick={() => void runAction({ type: 'pve_throw_ball', ballType: k })}
                                  title={`${BAG_ITEM_CATALOG[k]!.description} | Tỉ lệ bắt hiện tại: ~${est.pct}% (${est.reason ?? `×${est.mult}`})`}
                                  className={ballBtnClass(
                                    k,
                                    'border border-info/50 bg-info/10 px-2 py-0.5 text-[10px] disabled:opacity-35',
                                    disabledDyn,
                                  )}
                                >
                                  {ballSuggestion.bestKey === k ? '★ ' : ''}
                                  {BAG_ITEM_CATALOG[k]!.name} ({qty}) · ~{est.pct}%
                                  {est.reason ? ` [${est.reason}]` : ''}
                                </button>
                              );
                            })}
                        <button
                          type="button"
                          disabled={
                            busy ||
                            activeLead.hp <= 0 ||
                            trainer.bag.potion <= 0 ||
                            activeLead.hp >= activeLead.maxHp
                          }
                          onClick={() => void runAction({ type: 'pve_use_item', itemKey: 'potion' })}
                          className="border border-success/50 bg-success/10 px-2 py-0.5 text-[10px] disabled:opacity-35"
                        >
                          Potion ({trainer.bag.potion})
                        </button>
                        {(trainer.bag.superPotion ?? 0) > 0 && (
                          <button
                            type="button"
                            disabled={busy || activeLead.hp <= 0 || activeLead.hp >= activeLead.maxHp}
                            onClick={() => void runAction({ type: 'pve_use_item', itemKey: 'superPotion' })}
                            className="border border-success/60 bg-success/15 px-2 py-0.5 text-[10px] text-success disabled:opacity-35"
                          >
                            Super Potion ({trainer.bag.superPotion})
                          </button>
                        )}
                        {(trainer.bag.berries?.['oran-berry'] ?? 0) > 0 && (
                          <button
                            type="button"
                            disabled={busy || activeLead.hp <= 0 || activeLead.hp >= activeLead.maxHp}
                            onClick={() => void runAction({ type: 'pve_use_item', itemKey: 'oran-berry' })}
                            className="border border-success/50 bg-success/10 px-2 py-0.5 text-[10px] disabled:opacity-35"
                          >
                            Oran ({trainer.bag.berries?.['oran-berry']})
                          </button>
                        )}
                        {(trainer.bag.berries?.['sitrus-berry'] ?? 0) > 0 && (
                          <button
                            type="button"
                            disabled={busy || activeLead.hp <= 0 || activeLead.hp >= activeLead.maxHp}
                            onClick={() => void runAction({ type: 'pve_use_item', itemKey: 'sitrus-berry' })}
                            className="border border-success/60 bg-success/15 px-2 py-0.5 text-[10px] text-success disabled:opacity-35"
                          >
                            Sitrus ({trainer.bag.berries?.['sitrus-berry']})
                          </button>
                        )}
                        {Object.entries(trainer.bag.items ?? {})
                          .filter(
                            ([k, qty]) =>
                              qty > 0 &&
                              (BAG_ITEM_CATALOG[k]?.healHp ||
                                BAG_ITEM_CATALOG[k]?.restorePp ||
                                BAG_ITEM_CATALOG[k]?.cureStatus),
                          )
                          .slice(0, 6)
                          .map(([k, qty]) => (
                            <button
                              key={k}
                              type="button"
                              disabled={busy || activeLead.hp <= 0}
                              onClick={() => void runAction({ type: 'pve_use_item', itemKey: k })}
                              className="border border-success/50 bg-success/10 px-2 py-0.5 text-[10px] text-success disabled:opacity-35"
                            >
                              {BAG_ITEM_CATALOG[k]!.name} ({qty})
                            </button>
                          ))}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runAction({ type: 'pve_run' })}
                          className="border border-base-300 bg-base-100 px-2 py-0.5 text-[10px]"
                        >
                          Run()
                        </button>
                      </div>

                      {trainer.party.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-base-300/60">
                          <span className="text-[10px] text-base-content/60">SWITCH:</span>
                          {trainer.party.map((mon, idx) => (
                            <button
                              key={mon.uid}
                              type="button"
                              disabled={busy || idx === trainer.activePartyIndex || mon.hp <= 0}
                              onClick={() => void runAction({ type: 'pve_switch', partyIndex: idx })}
                              className="border border-base-300 bg-base-100 px-1.5 py-0.5 text-[10px] disabled:opacity-35"
                            >
                              {formatPokemonName(mon.name)} ({mon.hp}/{mon.maxHp})
                            </button>
                          ))}
                        </div>
                      )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Combat Logs */}
              <div className="border border-base-300 bg-base-200/20 p-2">
                <div className="text-[10px] text-base-content/50 mb-1">// Console.Output</div>
                <div className="space-y-0.5 text-[10px] text-base-content/80 max-h-32 overflow-y-auto">
                  {trainer.logs.slice(0, 12).map((line, i) => (
                    <div key={i}>&gt; {fmtUi(line)}</div>
                  ))}
                </div>
              </div>
            </div>
          ) : tab === 'tower' ? (
            /* Endless Infinite Battle Tower & Global Tower Leaderboard */
            <div className="space-y-3 max-w-4xl">
              {(() => {
                const currentStreak = trainer.battleTowerStreak ?? 0;
                const personalBest = trainer.battleTowerBest ?? 0;
                const nextFloor = currentStreak + 1;
                const nextProfile = getBattleTowerFloorProfile(nextFloor);
                const isNextFirstClear = nextFloor > personalBest;
                const ticketCount = trainer.bag.items?.[TOWER_TICKET_ITEM_KEY] ?? 0;
                const needsTicket = nextFloor === 1;
                const missingTicket = needsTicket && ticketCount <= 0;
                const expectedBp = isNextFirstClear ? nextProfile.rewardBp : 1;
                const expectedYen = isNextFirstClear
                  ? nextFloor * TOWER_FLOOR_BASE_YEN
                  : Math.max(300, Math.round(nextFloor * TOWER_FLOOR_BASE_YEN * 0.3));
                const expectedExp = isNextFirstClear
                  ? nextFloor * 1_500
                  : Math.max(300, Math.round(nextFloor * 1_500 * 0.35));
                return (
                  <div className="space-y-3">
                    {/* Tower Status & Next Floor Forecast */}
                    <div className="border border-purple-400/60 bg-base-200/30 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
                        <span className="font-semibold text-purple-300">
                          // Tháp Vô Hạn (Endless Infinite Battle Tower) — Càng lên cao càng mạnh, không giới hạn cấp
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="border border-warning/60 bg-warning/15 px-2 py-0 text-[10px] font-semibold text-warning">
                            {fmtUi(`🎫 Vé Tháp: ${ticketCount}`)}
                          </span>
                          <span className="border border-purple-400/60 bg-purple-500/15 px-2 py-0 text-[10px] font-semibold text-purple-300">
                            BP: {trainer.battlePoints ?? 0} | Hạng:{' '}
                            {towerLeaderboard?.yourRank ? `#${towerLeaderboard.yourRank}/${towerLeaderboard.totalClimbers}` : 'Chưa xếp hạng'}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px]">
                        <div className="border border-base-300 bg-base-100 p-2">
                          <div className="text-base-content/55">Chuỗi hiện tại</div>
                          <div className="text-sm font-bold text-info">Tầng F{currentStreak}</div>
                        </div>
                        <div className="border border-base-300 bg-base-100 p-2">
                          <div className="text-base-content/55">Kỷ lục cá nhân</div>
                          <div className="text-sm font-bold text-warning">Tầng F{personalBest}</div>
                        </div>
                        <div className="border border-base-300 bg-base-100 p-2">
                          <div className="text-base-content/55">Tầng kế tiếp</div>
                          <div className="text-sm font-bold text-purple-300">
                            {fmtUi(`F${nextFloor} ${nextProfile.isMajorBoss ? '👑 APEX' : nextProfile.isMilestoneBoss ? '⚔ BOSS' : `(Tier ${nextProfile.tier})`}`)}
                          </div>
                        </div>
                        <div className="border border-base-300 bg-base-100 p-2">
                          <div className="text-base-content/55">Độ khó F{nextFloor}</div>
                          <div className="font-semibold text-error">
                            {fmtUi(`Lv.${nextProfile.enemyLevel} · ${nextProfile.teamSize} Pokémon`)}
                          </div>
                          <div className="text-[9px] text-base-content/60">
                            {fmtUi(`HP x${nextProfile.hpMultiplier} · ATK x${nextProfile.statMultiplier} · SPE x${nextProfile.speedMultiplier}`)}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border border-base-300/80 bg-base-100 p-2 text-[10px]">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                            <span className="font-semibold text-success">Phần thưởng F{nextFloor}:</span>
                            {isNextFirstClear ? (
                              <span className="border border-success/60 bg-success/15 px-1.5 py-0 text-[9px] text-success font-semibold">
                                {fmtUi('✨ Vượt lần đầu (Quà đầy đủ)')}
                              </span>
                            ) : (
                              <span className="border border-warning/60 bg-warning/15 px-1.5 py-0 text-[9px] text-warning font-semibold">
                                {fmtUi(`↻ Tầng đã qua (Chỉ 1 BP · Giảm quà — qua F${personalBest} để mở quà mới)`)}
                              </span>
                            )}
                          </div>
                          <span>+{expectedBp} BP</span>,{' '}
                          <span>+{expectedYen.toLocaleString('en-US')} ¥</span>,{' '}
                          <span>+{expectedExp.toLocaleString('en-US')} EXP</span>
                          {nextProfile.bonusDrop &&
                            (isNextFirstClear ? (
                              <span className="ml-1.5 border border-warning/70 bg-warning/15 px-1.5 py-0 text-[9px] text-warning font-semibold">
                                {fmtUi(`🎁 Mốc thưởng: +1x ${nextProfile.bonusDrop === 'gold-bottle-cap' ? 'Gold Bottle Cap' : 'Bottle Cap'}`)}
                              </span>
                            ) : (
                              <span className="ml-1.5 text-[9px] text-base-content/55">
                                (Mốc F{nextFloor} đã nhận ở lần vượt đầu)
                              </span>
                            ))}
                          <div className="text-[9px] text-base-content/55 mt-0.5">
                            *Vé vào Tháp: ¥{TOWER_TICKET_PRICE_YEN.toLocaleString('en-US')}/lượt (trừ 1 vé khi mở từ F1; qua F{TOWER_TICKET_BREAK_EVEN_FLOOR} huề vốn ¥{TOWER_TICKET_PRICE_YEN.toLocaleString('en-US')} tiền thu chưa tính item &amp; BP). Thua hoặc bỏ chạy sẽ reset chuỗi về F0.
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busy || trainer.yen < TOWER_TICKET_PRICE_YEN}
                            onClick={() =>
                              void runAction({ type: 'buy_item', itemId: TOWER_TICKET_ITEM_KEY, qty: 1 })
                            }
                            title={`Mua 1x Tower Ticket bằng PokéYen (Số dư: ¥${trainer.yen.toLocaleString('en-US')})`}
                            className="border border-warning/70 bg-warning/15 px-2.5 py-1.5 font-semibold text-warning hover:bg-warning/25 disabled:opacity-40"
                          >
                            {fmtUi(`[🎫 Mua Vé (¥${TOWER_TICKET_PRICE_YEN.toLocaleString('en-US')})]`)}
                          </button>
                          {trainer.activeEncounter ? (
                            <button
                              type="button"
                              onClick={() => setTab('pve')}
                              className="border border-warning bg-warning/20 px-3 py-1.5 font-semibold text-warning hover:bg-warning/30"
                            >
                              {fmtUi('[⚔ Tiếp tục trận đang đấu]')}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busy || missingTicket}
                                onClick={() => void runAction({ type: 'start_battle_tower' })}
                                title={
                                  missingTicket
                                    ? `Cần 1x Tower Ticket để bắt đầu lượt leo mới từ Tầng 1`
                                    : needsTicket
                                      ? `Dùng 1x Tower Ticket để mở lượt leo từ F1`
                                      : `Tiếp tục leo F${nextFloor} (miễn vé trong cùng chuỗi)`
                                }
                                className="border border-purple-400 bg-purple-500/20 px-3 py-1.5 font-semibold text-purple-200 hover:bg-purple-500/30 disabled:opacity-40"
                              >
                                {fmtUi(`[⚔ Leo Tầng F${nextFloor}${needsTicket ? ' (1 Vé)' : ''}]`)}
                              </button>
                              {(trainer.battleTowerBest ?? 0) >= nextFloor && (
                                <div className="flex items-center gap-1 border border-info/50 bg-info/10 px-2 py-1">
                                  <select
                                    aria-label="Số tầng Auto-Climb"
                                    value={autoClimbFloors}
                                    onChange={(e) => setAutoClimbFloors(Number(e.target.value))}
                                    className="border border-base-300 bg-base-100 px-1 py-0.5 text-[10px]"
                                  >
                                    {Array.from({ length: MAX_AUTO_CLIMB_FLOORS }, (_, idx) => idx + 1).map((n) => (
                                      <option key={n} value={n}>
                                        {n} tầng
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    disabled={busy || missingTicket}
                                    onClick={() =>
                                      void runAction({ type: 'auto_climb_tower', maxFloors: autoClimbFloors })
                                    }
                                    title={`Quét nhanh tối đa ${Math.min(
                                      autoClimbFloors,
                                      Math.max(1, (trainer.battleTowerBest ?? 0) - (trainer.battleTowerStreak ?? 0)),
                                    )} tầng đã từng vượt (tối đa tới Kỷ lục F${trainer.battleTowerBest ?? 0}, 1 BP/tầng, dùng 1 Vé nếu từ F1)`}
                                    className="font-semibold text-info hover:underline disabled:opacity-40"
                                  >
                                    {fmtUi('[⚡ Auto-Climb]')}
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runAction({ type: 'heal_center' })}
                            className="border border-base-300 bg-base-200 px-2.5 py-1.5 text-base-content/80 hover:bg-base-300/60"
                          >
                            [Heal]
                          </button>
                          <button
                            type="button"
                            onClick={() => setTab('mart')}
                            className="border border-purple-400/50 bg-base-100 px-2.5 py-1.5 text-purple-300 hover:bg-purple-500/10"
                          >
                            {fmtUi('[🛒 BP Shop]')}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Tower Victory Loot Log */}
                    <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
                        <span className="font-semibold text-warning">
                          // Nhật ký nhặt đồ Tháp Vô Hạn ({trainer.towerLootLogs?.length ?? 0} tầng gần nhất)
                        </span>
                        <span className="text-[9px] text-base-content/55">
                          Mốc F5: Rare Candy + Stone/TM · Mốc F10: Bottle Cap + Held Item · Mốc F25: Gold Cap + Master Ball
                        </span>
                      </div>
                      {(trainer.towerLootLogs?.length ?? 0) === 0 ? (
                        <div className="p-2 text-base-content/55 text-[10px]">
                          // Chưa có lịch sử nhặt đồ trong Tháp. Thắng mỗi tầng sẽ tự ghi đồ đã nhặt tại đây!
                        </div>
                      ) : (
                        <div className="divide-y divide-base-300/60 border border-base-300 bg-base-100 max-h-56 overflow-y-auto">
                          {trainer.towerLootLogs!.slice(0, 20).map((entry, idx) => (
                            <div
                              key={`${entry.floor}-${entry.atMs}-${idx}`}
                              className="px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px]"
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-purple-300">
                                  {fmtUi(`${entry.floor % 10 === 0 ? '👑 ' : entry.floor % 5 === 0 ? '⚔ ' : ''}F#${entry.floor}`)}
                                </span>{' '}
                                {entry.isFirstClear !== undefined && (
                                  <span
                                    className={`border px-1 py-0 text-[8px] font-semibold mr-1 ${
                                      entry.isFirstClear
                                        ? 'border-success/60 bg-success/15 text-success'
                                        : 'border-base-300 bg-base-200/70 text-base-content/60'
                                    }`}
                                  >
                                    {fmtUi(entry.isFirstClear ? '✨ 1st' : '↻ Re')}
                                  </span>
                                )}
                                <span className="text-[9px] text-base-content/50">
                                  [{new Date(entry.atMs).toLocaleTimeString('vi-VN', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                  })}]
                                </span>{' '}
                                <span className="text-base-content/75">
                                  {fmtUi(`+${entry.bp} BP · +${entry.yen.toLocaleString('en-US')} ¥ · +${entry.exp.toLocaleString('en-US')} EXP`)}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1">
                                {entry.items.map((it) => {
                                  const isRareMilestone =
                                    it.key === 'bottle-cap' ||
                                    it.key === 'gold-bottle-cap' ||
                                    it.key === 'master-ball';
                                  return (
                                    <span
                                      key={it.key}
                                      className={`border px-1.5 py-0 text-[9px] font-semibold ${
                                        isRareMilestone
                                          ? 'border-warning/70 bg-warning/15 text-warning'
                                          : 'border-success/50 bg-success/10 text-success'
                                      }`}
                                    >
                                      {fmtUi(`🎁 ${it.name} x${it.qty}`)}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Global Infinite Tower Leaderboard */}
                    <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
                        <span className="font-semibold">
                          // Bảng Xếp Hạng Tháp Vô Hạn ({towerLeaderboard?.totalClimbers ?? 0} huấn luyện viên)
                        </span>
                        <button
                          type="button"
                          disabled={towerLbLoading}
                          onClick={() => void loadTowerLeaderboard()}
                          className="border border-base-300 bg-base-100 px-2 py-0.5 text-[10px] hover:bg-base-200 disabled:opacity-40"
                        >
                          {fmtUi(towerLbLoading ? 'Đang tải...' : '[↻ Làm mới BXH]')}
                        </button>
                      </div>

                      {!towerLeaderboard || towerLeaderboard.entries.length === 0 ? (
                        <div className="p-3 text-base-content/55 text-[10px]">
                          // Chưa có ai chinh phục Tháp Vô Hạn. Hãy là người đầu tiên ghi tên lên bảng vàng!
                        </div>
                      ) : (
                        <div className="divide-y divide-base-300/60 border border-base-300 bg-base-100">
                          {towerLeaderboard.entries.map((entry) => {
                            const medal =
                              entry.rank === 1
                                ? '🥇'
                                : entry.rank === 2
                                  ? '🥈'
                                  : entry.rank === 3
                                    ? '🥉'
                                    : `#${entry.rank}`;
                            const tier = getPvpRankTier(entry.pvpElo);
                            const isSelf =
                              entry.ownerId === guestId ||
                              (towerLeaderboard.yourRank !== null && entry.rank === towerLeaderboard.yourRank);
                            const climberLogs = entry.recentLootLogs ?? [];
                            const climberSummary = entry.topLootSummary ?? [];
                            const isExpanded = expandedTowerOwnerId === entry.ownerId;
                            return (
                              <div
                                key={`${entry.ownerId}-${entry.rank}`}
                                className={isSelf ? 'bg-purple-500/10' : ''}
                              >
                                <div className="px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="w-7 text-center font-bold text-warning">{fmtUi(medal)}</span>
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-semibold truncate">{entry.displayName}</span>
                                        <span className="text-[10px] text-base-content/50">@{entry.username}</span>
                                        <span className={`border px-1 py-0 text-[8px] font-bold ${tier.badgeClass}`}>
                                          {tier.tier} {entry.pvpElo}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => void openPublicProfile(entry.username || entry.ownerId)}
                                          className="border border-info/50 bg-info/10 px-1 py-0 text-[8px] text-info hover:bg-info/20"
                                        >
                                          {fmtUi('[🪪 Hồ sơ]')}
                                        </button>
                                      </div>
                                      <div className="text-[9px] text-base-content/60">
                                        Lead: {formatPokemonName(entry.leadName)} Lv.{entry.leadLevel} | Chuỗi:{' '}
                                        F{entry.currentStreak} | BP: {entry.battlePoints}
                                      </div>
                                      {climberSummary.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1 mt-1">
                                          {climberSummary.map((it) => {
                                            const isRare =
                                              it.key === 'bottle-cap' ||
                                              it.key === 'gold-bottle-cap' ||
                                              it.key === 'master-ball';
                                            return (
                                              <span
                                                key={it.key}
                                                className={`border px-1 py-0 text-[8px] font-semibold ${
                                                  isRare
                                                    ? 'border-warning/70 bg-warning/15 text-warning'
                                                    : 'border-success/50 bg-success/10 text-success'
                                                }`}
                                              >
                                                {fmtUi(`🎁 ${it.name} x${it.qty}`)}
                                              </span>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {climberLogs.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedTowerOwnerId((cur) =>
                                            cur === entry.ownerId ? null : entry.ownerId,
                                          )
                                        }
                                        className="border border-info/60 bg-info/10 px-2 py-0.5 text-[9px] text-info hover:bg-info/20"
                                      >
                                        {fmtUi(isExpanded ? '[Ẩn đồ]' : `[🎁 Xem đồ (${climberLogs.length})]`)}
                                      </button>
                                    )}
                                    <span className="border border-purple-400/70 bg-purple-500/15 px-2 py-0.5 text-[10px] font-bold text-purple-300">
                                      Kỷ lục F{entry.bestFloor}
                                    </span>
                                  </div>
                                </div>

                                {isExpanded && climberLogs.length > 0 && (
                                  <div className="border-t border-base-300/60 bg-base-200/40 px-3 py-2 space-y-1 text-[9px]">
                                    <div className="font-semibold text-info">
                                      // Lịch sử nhặt đồ gần đây của {entry.displayName}:
                                    </div>
                                    {climberLogs.map((log, logIdx) => (
                                      <div
                                        key={`${entry.ownerId}-log-${log.floor}-${log.atMs}-${logIdx}`}
                                        className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300/40 pb-1 last:border-b-0 last:pb-0"
                                      >
                                        <span className="text-base-content/75">
                                          <strong className="text-purple-300">F#{log.floor}</strong>{' '}
                                          {log.atMs > 0 && (
                                            <span className="text-base-content/50">
                                              [{new Date(log.atMs).toLocaleTimeString('vi-VN', {
                                                hour: '2-digit',
                                                minute: '2-digit',
                                                second: '2-digit',
                                              })}]
                                            </span>
                                          )}{' '}
                                          · +{log.bp} BP
                                        </span>
                                        <div className="flex flex-wrap items-center gap-1">
                                          {log.items.map((it) => {
                                            const isRare =
                                              it.key === 'bottle-cap' ||
                                              it.key === 'gold-bottle-cap' ||
                                              it.key === 'master-ball';
                                            return (
                                              <span
                                                key={it.key}
                                                className={`border px-1 py-0 text-[8px] font-semibold ${
                                                  isRare
                                                    ? 'border-warning/70 bg-warning/15 text-warning'
                                                    : 'border-success/50 bg-success/10 text-success'
                                                }`}
                                              >
                                                {fmtUi(`🎁 ${it.name} x${it.qty}`)}
                                              </span>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {(towerLeaderboard?.globalRecentDrops?.length ?? 0) > 0 && (
                        <div className="border border-base-300 bg-base-100 p-2.5 space-y-1.5">
                          <div className="text-[10px] font-semibold text-warning">
                            {fmtUi(`📡 Đồ vừa nhặt trên toàn server (${towerLeaderboard!.globalRecentDrops!.length} lượt gần nhất):`)}
                          </div>
                          <div className="divide-y divide-base-300/40 max-h-40 overflow-y-auto text-[9px]">
                            {towerLeaderboard!.globalRecentDrops!.map((drop, dIdx) => (
                              <div
                                key={`${drop.ownerId}-${drop.floor}-${drop.atMs}-${dIdx}`}
                                className="py-1 flex flex-wrap items-center justify-between gap-2"
                              >
                                <span className="text-base-content/80">
                                  <strong>{drop.displayName}</strong>{' '}
                                  <span className="text-base-content/50">@{drop.username}</span>{' '}
                                  <span className="text-purple-300 font-semibold">· F#{drop.floor}</span>
                                  {drop.atMs > 0 && (
                                    <span className="text-base-content/50 ml-1">
                                      [{new Date(drop.atMs).toLocaleTimeString('vi-VN', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                        second: '2-digit',
                                      })}]
                                    </span>
                                  )}
                                </span>
                                <div className="flex flex-wrap items-center gap-1">
                                  {drop.items.map((it) => {
                                    const isRare =
                                      it.key === 'bottle-cap' ||
                                      it.key === 'gold-bottle-cap' ||
                                      it.key === 'master-ball';
                                    return (
                                      <span
                                        key={it.key}
                                        className={`border px-1 py-0 text-[8px] font-semibold ${
                                          isRare
                                            ? 'border-warning/70 bg-warning/15 text-warning'
                                            : 'border-success/50 bg-success/10 text-success'
                                        }`}
                                      >
                                        🎁 {it.name} x{it.qty}
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          ) : tab === 'raid' ? (
            <PokemonRaidPanel
              trainer={trainer}
              overview={raidOverview}
              loading={raidLoading}
              busy={busy}
              lastTurnLogs={lastRaidTurnLogs}
              onRefresh={() => void loadRaidOverview()}
              onAttack={(indices) => void handleRaidAttack(indices)}
              onClaimReward={(raidId) => void handleRaidClaim(raidId)}
              onOpenProfile={(id) => void openPublicProfile(id)}
            />
          ) : tab === 'quests' ? (
            <PokemonQuestsPanel
              trainer={trainer}
              busy={busy}
              onClaimQuest={(questId) => void runAction({ type: 'claim_quest_reward', questId })}
              onClaimDexMilestone={(threshold) => void runAction({ type: 'claim_dex_milestone', threshold })}
            />
          ) : tab === 'trade' ? (
            <PokemonTradePanel
              trainer={trainer}
              listings={tradeListings}
              isAuthenticated={Boolean(authRev >= 0 && getStoredAuthToken())}
              loading={tradeLoading}
              busy={busy}
              lastWonderResult={lastWonderResult}
              onRefresh={() => void loadTradeListings()}
              onListPokemon={(boxIdx, price) => void handleTradeList(boxIdx, price)}
              onBuyListing={(id) => void handleTradeBuy(id)}
              onCancelListing={(id) => void handleTradeCancel(id)}
              onWonderTrade={(boxIdx) => void handleWonderTrade(boxIdx)}
              onOpenProfile={(id) => void openPublicProfile(id)}
              onInspectPokemon={inspectPokemonInDex}
            />
          ) : tab === 'pvp' ? (
            /* PvP Lobby & Real-time Arena */
            <div className="space-y-3 max-w-4xl">
              {pvpMatch ? (
                /* Active PvP Duel Screen */
                (() => {
                  const isYourTurn =
                    pvpMatch.status === 'active' && pvpMatch.currentTurnOwnerId === pvpMatch.you.ownerId;
                  const remainingSec =
                    pvpMatch.status === 'active'
                      ? Math.max(0, Math.ceil((pvpMatch.turnDeadlineMs - (nowMs + pvpClockOffsetRef.current)) / 1000))
                      : 0;
                  const yourMon = pvpMatch.you.party[pvpMatch.you.activeIndex];
                  const oppMon = pvpMatch.opponent.party[pvpMatch.opponent.activeIndex];
                  return (
                    <div className="space-y-3">
                      <div className="border border-base-300 bg-base-200/35 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">
                          // PvP Arena - Turn #{pvpMatch.turn}{' '}
                          {fmtUi(
                            pvpMatch.status === 'active'
                              ? `| ⏱ ${remainingSec}s | ${isYourTurn ? 'LƯỢT CỦA BẠN' : `CHỜ ${pvpMatch.opponent.displayName}`}`
                              : '(FINISHED)',
                          )}
                        </span>
                        {pvpMatch.status === 'finished' ? (
                          <button
                            type="button"
                            onClick={() => setPvpMatch(null)}
                            className="border border-info/60 bg-info/15 px-2 py-0.5 text-[10px]"
                          >
                            [Return to Lobby]
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSubmitPvpTurn({ type: 'forfeit' })}
                            className="border border-error/50 bg-error/10 px-2 py-0.5 text-[10px] text-error"
                          >
                            [Forfeit]
                          </button>
                        )}
                      </div>

                      <TeamEffectBadgeBar
                        label="Hiệu ứng sân & đội bạn"
                        badges={buildTeamEffectBadges({
                          party: pvpMatch.you.party,
                          weather: pvpMatch.weather,
                          weatherTurns: pvpMatch.weatherTurns,
                          terrain: pvpMatch.terrain,
                          terrainTurns: pvpMatch.terrainTurns,
                          side: pvpMatch.youSide,
                        })}
                      />
                      <TeamEffectBadgeBar
                        label="Sân đối thủ"
                        badges={buildTeamEffectBadges({
                          party: [],
                          side: pvpMatch.oppSide,
                        })}
                      />

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div
                          className={`border p-2.5 space-y-1.5 ${
                            isYourTurn ? 'border-info bg-info/10' : 'border-base-300 bg-base-200/25'
                          }`}
                        >
                          {yourMon && (
                            <PokemonEffectBadgeBar
                              badges={buildPokemonEffectBadges({
                                dexId: yourMon.dexId,
                                name: yourMon.name,
                                status: yourMon.status,
                                statusTurns: yourMon.statusTurns,
                                stages: pvpMatch.youStages,
                                volatile: pvpMatch.youVolatile,
                                isMega: yourMon.isMega,
                                ability: yourMon.ability,
                                heldItem: yourMon.heldItem,
                                weather: pvpMatch.weather,
                                terrain: pvpMatch.terrain,
                                isFainted: yourMon.hp <= 0,
                              })}
                            />
                          )}
                          <div className="flex flex-wrap justify-between gap-1 font-semibold text-info">
                            <span>
                              YOU ({pvpMatch.you.displayName}): {yourMon ? formatPokemonName(yourMon.name) : '—'} Lv.
                              {yourMon?.level ?? 0}
                              {yourMon?.isShiny && (
                                <span className="ml-1 border border-warning bg-warning/20 px-1 text-[8px] font-bold text-warning">
                                  {fmtUi('★ SHINY')}
                                </span>
                              )}
                              {pvpMatch.youTerastallized && pvpMatch.youTeraType && (
                                <span className="ml-1 border border-cyan-400 bg-cyan-500/20 px-1 text-[8px] font-bold text-cyan-300 uppercase">
                                  {fmtUi(`💎 TERA ${pvpMatch.youTeraType}`)}
                                </span>
                              )}
                            </span>
                            <span>{pvpMatch.status === 'finished' ? '' : isYourTurn ? '[LƯỢT CỦA BẠN]' : '[ĐANG CHỜ]'}</span>
                          </div>
                          {yourMon && (
                            <>
                              <div className="text-[11px]">
                                <span className="text-success">{fmtUi(buildHpBar(yourMon.hp, yourMon.maxHp))}</span>{' '}
                                {yourMon.hp}/{yourMon.maxHp}
                              </div>
                              <PokemonAsciiAvatar
                                dexId={yourMon.dexId}
                                name={yourMon.name}
                                isShiny={yourMon.isShiny}
                                ascii={
                                  pvpYourAscii ??
                                  getFallbackAsciiPortrait(yourMon.dexId, yourMon.name)
                                }
                                preClassName="overflow-x-auto border border-base-300/60 bg-base-100 p-1.5 text-[8px] leading-[1.0] text-base-content/70"
                              />
                            </>
                          )}
                          {pvpMatch.you.party.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-base-300/60">
                              <span className="text-[9px] text-base-content/60">Đổi Pokémon:</span>
                              {pvpMatch.you.party.map((mon, idx) => {
                                const compactStatus = formatCompactStatusIcon(mon.status);
                                return (
                                  <button
                                    key={mon.uid}
                                    type="button"
                                    disabled={!isYourTurn || idx === pvpMatch.you.activeIndex || mon.hp <= 0}
                                    onClick={() => handleSubmitPvpTurn({ type: 'switch', partyIndex: idx })}
                                    className={`border px-1.5 py-0.5 text-[9px] disabled:opacity-40 ${
                                      idx === pvpMatch.you.activeIndex
                                        ? 'border-info bg-info/20 text-info font-semibold'
                                        : 'border-base-300 bg-base-100 hover:border-info/60'
                                    }`}
                                  >
                                    {formatPokemonName(mon.name)} Lv.{mon.level} ({mon.hp > 0 ? `${mon.hp}/${mon.maxHp}` : 'KO'})
                                    {compactStatus ? ` ${fmtUi(compactStatus)}` : ''}
                                    {mon.isMega ? fmtUi(' ⚡M') : ''}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        <div
                          className={`border p-2.5 space-y-1.5 ${
                            pvpMatch.status === 'active' && !isYourTurn
                              ? 'border-warning bg-warning/10'
                              : 'border-base-300 bg-base-200/25'
                          }`}
                        >
                          {oppMon && (
                            <PokemonEffectBadgeBar
                              badges={buildPokemonEffectBadges({
                                dexId: oppMon.dexId,
                                name: oppMon.name,
                                status: oppMon.status,
                                statusTurns: oppMon.statusTurns,
                                stages: pvpMatch.oppStages,
                                volatile: pvpMatch.oppVolatile,
                                isMega: oppMon.isMega,
                                ability: oppMon.ability,
                                heldItem: oppMon.heldItem,
                                weather: pvpMatch.weather,
                                terrain: pvpMatch.terrain,
                                isFainted: oppMon.hp <= 0,
                              })}
                            />
                          )}
                          <div className="flex flex-wrap justify-between gap-1 font-semibold text-warning">
                            <span>
                              OPP ({pvpMatch.opponent.displayName}): {oppMon ? formatPokemonName(oppMon.name) : '—'} Lv.
                              {oppMon?.level ?? 0}
                              {oppMon?.isShiny && (
                                <span className="ml-1 border border-warning bg-warning/20 px-1 text-[8px] font-bold text-warning">
                                  {fmtUi('★ SHINY')}
                                </span>
                              )}
                              {pvpMatch.oppTerastallized && pvpMatch.oppTeraType && (
                                <span className="ml-1 border border-cyan-400 bg-cyan-500/20 px-1 text-[8px] font-bold text-cyan-300 uppercase">
                                  {fmtUi(`💎 TERA ${pvpMatch.oppTeraType}`)}
                                </span>
                              )}
                            </span>
                            <span>
                              {pvpMatch.status === 'finished' ? '' : !isYourTurn ? '[LƯỢT ĐỐI THỦ]' : '[ĐANG CHỜ]'}
                            </span>
                          </div>
                          {oppMon && (
                            <>
                              <div className="text-[11px]">
                                <span className="text-warning">{fmtUi(buildHpBar(oppMon.hp, oppMon.maxHp))}</span>{' '}
                                {oppMon.hp}/{oppMon.maxHp}
                              </div>
                              <PokemonAsciiAvatar
                                dexId={oppMon.dexId}
                                name={oppMon.name}
                                isShiny={oppMon.isShiny}
                                ascii={
                                  pvpOppAscii ??
                                  getFallbackAsciiPortrait(oppMon.dexId, oppMon.name)
                                }
                                preClassName="overflow-x-auto border border-base-300/60 bg-base-100 p-1.5 text-[8px] leading-[1.0] text-base-content/70"
                              />
                            </>
                          )}
                          {pvpMatch.opponent.party.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-base-300/60">
                              <span className="text-[9px] text-base-content/60">
                                Đội hình ({pvpMatch.opponent.party.filter((m) => m.hp > 0).length}/
                                {pvpMatch.opponent.party.length}):
                              </span>
                              {pvpMatch.opponent.party.map((mon, idx) => {
                                const compactStatus = formatCompactStatusIcon(mon.status);
                                return (
                                  <span
                                    key={mon.uid}
                                    className={`border px-1.5 py-0.5 text-[9px] ${
                                      mon.hp <= 0
                                        ? 'border-base-300 bg-base-200/40 text-base-content/40 line-through'
                                        : idx === pvpMatch.opponent.activeIndex
                                          ? 'border-warning bg-warning/20 text-warning font-semibold'
                                          : 'border-base-300 bg-base-100 text-base-content/80'
                                    }`}
                                  >
                                    {formatPokemonName(mon.name)} Lv.{mon.level} ({mon.hp > 0 ? `${mon.hp}/${mon.maxHp}` : 'KO'})
                                    {compactStatus ? ` ${fmtUi(compactStatus)}` : ''}
                                    {mon.isMega ? fmtUi(' ⚡M') : ''}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>

                      {pvpMatch.status === 'active' && !isYourTurn && (
                        <div className="border border-warning/40 bg-warning/10 px-3 py-2 text-[10px] text-warning">
                          // Đang chờ {pvpMatch.opponent.displayName} ra chiêu ({remainingSec}s nữa hết giờ AFK)...
                        </div>
                      )}

                      {isYourTurn && yourMon && (() => {
                        const pvpAttackerTypes =
                          pvpMatch.youTerastallized && pvpMatch.youTeraType
                            ? Array.from(new Set([...(yourMon.types ?? []), pvpMatch.youTeraType]))
                            : yourMon.types ?? [];
                        const pvpOppTypes =
                          pvpMatch.oppTerastallized && pvpMatch.oppTeraType
                            ? [pvpMatch.oppTeraType]
                            : oppMon?.types ?? [];
                        return (
                          <div className="border border-base-300 bg-base-200/30 p-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-info font-semibold">
                              <span>// Tới lượt bạn! Chọn chiêu hoặc đổi Pokémon ({remainingSec}s):</span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {!pvpMatch.youTerastallized && (() => {
                                  const teraOrbCount = trainer.bag.items?.[TERA_ORB_ITEM_KEY] ?? 0;
                                  const teraLabel = (yourMon.teraType ?? yourMon.types?.[0] ?? 'normal').toUpperCase();
                                  return (
                                    <button
                                      type="button"
                                      disabled={teraOrbCount <= 0}
                                      onClick={() => handleSubmitPvpTurn({ type: 'terastallize' })}
                                      title={
                                        teraOrbCount <= 0
                                          ? `Cần 1x Tera Orb (mua tại Mart ${TERA_ORB_PRICE_YEN.toLocaleString('en-US')} ¥ hoặc BP Shop 3 BP) để kích hoạt Terastal!`
                                          : `Tiêu hao 1x Tera Orb → hệ ${teraLabel}`
                                      }
                                      className="border border-cyan-400/80 bg-cyan-500/20 px-2 py-0.5 text-[10px] text-cyan-300 font-bold hover:bg-cyan-500/30 disabled:opacity-35"
                                    >
                                      {fmtUi(`💎 TERASTAL (${teraLabel} · x${teraOrbCount})`)}
                                    </button>
                                  );
                                })()}
                                {(() => {
                                  const megaSpec = getMatchingMegaStone(yourMon);
                                  if (!megaSpec) return null;
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => handleSubmitPvpTurn({ type: 'mega_evolve' })}
                                      className="border border-warning bg-warning/20 px-2 py-0.5 text-[10px] text-warning font-bold hover:bg-warning/30"
                                    >
                                      {fmtUi(`⚡ MEGA EVOLVE → ${megaSpec.megaName}`)}
                                    </button>
                                  );
                                })()}
                              </div>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                              {yourMon.moves.map((mv, idx) => (
                                <BattleSkillButton
                                  key={`${mv.name}-${idx}`}
                                  move={mv}
                                  attackerTypes={pvpAttackerTypes}
                                  opponentTypes={pvpOppTypes}
                                  effectText={moveEffects[mv.name]}
                                  onClick={() => handleSubmitPvpTurn({ type: 'move', moveIndex: idx })}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })()}

                      <div className="border border-base-300 bg-base-200/20 p-2">
                        <div className="text-[10px] text-base-content/50 mb-1">// PvP Duel Log</div>
                        <div className="space-y-0.5 text-[10px] max-h-36 overflow-y-auto">
                          {pvpMatch.logs.map((line, i) => (
                            <div key={i}>&gt; {fmtUi(line)}</div>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : (
                /* Online PvP Lobby */
                <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
                  <div className="flex items-center justify-between border-b border-base-300 pb-1.5">
                    <span>
                      // PvP Lobby ({wsConnected ? 'CONNECTED' : 'RECONNECTING...'}) — Gạ đấu người chơi online
                    </span>
                    <div className="flex items-center gap-2 text-[10px] text-base-content/75">
                      <span
                        className={`border px-1.5 py-0 text-[9px] font-bold ${
                          getPvpRankTier(trainer.pvpElo ?? 1000).badgeClass
                        }`}
                      >
                        {getPvpRankTier(trainer.pvpElo ?? 1000).tier} ({trainer.pvpElo ?? 1000})
                      </span>
                      <span className="text-base-content/60">
                        Record: {trainer.pvpWins}W / {trainer.pvpLosses}L
                      </span>
                    </div>
                  </div>

                  {onlineTrainers.length === 0 ? (
                    <div className="p-3 text-base-content/55">
                      // Chưa có người chơi nào online trong PvP Lobby.
                    </div>
                  ) : (
                    <div className="divide-y divide-base-300/50 border border-base-300 bg-base-100">
                      {onlineTrainers.map((t) => {
                        const tElo = t.pvpElo ?? 1000;
                        const tTier = getPvpRankTier(tElo);
                        return (
                          <div key={t.ownerId} className="px-3 py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-semibold">{t.displayName}</span>{' '}
                              <span className="text-base-content/50">@{t.username}</span>{' '}
                              <span className={`border px-1 py-0 text-[8px] font-bold ${tTier.badgeClass}`}>
                                {tTier.tier} {tElo}
                              </span>
                              <div className="text-[10px] text-base-content/60">
                                Lead: {formatPokemonName(t.leadName)} Lv.{t.leadLevel} | Party: {t.partyCount} | W/L: {t.pvpWins}/{t.pvpLosses}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void openPublicProfile(t.username || t.ownerId)}
                                className="border border-base-300 bg-base-100 px-1.5 py-0.5 text-[10px] hover:border-info/60"
                              >
                                {fmtUi('[🪪 Hồ sơ]')}
                              </button>
                              <button
                                type="button"
                                disabled={!wsConnected || t.inMatch || t.partyCount <= 0}
                                onClick={() => {
                                  sendWs({ type: 'challenge_player', targetOwnerId: t.ownerId });
                                  setFeedback({ ok: true, text: `Đã gửi lời mời gạ PvP tới ${t.displayName}...` });
                                }}
                                className="border border-info/60 bg-info/10 px-2 py-0.5 text-[10px] hover:bg-info/20 disabled:opacity-35"
                              >
                                {t.inMatch ? '[IN MATCH]' : '[Gạ PvP]'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              {trainer.activeEncounter?.isMirrorPvp && !pvpMatch && (
                <div className="border border-warning bg-warning/15 px-3 py-2 flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-semibold text-warning">
                    {fmtUi(`🤖 Đang có trận Offline Mirror PvP (${trainer.activeEncounter.bossTitle ?? 'AI'}) chưa đánh xong!`)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab('pve')}
                    className="border border-warning bg-warning/20 px-2.5 py-0.5 font-semibold text-warning hover:bg-warning/30"
                  >
                    {fmtUi('[⚔ Vào trận ngay]')}
                  </button>
                </div>
              )}
              {!pvpMatch && (
                <>
                  <PokemonMirrorArenaPanel
                    trainer={trainer}
                    opponents={mirrorOpponents}
                    loading={mirrorLoading}
                    busy={busy}
                    onRefresh={() => void loadMirrorAndPvpData()}
                    onChallengeMirror={(opp) =>
                      void runAction({ type: 'start_mirror_pvp', targetOwnerId: opp.ownerId })
                    }
                    onOpenProfile={(id) => void openPublicProfile(id)}
                  />
                  <PokemonPvpSeasonPanel
                    trainer={trainer}
                    leaderboard={pvpLeaderboard}
                    loading={pvpLbLoading}
                    busy={busy}
                    onRefresh={() => void loadMirrorAndPvpData()}
                    onClaimSeasonReward={() => void runAction({ type: 'claim_pvp_season_reward' })}
                    onOpenProfile={(id) => void openPublicProfile(id)}
                  />
                </>
              )}
            </div>
          ) : tab === 'party' ? (
            /* Party & PC Box Team Manager */
            <div className="space-y-3 max-w-4xl">
              {/* Team Presets (Up to 10) */}
              <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
                <div className="border-b border-base-300 pb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    // Team Presets ({trainer.teamPresets?.length ?? 0}/{MAX_TEAM_PRESETS})
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="text"
                      value={presetName}
                      onChange={(e) => setPresetName(e.target.value)}
                      maxLength={24}
                      placeholder="Tên preset (vd: Boss Team)..."
                      className="w-40 border border-base-300 bg-base-100 px-2 py-0.5 text-[10px] outline-none"
                    />
                    <button
                      type="button"
                      disabled={
                        busy ||
                        trainer.party.length === 0 ||
                        (trainer.teamPresets?.length ?? 0) >= MAX_TEAM_PRESETS
                      }
                      onClick={() => {
                        const name = presetName.trim() || `Preset #${(trainer.teamPresets?.length ?? 0) + 1}`;
                        setPresetName('');
                        void runAction({ type: 'save_team_preset', name });
                      }}
                      className="border border-success/60 bg-success/15 px-2 py-0.5 text-[10px] text-success font-semibold disabled:opacity-35"
                    >
                      [+ Save Party]
                    </button>
                  </div>
                </div>

                {(trainer.teamPresets?.length ?? 0) === 0 ? (
                  <div className="text-[10px] text-base-content/55">
                    // Chưa có Preset nào — xếp đội hình rồi bấm [+ Save Party] để lưu (tối đa 10 Preset).
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {trainer.teamPresets?.map((pst) => (
                      <div
                        key={pst.id}
                        className="border border-base-300 bg-base-100 px-2 py-1 flex items-center gap-1.5 text-[10px]"
                      >
                        <span className="font-semibold text-base-content">{pst.name}</span>
                        <span className="text-base-content/50">({pst.pokemonUids.length})</span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setSwapPartySlot(null);
                            void runAction({ type: 'load_team_preset', presetId: pst.id });
                          }}
                          title="Đổi nhanh sang đội hình Preset này"
                          className="border border-info/60 bg-info/15 px-1.5 py-0 text-[9px] text-info font-semibold disabled:opacity-35"
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          disabled={busy || trainer.party.length === 0}
                          onClick={() =>
                            void runAction({ type: 'save_team_preset', name: pst.name, presetId: pst.id })
                          }
                          title="Ghi đè đội hình hiện tại vào Preset này"
                          className="border border-warning/50 bg-warning/10 px-1.5 py-0 text-[9px] text-warning disabled:opacity-35"
                        >
                          Ghi đè
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runAction({ type: 'delete_team_preset', presetId: pst.id })}
                          title="Xóa Preset"
                          className="border border-error/50 bg-error/10 px-1 py-0 text-[9px] text-error disabled:opacity-35"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
                <div className="border-b border-base-300 pb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">// Active Party ({trainer.party.length}/6)</span>
                    <span className="text-[10px] text-warning">Level Cap: Lv.{levelCap}</span>
                  </div>
                  <div className="text-[10px] text-base-content/65 flex items-center gap-2">
                    {swapPartySlot !== null && trainer.party[swapPartySlot] ? (
                      <>
                        <span className="text-info font-semibold">
                          Đang chọn Slot #{swapPartySlot + 1} ({formatPokemonName(trainer.party[swapPartySlot]!.name)}) — chọn ô khác hoặc Pokémon trong PC để đổi
                        </span>
                        <button
                          type="button"
                          onClick={() => setSwapPartySlot(null)}
                          className="border border-base-300 bg-base-100 px-1.5 py-0 text-[9px]"
                        >
                          Hủy chọn
                        </button>
                      </>
                    ) : (
                      <span>
                        {fmtUi('Mẹo: Click thẻ Pokémon để chọn & xem Pokédex; bấm ↑/↓, "Đổi ↔ #N" hoặc "Swap" ở PC để xếp đội hình')}
                      </span>
                    )}
                  </div>
                </div>

                <PokemonTrainerProfileCard
                  trainer={trainer}
                  defeatedBossSet={defeatedBossSet}
                  onInspectPokemon={inspectPokemonInDex}
                />

                <TeamEffectBadgeBar
                  label="Hiệu ứng toàn đội"
                  badges={buildTeamEffectBadges({
                    party: trainer.party,
                    hasShinyCharm: trainer.hasShinyCharm,
                    hasExpCharm: trainer.hasExpCharm,
                    hasAmuletCrown: trainer.hasAmuletCrown,
                    dispatchedUids: getDispatchedUidSet(trainer),
                    levelCap,
                  })}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {trainer.party.map((mon, idx) => {
                    const isLead = idx === trainer.activePartyIndex;
                    const isSwapSource = swapPartySlot === idx;
                    const isPopoverOpen =
                      statPopover?.location === 'party' && statPopover.partyIndex === idx;
                    const monBst =
                      mon.baseStats.hp +
                      mon.baseStats.atk +
                      mon.baseStats.def +
                      mon.baseStats.spa +
                      mon.baseStats.spd +
                      mon.baseStats.spe;
                    const monRarity = mon.rarity ?? classifyPokemonRarity(mon.dexId, monBst);
                    return (
                      <div
                        key={mon.uid}
                        data-party-card-idx={idx}
                        onClick={(e) => {
                          if ((e.target as HTMLElement).closest('button, select, input, a')) return;
                          const anchorRect = toPopoverAnchorRect(e.currentTarget);
                          inspectPokemonInDex(mon.dexId);
                          setSelectedBoxUid(null);
                          setStatPopover((cur) =>
                            cur?.location === 'party' && cur.partyIndex === idx
                              ? null
                              : {
                                  location: 'party',
                                  partyIndex: idx,
                                  anchorRect,
                                },
                          );
                        }}
                        title="Click thẻ để mở Graph Popover EV/IV & menu nhanh"
                        className={`border p-2 space-y-1 transition-colors cursor-pointer ${
                          isPopoverOpen
                            ? 'border-info bg-info/15 ring-1 ring-info/80'
                            : isSwapSource
                              ? 'border-warning bg-warning/10 ring-1 ring-warning/60'
                              : isLead
                                ? 'border-info/70 bg-info/10 hover:border-warning/60'
                                : 'border-base-300 bg-base-100 hover:border-warning/60'
                        }`}
                      >
                        <PokemonEffectBadgeBar
                          badges={buildPokemonEffectBadges({
                            dexId: mon.dexId,
                            name: mon.name,
                            status: mon.status,
                            statusTurns: mon.statusTurns,
                            isMega: mon.isMega,
                            ability: mon.ability,
                            heldItem: mon.heldItem,
                            isDispatched: getDispatchedUidSet(trainer).has(mon.uid),
                            isOverCap: mon.level > levelCap,
                            isFainted: mon.hp <= 0,
                          })}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[10px] text-base-content/50 font-semibold">#{idx + 1}</span>
                            <span className="font-semibold truncate">
                              {formatDexId(mon.dexId)}{' '}
                              {mon.nickname
                                ? `${mon.nickname} (${formatPokemonName(mon.name)})`
                                : formatPokemonName(mon.name)}{' '}
                              Lv.{mon.level}
                            </span>
                            <span
                              className={`inline-flex items-center rounded-sm border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider leading-none ${RARITY_BADGE_CLASS[monRarity]}`}
                            >
                              {monRarity}
                            </span>
                            <span
                              title={`Tera Type: ${(mon.teraType ?? mon.types[0] ?? 'normal').toUpperCase()}`}
                              className="border border-cyan-400/60 bg-cyan-500/10 px-1 text-[8px] font-bold text-cyan-300 uppercase"
                            >
                              {fmtUi(`💎 ${mon.teraType ?? mon.types[0] ?? 'normal'}`)}
                            </span>
                            {mon.isShiny && (
                              <span className="border border-warning bg-warning/20 px-1 text-[8px] font-bold text-warning">
                                {fmtUi('★ SHINY')}
                              </span>
                            )}
                            {isLead && (
                              <span className="border border-info/60 bg-info/15 px-1 text-[8px] font-bold text-info uppercase">
                                LEAD
                              </span>
                            )}
                            {isSwapSource && (
                              <span className="border border-warning bg-warning/20 px-1 text-[8px] font-bold text-warning uppercase">
                                SELECTED
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              disabled={busy || idx === 0}
                              onClick={() => void runAction({ type: 'reorder_party', fromIndex: idx, toIndex: idx - 1 })}
                              title="Đưa lên trước"
                              className="border border-base-300 bg-base-100 px-1 py-0 text-[10px] disabled:opacity-30"
                            >
                              {fmtUi('↑')}
                            </button>
                            <button
                              type="button"
                              disabled={busy || idx === trainer.party.length - 1}
                              onClick={() => void runAction({ type: 'reorder_party', fromIndex: idx, toIndex: idx + 1 })}
                              title="Đưa xuống sau"
                              className="border border-base-300 bg-base-100 px-1 py-0 text-[10px] disabled:opacity-30"
                            >
                              {fmtUi('↓')}
                            </button>
                            {swapPartySlot !== null && !isSwapSource && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  const from = swapPartySlot;
                                  setSwapPartySlot(null);
                                  void runAction({ type: 'reorder_party', fromIndex: from, toIndex: idx });
                                }}
                                className="border border-warning/70 bg-warning/15 px-1.5 py-0 text-[10px] text-warning font-semibold"
                              >
                                {fmtUi(`Đổi ↔ #${swapPartySlot + 1}`)}
                              </button>
                            )}
                            {!isLead && (
                              <button
                                type="button"
                                disabled={busy || mon.level > levelCap}
                                onClick={() => void runAction({ type: 'set_lead', partyIndex: idx })}
                                className="border border-base-300 px-1.5 py-0 text-[10px] disabled:opacity-40"
                              >
                                Lead
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction({ type: 'toggle_favorite', location: 'party', index: idx })
                              }
                              title={
                                mon.isFavorite
                                  ? 'Bỏ khóa Favorite (cho phép Release sau khi cất PC)'
                                  : 'Khóa Favorite để bảo vệ chống Release nhầm'
                              }
                              className={`border px-1.5 py-0 text-[10px] ${
                                mon.isFavorite
                                  ? 'border-warning/70 bg-warning/20 text-warning font-semibold'
                                  : 'border-base-300 text-base-content/60 hover:border-warning/50'
                              }`}
                            >
                              {fmtUi(mon.isFavorite ? '🔒' : '🔓')}
                            </button>
                            <button
                              type="button"
                              disabled={busy || trainer.party.length <= 1}
                              onClick={() => {
                                if (swapPartySlot === idx) setSwapPartySlot(null);
                                if (statPopover?.location === 'party' && statPopover.partyIndex === idx) {
                                  setStatPopover(null);
                                }
                                void runAction({ type: 'deposit_pc', partyIndex: idx });
                              }}
                              title="Cất Pokémon vào PC Box"
                              className="border border-info/50 bg-info/10 px-1.5 py-0 text-[10px] text-info disabled:opacity-35"
                            >
                              To PC
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                setRenameDraft(
                                  renameDraft?.uid === mon.uid
                                    ? null
                                    : { uid: mon.uid, value: mon.nickname ?? '' },
                                )
                              }
                              title="Đặt hoặc xóa biệt danh (tối đa 18 ký tự)"
                              className="border border-base-300 bg-base-100 px-1.5 py-0 text-[10px] hover:border-info/60"
                            >
                              {fmtUi('✏️')}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCompareUids((prev) =>
                                  prev.includes(mon.uid)
                                    ? prev.filter((id) => id !== mon.uid)
                                    : [...prev, mon.uid].slice(-2),
                                )
                              }
                              title="Chọn vào bảng So sánh Chỉ số & DPS (tối đa 2 Pokémon)"
                              className={`border px-1.5 py-0 text-[10px] ${
                                compareUids.includes(mon.uid)
                                  ? 'border-success bg-success/20 text-success font-semibold'
                                  : 'border-base-300 text-base-content/70 hover:border-success/60'
                              }`}
                            >
                              {fmtUi('⚖')}
                            </button>
                          </div>
                        </div>
                        {renameDraft?.uid === mon.uid && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[10px]">
                            <input
                              type="text"
                              maxLength={18}
                              value={renameDraft.value}
                              onChange={(e) => setRenameDraft({ uid: mon.uid, value: e.target.value })}
                              placeholder="Nhập biệt danh (trống = xóa)..."
                              className="w-36 border border-info/60 bg-base-100 px-1.5 py-0.5 text-[10px] outline-none"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                const nextName = renameDraft.value;
                                setRenameDraft(null);
                                void runAction({
                                  type: 'rename_pokemon',
                                  partyIndex: idx,
                                  nickname: nextName,
                                });
                              }}
                              className="border border-success bg-success/15 px-1.5 py-0.5 text-[9px] text-success font-semibold"
                            >
                              Lưu tên
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenameDraft(null)}
                              className="border border-base-300 px-1.5 py-0.5 text-[9px]"
                            >
                              Hủy
                            </button>
                          </div>
                        )}
                        <div className="text-[10px] text-base-content/75">
                          HP {mon.hp}/{mon.maxHp} | EXP {mon.exp}/{mon.nextLevelExp} | [{mon.types.join('/')}] |{' '}
                          <span className="text-info">{formatNatureTag(mon.nature)}</span>
                          {mon.ability && (
                            <>
                              {' | '}
                              <span
                                title={ABILITY_CATALOG[mon.ability]?.description}
                                className="text-success font-semibold"
                              >
                                Trait: {formatAbilityName(mon.ability)}
                              </span>
                            </>
                          )}
                        </div>
                        <div
                          className="text-[9px] text-info/80"
                          title={
                            mon.ivs
                              ? `IVs: HP ${mon.ivs.hp} / ATK ${mon.ivs.atk} / DEF ${mon.ivs.def} / SPA ${mon.ivs.spa} / SPD ${mon.ivs.spd} / SPE ${mon.ivs.spe}`
                              : 'IVs: Default'
                          }
                        >
                          ATK:{mon.atk} DEF:{mon.def} SPA:{mon.spa} SPD:{mon.spd} SPE:{mon.spe}
                          {mon.ivs &&
                            ` | IV:${mon.ivs.hp + mon.ivs.atk + mon.ivs.def + mon.ivs.spa + mon.ivs.spd + mon.ivs.spe}/186`}
                          {mon.evs &&
                            ` EV:${mon.evs.hp + mon.evs.atk + mon.evs.def + mon.evs.spa + mon.evs.spd + mon.evs.spe}/510`}
                          <span className="ml-1.5 text-[8px] text-info underline decoration-dotted">
                            {fmtUi('[📊 Graph EV/IV]')}
                          </span>
                          {mon.nextEvolution
                            ? ` // Next Evo: ${formatPokemonName(mon.nextEvolution.name)} @ Lv.${mon.nextEvolution.minLevel}`
                            : ''}
                        </div>
                        {(() => {
                          const currentHeldSpec = mon.heldItem ? BAG_ITEM_CATALOG[mon.heldItem] : undefined;
                          const canEditHeld = Boolean(mon.heldItem) || ownedHeldItems.length > 0;
                          return (
                            <div className="flex flex-wrap items-center gap-1.5 text-[9px] pt-0.5">
                              <span
                                title={currentHeldSpec?.description}
                                className={`border px-1.5 py-0 font-semibold ${
                                  mon.heldItem
                                    ? 'border-warning/50 bg-warning/10 text-warning'
                                    : 'border-base-300 bg-base-200/40 text-base-content/60'
                                }`}
                              >
                                Held: {currentHeldSpec?.name ?? mon.heldItem ?? 'Trống'}
                              </span>
                              {canEditHeld ? (
                                <select
                                  aria-label={`Chọn Held Item cho ${formatPokemonName(mon.name)}`}
                                  disabled={busy}
                                  value={mon.heldItem ?? ''}
                                  title={
                                    currentHeldSpec?.description ??
                                    'Chọn Held Item từ Bag để trang bị trực tiếp'
                                  }
                                  onChange={(e) => {
                                    const nextKey = e.target.value;
                                    void runAction({
                                      type: 'equip_held_item',
                                      partyIndex: idx,
                                      itemKey: nextKey ? nextKey : null,
                                    });
                                  }}
                                  className="max-w-[175px] border border-base-300 bg-base-100 px-1 py-0 text-[9px] disabled:opacity-40"
                                >
                                  <option value="">-- Không cầm --</option>
                                  {mon.heldItem && (
                                    <option value={mon.heldItem}>
                                      ★ {currentHeldSpec?.name ?? mon.heldItem} (Đang cầm)
                                    </option>
                                  )}
                                  {ownedHeldItems
                                    .filter((item) => item.key !== mon.heldItem)
                                    .map((item) => (
                                      <option key={item.key} value={item.key}>
                                        {item.spec.name} (x{item.qty})
                                      </option>
                                    ))}
                                </select>
                              ) : (
                                <span className="text-base-content/45">
                                  (Chưa có Held Item trong Bag)
                                </span>
                              )}
                              {mon.heldItem && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void runAction({ type: 'equip_held_item', partyIndex: idx, itemKey: null })
                                  }
                                  className="border border-base-300 px-1 py-0 text-[9px] text-base-content/75 hover:border-error/60 disabled:opacity-40"
                                >
                                  [Tháo]
                                </button>
                              )}
                            </div>
                          );
                        })()}
                        {((trainer.bag.items?.['bottle-cap'] ?? 0) > 0 ||
                          (trainer.bag.items?.['gold-bottle-cap'] ?? 0) > 0) && (
                          <div className="flex flex-wrap items-center gap-1 text-[9px] pt-0.5">
                            <span className="text-purple-300 font-semibold">Hyper Train:</span>
                            {(trainer.bag.items?.['bottle-cap'] ?? 0) > 0 && (
                              <>
                                <select
                                  aria-label="Hyper Train stat"
                                  value={hyperStat}
                                  onChange={(e) =>
                                    setHyperStat(e.target.value as 'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe')
                                  }
                                  className="border border-base-300 bg-base-100 px-1 py-0 text-[9px]"
                                >
                                  <option value="hp">HP ({mon.ivs?.hp ?? 15})</option>
                                  <option value="atk">ATK ({mon.ivs?.atk ?? 15})</option>
                                  <option value="def">DEF ({mon.ivs?.def ?? 15})</option>
                                  <option value="spa">SPA ({mon.ivs?.spa ?? 15})</option>
                                  <option value="spd">SPD ({mon.ivs?.spd ?? 15})</option>
                                  <option value="spe">SPE ({mon.ivs?.spe ?? 15})</option>
                                </select>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void runAction({
                                      type: 'hyper_train',
                                      partyIndex: idx,
                                      stat: hyperStat,
                                    })
                                  }
                                  className="border border-purple-400/60 bg-purple-500/15 px-1.5 py-0 text-[9px] text-purple-300 hover:bg-purple-500/25 disabled:opacity-40"
                                >
                                  {fmtUi(`Bottle Cap (x${trainer.bag.items?.['bottle-cap'] ?? 0}) → 31`)}
                                </button>
                              </>
                            )}
                            {(trainer.bag.items?.['gold-bottle-cap'] ?? 0) > 0 && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void runAction({
                                    type: 'hyper_train',
                                    partyIndex: idx,
                                    stat: 'all',
                                  })
                                }
                                className="border border-warning/70 bg-warning/15 px-1.5 py-0 text-[9px] text-warning font-semibold hover:bg-warning/25 disabled:opacity-40"
                              >
                                {fmtUi(`Gold Cap (x${trainer.bag.items?.['gold-bottle-cap'] ?? 0}) All→31`)}
                              </button>
                            )}
                          </div>
                        )}
                        {(() => {
                          const totalEvs = mon.evs
                            ? mon.evs.hp + mon.evs.atk + mon.evs.def + mon.evs.spa + mon.evs.spd + mon.evs.spe
                            : 0;
                          const ownedEvBerries = Object.entries(EV_REDUCING_BERRIES).filter(
                            ([bk, statKey]) => (trainer.bag.berries?.[bk] ?? 0) > 0 && (mon.evs?.[statKey] ?? 0) > 0,
                          );
                          const hasPrism = (trainer.bag.items?.['tera-prism'] ?? 0) > 0;
                          const hasShinyPrism = (trainer.bag.items?.['shiny-prism'] ?? 0) > 0 && !mon.isShiny;
                          const hasMochi = (trainer.bag.items?.['fresh-start-mochi'] ?? 0) > 0 && totalEvs > 0;
                          if (!hasPrism && !hasShinyPrism && !hasMochi && ownedEvBerries.length === 0) return null;
                          return (
                            <div className="flex flex-wrap items-center gap-1 text-[9px] pt-0.5">
                              {hasPrism && (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setTeraPickerIdx(teraPickerIdx === idx ? null : idx)}
                                    className="border border-cyan-400/60 bg-cyan-500/15 px-1.5 py-0 text-[9px] text-cyan-300 font-semibold hover:bg-cyan-500/25 disabled:opacity-40"
                                  >
                                    {fmtUi(`💎 Đổi Tera (x${trainer.bag.items?.['tera-prism'] ?? 0})`)}
                                  </button>
                                  {teraPickerIdx === idx && (
                                    <select
                                      aria-label="Chọn Tera Type mới"
                                      defaultValue=""
                                      onChange={(e) => {
                                        const chosen = e.target.value;
                                        if (!chosen) return;
                                        setTeraPickerIdx(null);
                                        void runAction({
                                          type: 'change_tera_type',
                                          partyIndex: idx,
                                          teraType: chosen,
                                        });
                                      }}
                                      className="border border-cyan-400/60 bg-base-100 px-1 py-0 text-[9px]"
                                    >
                                      <option value="">-- Chọn hệ Tera --</option>
                                      {TERA_TYPES.filter((t) => t !== (mon.teraType ?? mon.types[0])).map((t) => (
                                        <option key={t} value={t}>
                                          {t.toUpperCase()}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </div>
                              )}
                              {hasShinyPrism && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void runAction({ type: 'use_shiny_prism', partyIndex: idx })}
                                  title="Dùng 1x Shiny Prism chuyển hóa vĩnh viễn Pokémon này thành ★ Shiny"
                                  className="border border-purple-400/70 bg-purple-500/15 px-1.5 py-0 text-[9px] text-purple-300 font-semibold hover:bg-purple-500/25 disabled:opacity-40"
                                >
                                  {fmtUi(`✨ Hóa ★ Shiny (x${trainer.bag.items?.['shiny-prism'] ?? 0})`)}
                                </button>
                              )}
                              {hasMochi && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void runAction({ type: 'reset_pokemon_evs', partyIndex: idx })}
                                  title="Dùng 1x Fresh-Start Mochi tẩy toàn bộ 510 EV về 0"
                                  className="border border-error/60 bg-error/15 px-1.5 py-0 text-[9px] text-error font-semibold hover:bg-error/25 disabled:opacity-40"
                                >
                                  {fmtUi(`🧪 Tẩy EV Mochi (x${trainer.bag.items?.['fresh-start-mochi'] ?? 0})`)}
                                </button>
                              )}
                              {ownedEvBerries.map(([bk, statKey]) => (
                                <button
                                  key={bk}
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void runAction({ type: 'use_bag_item', itemKey: bk, partyIndex: idx })
                                  }
                                  title={`Giảm 10 ${statKey.toUpperCase()} EV (${BAG_ITEM_CATALOG[bk]?.name ?? bk})`}
                                  className="border border-warning/50 bg-warning/10 px-1.5 py-0 text-[9px] text-warning hover:bg-warning/20 disabled:opacity-40"
                                >
                                  -10 {statKey.toUpperCase()} EV ({trainer.bag.berries?.[bk] ?? 0})
                                </button>
                              ))}
                            </div>
                          );
                        })()}
                        <div className="pt-0.5 space-y-1">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[9px] text-base-content/55">Skills (bấm để đổi):</span>
                            {mon.moves.map((m, mIdx) => {
                              const isEditingThis =
                                editingSkill?.partyIndex === idx && editingSkill?.moveSlot === mIdx;
                              const activeBuildFit =
                                editingSkill?.partyIndex === idx
                                  ? evaluateMoveAgainstBuild(m, editingBuildGuide, mon.types)
                                  : { tier: 'none' as const, reason: '' };
                              const activeOutlineClass =
                                activeBuildFit.tier === 'core'
                                  ? 'vs-skill-build-core'
                                  : activeBuildFit.tier === 'role'
                                    ? 'vs-skill-build-role'
                                    : '';
                              return (
                                <button
                                  key={`${m.name}-${mIdx}`}
                                  type="button"
                                  onClick={() =>
                                    setEditingSkill(
                                      isEditingThis ? null : { partyIndex: idx, moveSlot: mIdx },
                                    )
                                  }
                                  title={`Bấm để đổi chiêu #${mIdx + 1} (${formatPokemonName(m.name)} — ${m.type.toUpperCase()} PWR ${m.power ?? '—'})${activeBuildFit.reason ? ` | ★ ${activeBuildFit.reason}` : ''}`}
                                  className={`border px-1.5 py-0 text-[9px] transition-colors ${
                                    isEditingThis
                                      ? 'border-info bg-info/20 text-info font-semibold'
                                      : 'border-base-300 bg-base-200/60 text-base-content/85 hover:border-info/60'
                                  } ${activeOutlineClass}`}
                                >
                                  {activeBuildFit.tier === 'core' ? '★ ' : activeBuildFit.tier === 'role' ? '☆ ' : ''}
                                  #{mIdx + 1} {formatPokemonName(m.name)} [{m.type.toUpperCase()}
                                  {m.power ? ` · ${m.power}` : ''}]
                                </button>
                              );
                            })}
                          </div>

                          {editingSkill?.partyIndex === idx && (() => {
                            const slot = editingSkill.moveSlot;
                            const curMove = mon.moves[slot];
                            const unlockedList = mon.unlockedMoves ?? [];
                            const ownedTms = TM_HM_KEYS.filter((tk) => (trainer.bag.items?.[tk] ?? 0) > 0).filter(
                              (tk) => {
                                const tm = TM_HM_CATALOG[tk]!;
                                if (mon.moves.some((m) => m.name === tm.move.name)) return false;
                                return editingAllowedMoves ? editingAllowedMoves.has(tm.move.name) : true;
                              },
                            );
                            return (
                              <div className="border border-info/60 bg-base-200/70 p-2 space-y-1.5 text-[9px]">
                                <div className="flex items-center justify-between border-b border-base-300 pb-1">
                                  <span className="font-semibold text-info">
                                    Đổi Slot #{slot + 1} ({curMove ? formatPokemonName(curMove.name) : 'Trống'}):
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setEditingSkill(null)}
                                    className="border border-base-300 bg-base-100 px-1.5 py-0 text-[9px]"
                                  >
                                    Đóng
                                  </button>
                                </div>

                                {editingBuildGuide && (
                                  <div className="border border-white/40 bg-base-100/80 px-2 py-1 flex flex-wrap items-center gap-1 text-[9px]">
                                    <span className="font-semibold text-base-content">
                                      Suggested Build ({editingBuildGuide.role}):
                                    </span>
                                    {editingBuildGuide.moveset.map((pick) => (
                                      <span
                                        key={pick.name}
                                        className="border border-white/80 bg-base-200/90 px-1 py-0 text-[8px] font-semibold text-base-content"
                                      >
                                        ★ {formatPokemonName(pick.name)} ({pick.roleTag})
                                      </span>
                                    ))}
                                    <span className="text-[8px] text-base-content/65 ml-auto">
                                      Viền sáng trắng = Hợp Suggested Build
                                    </span>
                                  </div>
                                )}

                                <div className="space-y-1">
                                  <div className="text-base-content/65">
                                    Skills đã mở khóa ({unlockedList.length}):
                                  </div>
                                  {unlockedList.length === 0 ? (
                                    <div className="text-base-content/45">
                                      // Chưa có skill dự phòng — lên cấp sẽ tự mở thêm!
                                    </div>
                                  ) : (
                                    <div className="flex flex-wrap gap-1">
                                      {unlockedList.map((um) => {
                                        const buildFit = evaluateMoveAgainstBuild(um, editingBuildGuide, mon.types);
                                        const fitOutlineClass =
                                          buildFit.tier === 'core'
                                            ? 'vs-skill-build-core text-white'
                                            : buildFit.tier === 'role'
                                              ? 'vs-skill-build-role'
                                              : '';
                                        return (
                                          <button
                                            key={um.name}
                                            type="button"
                                            disabled={busy}
                                            title={buildFit.reason || undefined}
                                            onClick={() => {
                                              setEditingSkill(null);
                                              void runAction({
                                                type: 'equip_unlocked_move',
                                                partyIndex: idx,
                                                moveName: um.name,
                                                moveSlot: slot,
                                              });
                                            }}
                                            className={`border border-success/60 bg-success/15 px-1.5 py-0.5 text-[9px] text-success font-semibold hover:bg-success/25 disabled:opacity-40 ${fitOutlineClass}`}
                                          >
                                            {buildFit.tier === 'core' ? '★ ' : buildFit.tier === 'role' ? '☆ ' : ''}
                                            {formatPokemonName(um.name)} [{um.type.toUpperCase()} {um.power ?? '—'}]
                                            {buildFit.roleTag ? ` · ${buildFit.roleTag}` : ''}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>

                                <div className="space-y-1 pt-1 border-t border-base-300/60">
                                  <div className="text-base-content/65">
                                    Dùng TM/HM trong Túi ({ownedTms.length} đĩa tương thích):
                                  </div>
                                  {ownedTms.length === 0 ? (
                                    <div className="text-base-content/45">
                                      // Chưa có TM/HM tương thích trong túi (mua ở Mart &amp; Center hoặc đánh Boss/Wild).
                                    </div>
                                  ) : (
                                    <div className="flex flex-wrap gap-1">
                                      {ownedTms.map((tk) => {
                                        const tm = TM_HM_CATALOG[tk]!;
                                        const qty = trainer.bag.items?.[tk] ?? 0;
                                        const buildFit = evaluateMoveAgainstBuild(
                                          tm.move,
                                          editingBuildGuide,
                                          mon.types,
                                        );
                                        const fitOutlineClass =
                                          buildFit.tier === 'core'
                                            ? 'vs-skill-build-core text-white'
                                            : buildFit.tier === 'role'
                                              ? 'vs-skill-build-role'
                                              : '';
                                        return (
                                          <button
                                            key={tk}
                                            type="button"
                                            disabled={busy}
                                            title={buildFit.reason || undefined}
                                            onClick={() => {
                                              setEditingSkill(null);
                                              void runAction({
                                                type: 'teach_tm_hm',
                                                tmKey: tk,
                                                partyIndex: idx,
                                                moveSlot: slot,
                                                compatible: true,
                                              });
                                            }}
                                            className={`border border-warning/60 bg-warning/15 px-1.5 py-0.5 text-[9px] text-warning font-semibold hover:bg-warning/25 disabled:opacity-40 ${fitOutlineClass}`}
                                          >
                                            {buildFit.tier === 'core' ? '★ ' : buildFit.tier === 'role' ? '☆ ' : ''}
                                            {tm.code}: {formatPokemonName(tm.move.name)} ({tm.isHm ? 'HM' : `x${qty}`})
                                            {buildFit.roleTag ? ` · ${buildFit.roleTag}` : ''}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                        {(() => {
                          const evoOptions =
                            (mon.evolutionBranches?.length ?? 0) > 0
                              ? mon.evolutionBranches!
                              : mon.nextEvolution
                                ? [mon.nextEvolution]
                                : [];
                          if (evoOptions.length === 0) return null;
                          return (
                            <div className="pt-1 border-t border-base-300/60 flex flex-wrap items-center gap-1">
                              <span className="text-[9px] text-warning font-semibold">Tiến hóa:</span>
                              {evoOptions.map((br) => {
                                const canEvolve = mon.level >= br.minLevel;
                                return (
                                  <button
                                    key={br.dexId}
                                    type="button"
                                    disabled={busy || !canEvolve}
                                    onClick={() =>
                                      void runAction({
                                        type: 'evolve_pokemon',
                                        partyIndex: idx,
                                        targetDexId: br.dexId,
                                      })
                                    }
                                    title={
                                      canEvolve
                                        ? `Bấm để tiến hóa thành ${formatPokemonName(br.name)}`
                                        : `Cần đạt Lv.${br.minLevel} để tiến hóa`
                                    }
                                    className={`border px-1.5 py-0 text-[9px] disabled:opacity-40 ${
                                      canEvolve
                                        ? 'border-warning bg-warning/20 text-warning font-semibold hover:bg-warning/30'
                                        : 'border-warning/50 bg-warning/5 text-warning/80'
                                    }`}
                                  >
                                    {fmtUi(
                                      canEvolve
                                        ? `✨ Tiến hóa → ${formatPokemonName(br.name)}`
                                        : `→ ${formatPokemonName(br.name)} (Lv.${br.minLevel})`,
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>

                {(() => {
                  const allRoster = [...trainer.party, ...trainer.box];
                  const selectedCompare = compareUids
                    .map((uid) => allRoster.find((m) => m.uid === uid))
                    .filter((m): m is NonNullable<typeof m> => Boolean(m));
                  if (selectedCompare.length === 0) return null;
                  const monA = selectedCompare[0]!;
                  const monB = selectedCompare[1] ?? null;
                  const summaryA = summarizePokemonCombatMetrics(monA);
                  const summaryB = monB ? summarizePokemonCombatMetrics(monB) : null;
                  const statKeys = ['maxHp', 'atk', 'def', 'spa', 'spd', 'spe'] as const;
                  return (
                    <div className="border border-success/60 bg-base-100 p-2.5 space-y-2 text-[10px]">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1">
                        <span className="font-semibold text-success">
                          {fmtUi(`⚖ So sánh Chỉ số & DPS (${selectedCompare.length}/2 đã chọn — bấm nút ⚖ ở Party hoặc PC Box)`)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setCompareUids([])}
                          className="border border-base-300 px-1.5 py-0 text-[9px] hover:border-error/60"
                        >
                          {fmtUi('Đóng [×]')}
                        </button>
                      </div>
                      {!summaryB || !monB ? (
                        <div className="text-base-content/70">
                          Đã chọn #1:{' '}
                          <span className="font-semibold text-info">{formatPokemonName(summaryA.displayName)}</span>{' '}
                          (Lv.{summaryA.level} · BST {summaryA.bst} · IV {summaryA.ivTotal}/186 · EV{' '}
                          {summaryA.evTotal}/510 · DPS Score {summaryA.estimatedDpsPower}). Hãy chọn thêm 1 Pokémon nữa để đối chiếu trực tiếp!
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-[10px]">
                            <thead>
                              <tr className="border-b border-base-300 text-base-content/70">
                                <th className="py-1 pr-2">Chỉ số</th>
                                <th className="py-1 pr-2 text-info">
                                  {formatPokemonName(summaryA.displayName)} (Lv.{summaryA.level})
                                </th>
                                <th className="py-1 pr-2 text-warning">
                                  {formatPokemonName(summaryB.displayName)} (Lv.{summaryB.level})
                                </th>
                                <th className="py-1">Chênh lệch</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-base-300/40">
                              {statKeys.map((sk) => {
                                const a = monA[sk];
                                const b = monB[sk];
                                const diff = a - b;
                                return (
                                  <tr key={sk}>
                                    <td className="py-0.5 pr-2 uppercase text-base-content/60">
                                      {sk === 'maxHp' ? 'HP' : sk}
                                    </td>
                                    <td className={`py-0.5 pr-2 ${diff > 0 ? 'text-success font-bold' : ''}`}>{a}</td>
                                    <td className={`py-0.5 pr-2 ${diff < 0 ? 'text-success font-bold' : ''}`}>{b}</td>
                                    <td className={diff > 0 ? 'text-info' : diff < 0 ? 'text-warning' : 'text-base-content/50'}>
                                      {diff > 0 ? `+${diff} (A)` : diff < 0 ? `+${Math.abs(diff)} (B)` : '='}
                                    </td>
                                  </tr>
                                );
                              })}
                              <tr>
                                <td className="py-0.5 pr-2 text-base-content/60">BST / IV / EV</td>
                                <td className="py-0.5 pr-2">{summaryA.bst} / {summaryA.ivTotal} / {summaryA.evTotal}</td>
                                <td className="py-0.5 pr-2">{summaryB.bst} / {summaryB.ivTotal} / {summaryB.evTotal}</td>
                                <td className="text-base-content/70">
                                  {fmtUi(
                                    `DPS: ${summaryA.estimatedDpsPower} vs ${summaryB.estimatedDpsPower} | 💎 ${summaryA.teraType.toUpperCase()} vs ${summaryB.teraType.toUpperCase()}`,
                                  )}
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
                <div className="border-b border-base-300 pb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">// PC Box Storage ({trainer.box.length})</span>
                    <span className="text-[10px] text-base-content/60">
                      ≤ Lv.{levelCap} | Release nhận ¥ + Rare Candy
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <input
                      type="text"
                      value={pcSearch}
                      onChange={(e) => setPcSearch(e.target.value)}
                      placeholder="tìm tên/hệ/biệt danh..."
                      className="w-28 border border-base-300 bg-base-100 px-1.5 py-0.5 text-[10px] outline-none"
                    />
                    <select
                      aria-label="Filter PC Box"
                      value={pcFilter}
                      onChange={(e) =>
                        setPcFilter(
                          e.target.value as
                            | 'all'
                            | 'usable'
                            | 'locked'
                            | 'shiny'
                            | 'favorite'
                            | 'legendary'
                            | 'high_iv'
                            | 'evolvable'
                            | 'perfect_6iv'
                            | 'breed_ready'
                            | 'max_ev',
                        )
                      }
                      className="border border-base-300 bg-base-100 px-1.5 py-0.5 text-[10px]"
                    >
                      <option value="all">All</option>
                      <option value="usable">{fmtUi(`Usable (≤ Lv.${levelCap})`)}</option>
                      <option value="locked">Locked (&gt; Lv.{levelCap})</option>
                      <option value="shiny">{fmtUi('★ Shiny')}</option>
                      <option value="favorite">{fmtUi('🔒 Favorite')}</option>
                      <option value="legendary">{fmtUi('⭐ Legendary / Mythical')}</option>
                      <option value="high_iv">{fmtUi('📈 IV ≥ 150')}</option>
                      <option value="perfect_6iv">{fmtUi('💯 6×31 IV (186)')}</option>
                      <option value="breed_ready">{fmtUi('🥚 Sẵn sàng Lai')}</option>
                      <option value="max_ev">{fmtUi('⚡ Max EV (510)')}</option>
                      <option value="evolvable">{fmtUi('✨ Có thể tiến hóa')}</option>
                    </select>
                    <select
                      aria-label="Filter PC Type"
                      value={pcTypeFilter}
                      onChange={(e) => setPcTypeFilter(e.target.value)}
                      className="border border-base-300 bg-base-100 px-1.5 py-0.5 text-[10px]"
                    >
                      <option value="all">Hệ: Tất cả</option>
                      {TERA_TYPES.map((t) => (
                        <option key={t} value={t}>
                          Hệ {t.toUpperCase()}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Sort PC Box"
                      value={pcSort}
                      onChange={(e) =>
                        setPcSort(
                          e.target.value as
                            | 'recent'
                            | 'level_desc'
                            | 'level_asc'
                            | 'rarity_desc'
                            | 'dex'
                            | 'bst_desc'
                            | 'iv_desc'
                            | 'spe_desc',
                        )
                      }
                      className="border border-base-300 bg-base-100 px-1.5 py-0.5 text-[10px]"
                    >
                      <option value="recent">Mới nhất</option>
                      <option value="level_desc">{fmtUi('Level ↓')}</option>
                      <option value="level_asc">{fmtUi('Level ↑')}</option>
                      <option value="rarity_desc">{fmtUi('Rarity ↓')}</option>
                      <option value="bst_desc">{fmtUi('BST ↓')}</option>
                      <option value="iv_desc">{fmtUi('Tổng IV ↓')}</option>
                      <option value="spe_desc">{fmtUi('Tốc độ SPE ↓')}</option>
                      <option value="dex">Dex #</option>
                    </select>
                  </div>
                </div>

                {(() => {
                  const rarityRank: Record<string, number> = {
                    mythical: 6,
                    legendary: 5,
                    epic: 4,
                    rare: 3,
                    uncommon: 2,
                    common: 1,
                  };
                  const q = pcSearch.trim().toLowerCase();
                  const ivSumOf = (m: (typeof trainer.box)[number]) =>
                    m.ivs ? m.ivs.hp + m.ivs.atk + m.ivs.def + m.ivs.spa + m.ivs.spd + m.ivs.spe : 0;
                  const bstSumOf = (m: (typeof trainer.box)[number]) =>
                    m.baseStats
                      ? m.baseStats.hp + m.baseStats.atk + m.baseStats.def + m.baseStats.spa + m.baseStats.spd + m.baseStats.spe
                      : 0;
                  const evSumOf = (m: (typeof trainer.box)[number]) =>
                    m.evs ? m.evs.hp + m.evs.atk + m.evs.def + m.evs.spa + m.evs.spd + m.evs.spe : 0;
                  const indexed = trainer.box
                    .map((mon, originalIdx) => ({ mon, originalIdx }))
                    .filter(({ mon }) => {
                      if (pcTypeFilter !== 'all' && !mon.types.includes(pcTypeFilter) && mon.teraType !== pcTypeFilter) {
                        return false;
                      }
                      if (pcFilter === 'usable' && mon.level > levelCap) return false;
                      if (pcFilter === 'locked' && mon.level <= levelCap) return false;
                      if (pcFilter === 'shiny' && !mon.isShiny) return false;
                      if (pcFilter === 'favorite' && !mon.isFavorite) return false;
                      if (
                        pcFilter === 'legendary' &&
                        mon.rarity !== 'legendary' &&
                        mon.rarity !== 'mythical'
                      ) {
                        return false;
                      }
                      if (pcFilter === 'high_iv' && ivSumOf(mon) < 150) return false;
                      if (pcFilter === 'perfect_6iv' && ivSumOf(mon) < 186) return false;
                      if (pcFilter === 'max_ev' && evSumOf(mon) < 510) return false;
                      if (
                        pcFilter === 'breed_ready' &&
                        (mon.breedCooldownUntilMs ?? 0) > nowMs
                      ) {
                        return false;
                      }
                      if (pcFilter === 'evolvable') {
                        const evoOptions =
                          (mon.evolutionBranches?.length ?? 0) > 0
                            ? mon.evolutionBranches!
                            : mon.nextEvolution
                              ? [mon.nextEvolution]
                              : [];
                        if (!evoOptions.some((br) => mon.level >= br.minLevel)) return false;
                      }
                      if (!q) return true;
                      return (
                        mon.name.toLowerCase().includes(q) ||
                        (mon.nickname ?? '').toLowerCase().includes(q) ||
                        mon.types.some((t) => t.toLowerCase().includes(q)) ||
                        (mon.teraType ?? '').toLowerCase().includes(q) ||
                        (mon.rarity ?? '').includes(q)
                      );
                    });

                  if (pcSort === 'recent') indexed.reverse();
                  else if (pcSort === 'level_desc') indexed.sort((a, b) => b.mon.level - a.mon.level);
                  else if (pcSort === 'level_asc') indexed.sort((a, b) => a.mon.level - b.mon.level);
                  else if (pcSort === 'rarity_desc') {
                    indexed.sort(
                      (a, b) =>
                        (rarityRank[b.mon.rarity ?? 'common'] ?? 0) -
                          (rarityRank[a.mon.rarity ?? 'common'] ?? 0) ||
                        b.mon.level - a.mon.level,
                    );
                  } else if (pcSort === 'bst_desc') indexed.sort((a, b) => bstSumOf(b.mon) - bstSumOf(a.mon));
                  else if (pcSort === 'iv_desc') indexed.sort((a, b) => ivSumOf(b.mon) - ivSumOf(a.mon));
                  else if (pcSort === 'spe_desc') indexed.sort((a, b) => b.mon.spe - a.mon.spe);
                  else if (pcSort === 'dex') indexed.sort((a, b) => a.mon.dexId - b.mon.dexId);

                  if (indexed.length === 0) {
                    return (
                      <div className="text-base-content/50 text-[10px]">
                        // Không có Pokémon nào trong PC Box khớp bộ lọc.
                      </div>
                    );
                  }

                  const targetSlot =
                    swapPartySlot !== null && trainer.party[swapPartySlot]
                      ? swapPartySlot
                      : trainer.party.length >= 6
                        ? trainer.party.length - 1
                        : null;

                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {indexed.map(({ mon, originalIdx }) => {
                        const isOverCap = mon.level > levelCap;
                        const isBoxPopoverOpen =
                          statPopover?.location === 'box' && statPopover.boxUid === mon.uid;
                        const boxIvSum = ivSumOf(mon);
                        const boxEvSum = evSumOf(mon);
                        return (
                          <div
                            key={mon.uid}
                            data-box-card-uid={mon.uid}
                            onClick={(e) => {
                              if ((e.target as HTMLElement).closest('button, select, input, a')) return;
                              const anchorRect = toPopoverAnchorRect(e.currentTarget);
                              inspectPokemonInDex(mon.dexId);
                              setSelectedBoxUid((cur) => (cur === mon.uid ? null : mon.uid));
                              setStatPopover((cur) =>
                                cur?.location === 'box' && cur.boxUid === mon.uid
                                  ? null
                                  : {
                                      location: 'box',
                                      boxUid: mon.uid,
                                      anchorRect,
                                    },
                              );
                            }}
                            title="Click thẻ để mở Graph Popover EV/IV & xem Pokédex"
                            className={`border p-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              isBoxPopoverOpen
                                ? 'border-info bg-info/15 ring-1 ring-info/80'
                                : selectedBoxUid === mon.uid
                                  ? 'border-warning bg-warning/10'
                                  : isOverCap
                                    ? 'border-error/40 bg-error/5 hover:border-warning/60'
                                    : 'border-base-300 bg-base-100 hover:border-warning/60'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold truncate">
                                  {mon.nickname
                                    ? `${mon.nickname} (${formatPokemonName(mon.name)})`
                                    : formatPokemonName(mon.name)}
                                </span>
                                {mon.teraType && (
                                  <span className="border border-cyan-400/50 bg-cyan-500/10 px-1 text-[8px] font-bold text-cyan-300 uppercase">
                                    {fmtUi(`💎 ${mon.teraType}`)}
                                  </span>
                                )}
                                {mon.isShiny && (
                                  <span className="border border-warning bg-warning/20 px-1 text-[8px] font-bold text-warning">
                                    {fmtUi('★ SHINY')}
                                  </span>
                                )}
                                {mon.isFavorite && (
                                  <span className="border border-warning/70 bg-warning/15 px-1 text-[8px] font-bold text-warning">
                                    {fmtUi('🔒 FAV LOCK')}
                                  </span>
                                )}
                                {mon.rarity && (
                                  <span
                                    className={`inline-flex items-center rounded-sm border px-1 py-0.5 text-[8px] font-bold uppercase leading-none ${RARITY_BADGE_CLASS[mon.rarity]}`}
                                  >
                                    {mon.rarity}
                                  </span>
                                )}
                                {isOverCap && (
                                  <span className="border border-error/60 bg-error/15 px-1 text-[8px] font-bold text-error uppercase">
                                    LOCKED &gt; Lv.{levelCap}
                                  </span>
                                )}
                              </div>
                              <div className="text-[9px] text-base-content/60">
                                Lv.{mon.level} [{mon.types.join('/')}] | ATK:{mon.atk} SPE:{mon.spe} | IV:{boxIvSum}/186 EV:{boxEvSum}/510
                                <span className="ml-1.5 text-[8px] text-info underline decoration-dotted">
                                  {fmtUi('[📊 Graph EV/IV]')}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setCompareUids((prev) =>
                                    prev.includes(mon.uid)
                                      ? prev.filter((id) => id !== mon.uid)
                                      : [...prev, mon.uid].slice(-2),
                                  )
                                }
                                title="Chọn vào bảng So sánh Chỉ số & DPS (tối đa 2 Pokémon)"
                                className={`border px-1.5 py-0.5 text-[10px] ${
                                  compareUids.includes(mon.uid)
                                    ? 'border-success bg-success/20 text-success font-semibold'
                                    : 'border-base-300 text-base-content/70 hover:border-success/60'
                                }`}
                              >
                                {fmtUi('⚖')}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void runAction({ type: 'toggle_favorite', location: 'box', index: originalIdx })
                                }
                                title={
                                  mon.isFavorite
                                    ? 'Bỏ khóa Favorite (cho phép Release)'
                                    : 'Khóa Favorite để bảo vệ chống Release nhầm'
                                }
                                className={`border px-1.5 py-0.5 text-[10px] ${
                                  mon.isFavorite
                                    ? 'border-warning/70 bg-warning/20 text-warning font-semibold'
                                    : 'border-base-300 text-base-content/60 hover:border-warning/50'
                                }`}
                              >
                                {fmtUi(mon.isFavorite ? '🔒' : '🔓')}
                              </button>
                              <button
                                type="button"
                                disabled={busy || isOverCap}
                                onClick={() => {
                                  if (statPopover?.location === 'box' && statPopover.boxUid === mon.uid) {
                                    setStatPopover(null);
                                  }
                                  if (targetSlot !== null) {
                                    setSwapPartySlot(null);
                                    void runAction({
                                      type: 'swap_party_box',
                                      partyIndex: targetSlot,
                                      boxIndex: originalIdx,
                                    });
                                  } else {
                                    void runAction({ type: 'withdraw_pc', boxIndex: originalIdx });
                                  }
                                }}
                                title={
                                  isOverCap
                                    ? `Cần hạ Boss để mở khóa Lv.${mon.level}`
                                    : targetSlot !== null
                                      ? `Đổi vào Slot #${targetSlot + 1} (${formatPokemonName(trainer.party[targetSlot]?.name ?? '')})`
                                      : 'Thêm vào đội hình'
                                }
                                className="border border-info/50 bg-info/10 px-1.5 py-0.5 text-[10px] text-info disabled:opacity-35"
                              >
                                {fmtUi(targetSlot !== null ? `Swap → #${targetSlot + 1}` : '+ To Party')}
                              </button>
                              <button
                                type="button"
                                disabled={busy || Boolean(mon.isFavorite)}
                                onClick={() => {
                                  if (statPopover?.location === 'box' && statPopover.boxUid === mon.uid) {
                                    setStatPopover(null);
                                  }
                                  void runAction({ type: 'transfer_pc', boxIndex: originalIdx });
                                }}
                                title={
                                  mon.isFavorite
                                    ? 'Đã khóa Favorite — hãy mở khóa trước khi Release'
                                    : 'Release vĩnh viễn để nhận PokéYen (+Rare Candy nếu hiếm/Lv≥20)'
                                }
                                className="border border-warning/50 bg-warning/10 px-1.5 py-0.5 text-[10px] text-warning disabled:opacity-35"
                              >
                                Release
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {statPopover &&
                (() => {
                  if (statPopover.location === 'party') {
                    const mon = trainer.party[statPopover.partyIndex];
                    if (!mon) return null;
                    return (
                      <PokemonStatPopover
                        mon={mon}
                        location="party"
                        partyIndex={statPopover.partyIndex}
                        levelCap={levelCap}
                        isLead={statPopover.partyIndex === trainer.activePartyIndex}
                        swapPartySlot={swapPartySlot}
                        busy={busy}
                        anchorRect={statPopover.anchorRect}
                        onClose={() => setStatPopover(null)}
                        onSetLead={(targetIdx) => void runAction({ type: 'set_lead', partyIndex: targetIdx })}
                        onToggleSwap={(targetIdx) => {
                          if (swapPartySlot !== null && swapPartySlot !== targetIdx) {
                            const from = swapPartySlot;
                            setSwapPartySlot(null);
                            void runAction({ type: 'reorder_party', fromIndex: from, toIndex: targetIdx });
                          } else {
                            setSwapPartySlot((cur) => (cur === targetIdx ? null : targetIdx));
                          }
                        }}
                        onInspectDex={(dexId) => {
                          inspectPokemonInDex(dexId);
                          setShowPokedex(true);
                        }}
                      />
                    );
                  }
                  const boxIndex = trainer.box.findIndex((m) => m.uid === statPopover.boxUid);
                  const boxMon = boxIndex >= 0 ? trainer.box[boxIndex] : undefined;
                  if (!boxMon) return null;
                  const targetSlot =
                    swapPartySlot !== null && trainer.party[swapPartySlot]
                      ? swapPartySlot
                      : trainer.party.length >= 6
                        ? trainer.party.length - 1
                        : null;
                  const moveToPartyLabel =
                    targetSlot !== null
                      ? `Swap → #${targetSlot + 1}`
                      : '+ To Party';
                  return (
                    <PokemonStatPopover
                      mon={boxMon}
                      location="box"
                      boxIndex={boxIndex}
                      levelCap={levelCap}
                      swapPartySlot={swapPartySlot}
                      busy={busy}
                      anchorRect={statPopover.anchorRect}
                      moveToPartyLabel={moveToPartyLabel}
                      onMoveToParty={() => {
                        if (targetSlot !== null) {
                          setSwapPartySlot(null);
                          void runAction({
                            type: 'swap_party_box',
                            partyIndex: targetSlot,
                            boxIndex,
                          });
                        } else {
                          void runAction({ type: 'withdraw_pc', boxIndex });
                        }
                      }}
                      onClose={() => setStatPopover(null)}
                      onInspectDex={(dexId) => {
                        inspectPokemonInDex(dexId);
                        setShowPokedex(true);
                      }}
                    />
                  );
                })()}
            </div>
          ) : tab === 'dispatch' ? (
            /* Dispatch Missions (Non-blocking EXP farming) */
            <div className="space-y-3 max-w-4xl">
              <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
                  <span className="font-semibold">
                    // Dispatch Center ({trainer.dispatches?.length ?? 0}/{MAX_ACTIVE_DISPATCHES} slots)
                  </span>
                  <span className="text-[10px] text-warning">
                    {fmtUi('⚠ Pokémon đang Dispatch KHÔNG thể đi PvE & PvP cho tới khi hoàn tất!')}
                  </span>
                </div>

                {(() => {
                  const daily = getDispatchDailyStatus(trainer, nowMs);
                  const allOwned = [...trainer.party, ...trainer.box];
                  const activeUids = new Set((trainer.dispatches ?? []).map((d) => d.pokemonUid));
                  const available = allOwned.filter((m) => !activeUids.has(m.uid));
                  const chosenUid = available.some((m) => m.uid === dispatchUid)
                    ? dispatchUid
                    : available[0]?.uid ?? '';
                  const chosenMon = available.find((m) => m.uid === chosenUid) ?? null;
                  const selectedMission = DISPATCH_MISSIONS.find((m) => m.id === dispatchMissionId);
                  const isLegendaryBlocked = Boolean(
                    selectedMission?.isLegendary && daily.legendaryRemainingToday <= 0,
                  );
                  const previewRate =
                    chosenMon && selectedMission
                      ? Math.round(computeDispatchSuccessRate(chosenMon, selectedMission) * 100)
                      : null;
                  return (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className={daily.remainingToday > 0 ? 'text-info font-semibold' : 'text-error font-semibold'}>
                            Lượt hôm nay: {daily.usedToday}/{MAX_DAILY_DISPATCHES} (Reset 00:00)
                          </span>
                          <span className={daily.legendaryRemainingToday > 0 ? 'text-warning font-semibold' : 'text-error font-semibold'}>
                            Legendary: {daily.legendaryUsedToday}/{MAX_DAILY_LEGENDARY_DISPATCHES}/ngày
                          </span>
                        </div>
                        {selectedMission && (
                          <span className="text-warning">
                            {previewRate !== null ? `Tỷ lệ thành công: ${previewRate}% | ` : ''}
                            Quà: {selectedMission.bonusLootText}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="Select Pokemon to dispatch"
                          value={chosenUid}
                          onChange={(e) => setDispatchUid(e.target.value)}
                          className="border border-base-300 bg-base-100 px-2 py-1 text-[11px] outline-none"
                        >
                          {available.length === 0 ? (
                            <option value="">Tất cả Pokémon đang Dispatch</option>
                          ) : (
                            available.map((m) => (
                              <option key={m.uid} value={m.uid}>
                                {formatPokemonName(m.name)} Lv.{m.level} [{(m.rarity ?? 'common').toUpperCase()}]
                              </option>
                            ))
                          )}
                        </select>

                        <select
                          aria-label="Select dispatch mission"
                          value={dispatchMissionId}
                          onChange={(e) => setDispatchMissionId(e.target.value)}
                          className="border border-base-300 bg-base-100 px-2 py-1 text-[11px] outline-none"
                        >
                          {DISPATCH_MISSIONS.map((ms) => (
                            <option key={ms.id} value={ms.id}>
                              {ms.isLegendary ? '[1/ngày] ' : ''}
                              {ms.name} (+{ms.rewardExp} EXP, +{ms.rewardYen} ¥, Base {Math.round(ms.baseSuccessRate * 100)}%)
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={
                            busy ||
                            !chosenUid ||
                            daily.remainingToday <= 0 ||
                            isLegendaryBlocked ||
                            (trainer.dispatches?.length ?? 0) >= MAX_ACTIVE_DISPATCHES
                          }
                          onClick={() =>
                            void runAction({
                              type: 'start_dispatch',
                              pokemonUid: chosenUid,
                              missionId: dispatchMissionId,
                            })
                          }
                          className="border border-info/70 bg-info/15 px-3 py-1 font-semibold text-base-content disabled:opacity-40"
                        >
                          {daily.remainingToday <= 0
                            ? '[Hết lượt hôm nay]'
                            : isLegendaryBlocked
                              ? '[Hết lượt Legendary hôm nay]'
                              : `[Start Dispatch${previewRate !== null ? ` (${previewRate}%)` : ''}]`}
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
                <div className="border-b border-base-300 pb-1 font-semibold">
                  // Active Dispatches
                </div>
                {(trainer.dispatches?.length ?? 0) === 0 ? (
                  <div className="text-[10px] text-base-content/55">
                    // Chưa có Pokémon nào đang đi Dispatch.
                  </div>
                ) : (
                  <div className="divide-y divide-base-300/50 border border-base-300 bg-base-100">
                    {trainer.dispatches?.map((job) => {
                      const remMs = Math.max(0, job.endsAtMs - nowMs);
                      const ready = remMs <= 0;
                      const mins = Math.floor(remMs / 60_000);
                      const secs = Math.floor((remMs % 60_000) / 1000);
                      return (
                        <div key={job.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold">
                              {formatDexId(job.dexId)} {formatPokemonName(job.pokemonName)} — {job.missionName}
                            </div>
                            <div className="text-[10px] text-base-content/65">
                              Reward: +{job.rewardExp} EXP, +{job.rewardYen} ¥
                              {job.successRate !== undefined ? ` | Tỷ lệ: ${Math.round(job.successRate * 100)}%` : ''} |{' '}
                              {ready ? (
                                <span className="text-success font-semibold">READY TO CLAIM!</span>
                              ) : (
                                <span>
                                  Còn {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busy || !ready}
                            onClick={() => void runAction({ type: 'claim_dispatch', jobId: job.id })}
                            className="border border-success/60 bg-success/15 px-2.5 py-1 text-[10px] text-success font-semibold disabled:opacity-35"
                          >
                            [Claim EXP + ¥]
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'farm' ? (
            /* Berry Farm (4 Plots: Plant, Water, Harvest) */
            <div className="space-y-3 max-w-4xl">
              <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
                  <span className="font-semibold">// Berry Farm (4 Plots)</span>
                  <span className="text-[10px] text-success">
                    Tưới nước giảm 40% thời gian lớn &amp; +1 Berry thu hoạch (+20% Stone với Sitrus/Pinap)
                  </span>
                </div>

                {(() => {
                  const ownedBerries = Object.entries(BERRY_GROWTH_SPECS).map(([key, spec]) => ({
                    key,
                    name: spec.name,
                    durationSec: Math.round(spec.durationMs / 1000),
                    qty: trainer.bag.berries?.[key] ?? 0,
                  }));
                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {(trainer.berryPlots ?? []).map((plot) => {
                        const isPlanted = Boolean(plot.berryKey);
                        const remMs = isPlanted ? Math.max(0, plot.readyAtMs - nowMs) : 0;
                        const ready = isPlanted && remMs <= 0;
                        const spec = plot.berryKey ? BERRY_GROWTH_SPECS[plot.berryKey] : null;
                        return (
                          <div key={plot.slot} className="border border-base-300 bg-base-100 p-2.5 space-y-2">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold">
                                Plot #{plot.slot + 1}: {spec ? spec.name : 'Đất trống'}
                              </span>
                              {isPlanted && (
                                <span className={ready ? 'text-success font-bold' : 'text-info'}>
                                  {ready ? 'READY!' : `${Math.ceil(remMs / 1000)}s`}
                                </span>
                              )}
                            </div>

                            {!isPlanted ? (
                              <div className="flex flex-wrap gap-1">
                                {ownedBerries.filter((b) => b.qty > 0).length === 0 ? (
                                  <span className="text-[10px] text-base-content/55">
                                    Hết Berry — hãy đi Explore / Dispatch / Đánh Wild để nhặt hạt giống!
                                  </span>
                                ) : (
                                  ownedBerries
                                    .filter((b) => b.qty > 0)
                                    .map((b) => (
                                      <button
                                        key={b.key}
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          void runAction({ type: 'plant_berry', slot: plot.slot, berryKey: b.key })
                                        }
                                        className="border border-success/50 bg-success/10 px-2 py-0.5 text-[10px] text-success disabled:opacity-35"
                                      >
                                        Trồng {b.name} ({b.qty})
                                      </button>
                                    ))
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] text-base-content/65">
                                  {fmtUi(plot.watered ? '💧 Đã tưới (+1 sản lượng)' : 'Chưa tưới nước')}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {!ready && !plot.watered && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void runAction({ type: 'water_berry', slot: plot.slot })}
                                      className="border border-info/60 bg-info/15 px-2 py-0.5 text-[10px] text-info font-semibold disabled:opacity-35"
                                    >
                                      {fmtUi('💧 Tưới (-40% time)')}
                                    </button>
                                  )}
                                  {ready && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void runAction({ type: 'harvest_berry', slot: plot.slot })}
                                      className="border border-warning/70 bg-warning/15 px-2.5 py-0.5 text-[10px] text-warning font-semibold disabled:opacity-35"
                                    >
                                      [Thu hoạch]
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            </div>
          ) : tab === 'daycare' ? (
            /* Daycare Breeding & Egg Incubator */
            (() => {
              const hatchStatus = getDailyEggHatchStatus(trainer, nowMs);
              const todayHatchedDexSet = new Set(hatchStatus.hatchedDexIds);
              const dailyLimitReached = hatchStatus.hatchCount >= MAX_DAILY_EGG_HATCHES;
              return (
            <div className="space-y-3 max-w-4xl">
              <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
                  <span className="font-semibold">// Pokémon Daycare &amp; Breeding Incubator</span>
                  <span className="text-[10px] font-semibold text-info">
                    Nở hôm nay: {hatchStatus.hatchCount}/{MAX_DAILY_EGG_HATCHES} (Còn {hatchStatus.remainingHatches}) · 1 lần/loài/ngày · Cooldown lai: 3 ngày · Phí: ¥{EGG_HATCH_COST_YEN.toLocaleString('en-US')}
                  </span>
                </div>
                <div className="text-[10px] text-base-content/60">
                  Everstone: giữ Nature | Destiny Knot: 5 IV | Flame Body: giảm 50% thời gian ấp | Shiny: 1/64–1/128
                </div>

                {trainer.party.length < 2 ? (
                  <div className="text-[10px] text-base-content/60">
                    // Cần ít nhất 2 Pokémon (Lv.10+) trong Party để lai tạo!
                  </div>
                ) : (() => {
                  const safeParentA = Math.min(breedParentA, trainer.party.length - 1);
                  const safeParentB = Math.min(breedParentB, trainer.party.length - 1);
                  const monA = trainer.party[safeParentA];
                  const monB = trainer.party[safeParentB];
                  const levelTooLow = !monA || !monB || monA.level < 10 || monB.level < 10;
                  const monARemMs = Math.max(0, (monA?.breedCooldownUntilMs ?? 0) - nowMs);
                  const monBRemMs = Math.max(0, (monB?.breedCooldownUntilMs ?? 0) - nowMs);
                  const parentOnCooldown = monARemMs > 0 || monBRemMs > 0;
                  return (
                    <div className="space-y-1.5 text-[10px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1">
                          <span className="text-base-content/60">Bố/Mẹ A (Loài):</span>
                          <select
                            value={safeParentA}
                            onChange={(e) => setBreedParentA(Number(e.target.value))}
                            className="border border-base-300 bg-base-100 px-1.5 py-0.5 outline-none"
                          >
                            {trainer.party.map((m, idx) => {
                              const rem = Math.max(0, (m.breedCooldownUntilMs ?? 0) - nowMs);
                              return (
                                <option key={m.uid} value={idx}>
                                  #{idx + 1} {formatPokemonName(m.name)} Lv.{m.level} [{formatNatureTag(m.nature)}]
                                  {rem > 0 ? ` (Cooldown: ${formatBreedCooldownRemaining(rem)})` : ''}
                                </option>
                              );
                            })}
                          </select>
                        </label>
                        <label className="flex items-center gap-1">
                          <span className="text-base-content/60">Bố/Mẹ B (Egg Moves/IV):</span>
                          <select
                            value={safeParentB}
                            onChange={(e) => setBreedParentB(Number(e.target.value))}
                            className="border border-base-300 bg-base-100 px-1.5 py-0.5 outline-none"
                          >
                            {trainer.party.map((m, idx) => {
                              const rem = Math.max(0, (m.breedCooldownUntilMs ?? 0) - nowMs);
                              return (
                                <option key={m.uid} value={idx}>
                                  #{idx + 1} {formatPokemonName(m.name)} Lv.{m.level}
                                  {rem > 0 ? ` (Cooldown: ${formatBreedCooldownRemaining(rem)})` : ''}
                                </option>
                              );
                            })}
                          </select>
                        </label>
                        <button
                          type="button"
                          disabled={
                            busy ||
                            safeParentA === safeParentB ||
                            levelTooLow ||
                            parentOnCooldown ||
                            (trainer.eggs?.length ?? 0) >= 6
                          }
                          onClick={() =>
                            void runAction({
                              type: 'breed_pokemon',
                              parentAIndex: safeParentA,
                              parentBIndex: safeParentB,
                            })
                          }
                          className="border border-warning/70 bg-warning/15 px-3 py-1 font-semibold text-warning disabled:opacity-35"
                        >
                          {fmtUi('🥚 Đặt Trứng (Breed)')}
                        </button>
                      </div>
                      {safeParentA === safeParentB ? (
                        <div className="text-[10px] text-warning/80">Chọn 2 Pokémon khác nhau.</div>
                      ) : levelTooLow ? (
                        <div className="text-[10px] text-warning/80">
                          Cần cả 2 Pokémon đạt tối thiểu Lv.10 để lai tạo.
                        </div>
                      ) : parentOnCooldown ? (
                        <div className="text-[10px] text-error/85">
                          Đang hồi cooldown lai tạo (3 ngày):{' '}
                          {[
                            monARemMs > 0
                              ? `${formatPokemonName(monA?.name ?? '')} (còn ${formatBreedCooldownRemaining(monARemMs)})`
                              : '',
                            monBRemMs > 0
                              ? `${formatPokemonName(monB?.name ?? '')} (còn ${formatBreedCooldownRemaining(monBRemMs)})`
                              : '',
                          ]
                            .filter(Boolean)
                            .join(', ')}
                          .
                        </div>
                      ) : null}
                    </div>
                  );
                })()}

                <div className="pt-2 border-t border-base-300/60 space-y-1.5">
                  <div className="text-[10px] font-semibold text-info">
                    // Tủ Ấp Trứng ({trainer.eggs?.length ?? 0}/6):
                  </div>
                  {(trainer.eggs?.length ?? 0) === 0 ? (
                    <div className="text-[10px] text-base-content/55">
                      Chưa có Trứng nào đang ấp. Hãy chọn cặp Pokémon Lv.10+ ở trên để tạo Trứng!
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {(trainer.eggs ?? []).map((egg) => {
                        const remMs = Math.max(0, egg.hatchAtMs - nowMs);
                        const ready = remMs === 0;
                        const alreadyHatchedToday = todayHatchedDexSet.has(egg.speciesDexId);
                        const ivTotal =
                          egg.ivs.hp + egg.ivs.atk + egg.ivs.def + egg.ivs.spa + egg.ivs.spd + egg.ivs.spe;
                        return (
                          <div
                            key={egg.id}
                            className="border border-base-300 bg-base-100 p-2.5 flex items-center justify-between gap-2 text-[10px]"
                          >
                            <div>
                              <div className="font-semibold">
                                {fmtUi(`🥚 Trứng ${formatPokemonName(egg.speciesName)}`)}
                                {egg.isShiny && (
                                  <span className="ml-1 border border-warning bg-warning/20 px-1 text-[8px] font-bold text-warning">
                                    {fmtUi('★ SHINY')}
                                  </span>
                                )}
                              </div>
                              <div className="text-[9px] text-base-content/65">
                                {formatNatureTag(egg.nature)} | {formatAbilityName(egg.ability)} | IV {ivTotal}/186
                              </div>
                              <div className="text-[9px] text-info/80">
                                Moves: {egg.eggMoves.map((m) => formatPokemonName(m.name)).join(', ')}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {ready ? (
                                <button
                                  type="button"
                                  disabled={
                                    busy ||
                                    trainer.yen < EGG_HATCH_COST_YEN ||
                                    alreadyHatchedToday ||
                                    dailyLimitReached
                                  }
                                  title={
                                    dailyLimitReached
                                      ? `Hôm nay đã nở đủ ${MAX_DAILY_EGG_HATCHES}/${MAX_DAILY_EGG_HATCHES} Pokémon (reset 00:00 UTC+7)`
                                      : alreadyHatchedToday
                                        ? 'Đã ấp nở loài này hôm nay (tối đa 1 lần/loài/ngày)'
                                        : trainer.yen < EGG_HATCH_COST_YEN
                                          ? `Cần ¥${EGG_HATCH_COST_YEN.toLocaleString('en-US')} để ấp nở`
                                          : undefined
                                  }
                                  onClick={() => void runAction({ type: 'hatch_egg', eggId: egg.id })}
                                  className="border border-success bg-success/15 px-2.5 py-1 font-semibold text-success hover:bg-success/25 disabled:opacity-35"
                                >
                                  {fmtUi(
                                    dailyLimitReached
                                      ? `Đủ ${MAX_DAILY_EGG_HATCHES}/${MAX_DAILY_EGG_HATCHES} hôm nay`
                                      : alreadyHatchedToday
                                        ? 'Đã nở (1/loài/ngày)'
                                        : `🐣 Ấp nở! (¥${EGG_HATCH_COST_YEN.toLocaleString('en-US')})`,
                                  )}
                                </button>
                              ) : (
                                <span className="text-warning font-semibold">{fmtUi(`⏱ ${Math.ceil(remMs / 1000)}s`)}</span>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                title="Bỏ trứng này"
                                onClick={() => void runAction({ type: 'discard_egg', eggId: egg.id })}
                                className="border border-error/50 bg-error/10 px-2 py-1 text-error hover:bg-error/20 disabled:opacity-35"
                              >
                                {fmtUi('🗑️ Bỏ')}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
              );
            })()
          ) : tab === 'bag' ? (
            /* Inventory Bag (PokéBalls, Medicine, Berries, Loot) */
            <div className="space-y-3 max-w-4xl">
              <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
                  <span className="font-semibold">// Trainer Bag Inventory</span>
                  <div className="flex flex-wrap items-center gap-2 text-[10px]">
                    <label className="flex items-center gap-1.5">
                      <span className="text-base-content/60">Target Pokémon:</span>
                      <select
                        aria-label="Select target Pokemon for bag item"
                        value={bagTargetIdx}
                        onChange={(e) => setBagTargetIdx(Number(e.target.value))}
                        className="border border-base-300 bg-base-100 px-1.5 py-0.5 outline-none"
                      >
                        {trainer.party.map((mon, idx) => (
                          <option key={mon.uid} value={idx}>
                            {formatPokemonName(mon.name)} Lv.{mon.level} ({mon.hp}/{mon.maxHp} HP)
                          </option>
                        ))}
                      </select>
                    </label>
                    {trainer.party[bagTargetIdx] && (
                      <label className="flex items-center gap-1.5">
                        <span className="text-base-content/60">TM/HM Replace Slot:</span>
                        <select
                          aria-label="Select move slot to replace"
                          value={tmSlotIdx}
                          onChange={(e) => setTmSlotIdx(Number(e.target.value))}
                          className="border border-base-300 bg-base-100 px-1.5 py-0.5 outline-none"
                        >
                          {trainer.party[bagTargetIdx]!.moves.map((mv, sIdx) => (
                            <option key={`${mv.name}-${sIdx}`} value={sIdx}>
                              #{sIdx + 1}: {formatPokemonName(mv.name)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                </div>

                {/* PokéBalls */}
                <div className="grid grid-cols-3 gap-2 text-[10px]">
                  <div className="border border-base-300 bg-base-100 p-2">
                    <div className="text-base-content/60">Red Ball</div>
                    <div className="font-semibold text-sm">{trainer.bag.redBall}</div>
                  </div>
                  <div className="border border-base-300 bg-base-100 p-2">
                    <div className="text-base-content/60">Great Ball</div>
                    <div className="font-semibold text-sm">{trainer.bag.greatBall}</div>
                  </div>
                  <div className="border border-warning/40 bg-warning/5 p-2">
                    <div className="text-warning">Master Ball (100%)</div>
                    <div className="font-semibold text-sm">{trainer.bag.masterBall}</div>
                  </div>
                </div>

                {/* Usable Medicine, Berries & Loot */}
                {(() => {
                  const entries: Array<{ key: string; qty: number }> = [
                    { key: 'potion', qty: trainer.bag.potion },
                    { key: 'superPotion', qty: trainer.bag.superPotion ?? 0 },
                    { key: 'revive', qty: trainer.bag.revive ?? 0 },
                    ...Object.entries(trainer.bag.berries ?? {}).map(([key, qty]) => ({ key, qty })),
                    ...Object.entries(trainer.bag.items ?? {}).map(([key, qty]) => ({ key, qty })),
                  ].filter((e) => e.qty > 0 && BAG_ITEM_CATALOG[e.key]);

                  if (entries.length === 0) {
                    return (
                      <div className="border border-base-300 bg-base-100 p-3 text-[10px] text-base-content/55">
                        // Túi Berry & Loot đang trống — hãy đi World Explorer để nhặt thêm!
                      </div>
                    );
                  }

                  return (
                    <div className="divide-y divide-base-300/50 border border-base-300 bg-base-100">
                      {entries.map(({ key, qty }) => {
                        const spec = BAG_ITEM_CATALOG[key]!;
                        const tmSpec = TM_HM_CATALOG[key];
                        const targetMon = trainer.party[bagTargetIdx] ?? trainer.party[0];
                        const isTmCompatible =
                          tmSpec && targetMon
                            ? bagTargetMoves
                              ? bagTargetMoves.has(tmSpec.move.name)
                              : true
                            : false;
                        const alreadyKnowsTm =
                          tmSpec && targetMon ? targetMon.moves.some((m) => m.name === tmSpec.move.name) : false;
                        const canUse = Boolean(
                          spec.evReduceStat ||
                            spec.resetAllEvs ||
                            spec.healHp ||
                            spec.restorePp ||
                            spec.cureStatus ||
                            spec.reviveHalf ||
                            spec.reviveFull ||
                            spec.levelUp ||
                            spec.expGrant ||
                            spec.vitaminStat ||
                            spec.mintNature ||
                            spec.abilitySwitch ||
                            spec.kind === 'stone' ||
                            spec.kind === 'held',
                        );
                        return (
                          <div key={key} className="px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-semibold">{spec.name}</span>{' '}
                              <span className="text-info">x{qty}</span>{' '}
                              <span className="text-[9px] uppercase text-base-content/50">[{spec.kind}]</span>
                              {tmSpec && targetMon && (
                                <span
                                  className={`ml-1.5 text-[9px] font-semibold ${
                                    alreadyKnowsTm
                                      ? 'text-base-content/50'
                                      : isTmCompatible
                                        ? 'text-success'
                                        : 'text-error'
                                  }`}
                                >
                                  {fmtUi(
                                    alreadyKnowsTm
                                      ? '[Đã học]'
                                      : isTmCompatible
                                        ? '[Học được ✓]'
                                        : '[Không tương thích]',
                                  )}
                                </span>
                              )}
                              <div className="text-[10px] text-base-content/65">{spec.description}</div>
                            </div>
                            <div className="flex items-center gap-1">
                              {tmSpec && (() => {
                                const tmDisabled = busy || !targetMon || !isTmCompatible || alreadyKnowsTm;
                                const bagFit =
                                  !tmDisabled && targetMon
                                    ? evaluateMoveAgainstBuild(tmSpec.move, bagTargetBuildGuide, targetMon.types)
                                    : { tier: 'none' as const, reason: '' };
                                const bagFitClass =
                                  bagFit.tier === 'core'
                                    ? 'vs-skill-build-core text-white'
                                    : bagFit.tier === 'role'
                                      ? 'vs-skill-build-role'
                                      : '';
                                return (
                                  <button
                                    type="button"
                                    disabled={tmDisabled}
                                    title={bagFit.reason || undefined}
                                    onClick={() =>
                                      void runAction({
                                        type: 'teach_tm_hm',
                                        tmKey: key,
                                        partyIndex: bagTargetIdx,
                                        moveSlot: tmSlotIdx,
                                        compatible: isTmCompatible,
                                      })
                                    }
                                    className={`border border-info/60 bg-info/15 px-2 py-0.5 text-[10px] text-info font-semibold disabled:opacity-35 ${bagFitClass}`}
                                  >
                                    {bagFit.tier === 'core' ? '★ ' : bagFit.tier === 'role' ? '☆ ' : ''}
                                    [Dạy {tmSpec.move.name}]
                                    {bagFit.roleTag ? ` (${bagFit.roleTag})` : ''}
                                  </button>
                                );
                              })()}
                              {canUse && (
                                <button
                                  type="button"
                                  disabled={busy || trainer.party.length === 0}
                                  onClick={() =>
                                    void runAction({
                                      type: 'use_bag_item',
                                      itemKey: key,
                                      partyIndex: bagTargetIdx,
                                    })
                                  }
                                  className="border border-success/50 bg-success/10 px-2 py-0.5 text-[10px] text-success disabled:opacity-35"
                                >
                                  {spec.kind === 'stone' ? '[Đột biến]' : spec.kind === 'held' ? '[Trang bị]' : '[Use]'}
                                </button>
                              )}
                              {spec.sellYen > 0 && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void runAction({ type: 'sell_bag_item', itemKey: key, qty: 1 })
                                  }
                                  className="border border-base-300 px-2 py-0.5 text-[10px] text-base-content/75 disabled:opacity-35"
                                >
                                  Sell (+{spec.sellYen} ¥)
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            </div>
          ) : (
            /* PokéMart & PokéCenter */
            <div className="space-y-3 max-w-3xl">
              <div className="border border-base-300 bg-base-200/30 p-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold">// PokéCenter Nursing Station</div>
                  <div className="text-[10px] text-base-content/60">Hồi phục miễn phí 100% HP & PP cho toàn bộ đội hình.</div>
                </div>
                <button
                  type="button"
                  disabled={busy || Boolean(trainer.activeEncounter)}
                  onClick={() => void runAction({ type: 'heal_center' })}
                  title={trainer.activeEncounter ? 'Không thể hồi máu ở PokéCenter khi đang trong trận đấu' : 'Hồi phục miễn phí 100% HP & PP'}
                  className="border border-success/60 bg-success/15 px-3 py-1 text-success font-semibold disabled:opacity-40"
                >
                  {trainer.activeEncounter ? '[In Battle — Locked]' : '[Heal All Party (0 ¥)]'}
                </button>
              </div>

              <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
                <div className="border-b border-base-300 pb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    // PokéMart Supply (Balance: {trainer.yen.toLocaleString('en-US')} ¥) — {ALL_SHOP_ITEM_KEYS.length} Items &{' '}
                    {TM_HM_KEYS.length} TM/HM
                  </span>
                  <input
                    type="text"
                    value={martSearch}
                    onChange={(e) => setMartSearch(e.target.value)}
                    placeholder="tìm ball, thuốc, vitamin, held, berry, TM/HM..."
                    className="w-56 border border-base-300 bg-base-100 px-2 py-0.5 text-[10px] outline-none"
                  />
                </div>
                <div className="flex flex-wrap gap-1 text-[10px]">
                  {(
                    [
                      ['all', 'All'],
                      ['ball', 'Balls'],
                      ['medicine', 'Medicine'],
                      ['vitamin', 'Vitamins/Candy'],
                      ['stone', 'Stones'],
                      ['held', 'Held Items'],
                      ['berry', 'Berries'],
                      ['loot', 'Radar / Tera'],
                      ['tm', 'TM/HM'],
                    ] as const
                  ).map(([cat, label]) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setMartCategory(cat)}
                      className={`border px-2 py-0.5 ${
                        martCategory === cat
                          ? 'border-info bg-info/15 text-info font-semibold'
                          : 'border-base-300 text-base-content/70'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="divide-y divide-base-300/50 border border-base-300 bg-base-100 max-h-96 overflow-y-auto">
                  {[
                    { id: 'redBall', cat: 'ball', label: 'Red Ball (Standard 1.0x)', owned: trainer.bag.redBall },
                    { id: 'greatBall', cat: 'ball', label: 'Great Ball (1.5x Catch Rate)', owned: trainer.bag.greatBall },
                    { id: 'potion', cat: 'medicine', label: 'Potion (+25 HP)', owned: trainer.bag.potion },
                    { id: 'superPotion', cat: 'medicine', label: 'Super Potion (+60 HP)', owned: trainer.bag.superPotion ?? 0 },
                    { id: 'revive', cat: 'medicine', label: 'Revive (Revive 50% HP)', owned: trainer.bag.revive ?? 0 },
                    ...ALL_SHOP_ITEM_KEYS.filter((k) => !TM_HM_CATALOG[k]).map((k) => {
                      const sp = BAG_ITEM_CATALOG[k]!;
                      return {
                        id: k,
                        cat: sp.kind,
                        label: `${sp.name} — ${sp.description}`,
                        owned:
                          sp.kind === 'berry'
                            ? (trainer.bag.berries?.[k] ?? 0)
                            : (trainer.bag.items?.[k] ?? 0),
                      };
                    }),
                    ...TM_HM_KEYS.map((tk) => ({
                      id: tk,
                      cat: 'tm',
                      label: `${TM_HM_CATALOG[tk]!.name} [${TM_HM_CATALOG[tk]!.move.type.toUpperCase()} PWR:${TM_HM_CATALOG[tk]!.move.power ?? 0}] (${TM_HM_CATALOG[tk]!.isHm ? 'HM Vĩnh viễn' : 'TM 1 lần'})`,
                      owned: trainer.bag.items?.[tk] ?? 0,
                    })),
                  ]
                    .filter((item) => martCategory === 'all' || item.cat === martCategory)
                    .filter((item) => {
                      const q = martSearch.trim().toLowerCase();
                      if (!q) return true;
                      return item.id.toLowerCase().includes(q) || item.label.toLowerCase().includes(q);
                    })
                    .slice(0, martSearch.trim() || martCategory !== 'all' ? 500 : 50)
                    .map((item) => {
                      const price = POKEMON_SHOP_PRICES[item.id];
                      if (!price) return null;
                      return (
                        <div key={item.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold">{item.label}</div>
                            <div className="text-[10px] text-base-content/60">
                              Giá: {price.toLocaleString('en-US')} ¥ | Đang có: {item.owned}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busy || trainer.yen < price}
                              onClick={() => void runAction({ type: 'buy_item', itemId: item.id, qty: 1 })}
                              className="border border-base-300 px-2 py-0.5 text-[10px] disabled:opacity-35"
                            >
                              +1
                            </button>
                            <button
                              type="button"
                              disabled={busy || trainer.yen < price * 5}
                              onClick={() => void runAction({ type: 'buy_item', itemId: item.id, qty: 5 })}
                              className="border border-base-300 px-2 py-0.5 text-[10px] disabled:opacity-35"
                            >
                              +5
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              <div className="border border-purple-400/50 bg-base-200/30 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
                  <span className="font-semibold text-purple-300">
                    // Battle Points (BP) Shop — Cày Battle Tower để đổi vật phẩm hiếm
                  </span>
                  <span className="border border-purple-400/60 bg-purple-500/15 px-2 py-0 text-[10px] font-semibold text-purple-300">
                    BP: {trainer.battlePoints ?? 0}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {BP_SHOP_CATALOG.map((bpItem) => {
                    const ownedCount =
                      bpItem.key === 'master-ball'
                        ? trainer.bag.masterBall
                        : (trainer.bag.items?.[bpItem.key] ?? 0);
                    const unlockedCharm = Boolean(
                      bpItem.isKeyUnlock &&
                        ((bpItem.key === 'shiny-charm' && trainer.hasShinyCharm) ||
                          (bpItem.key === 'exp-charm' && trainer.hasExpCharm) ||
                          (bpItem.key === 'amulet-crown' && trainer.hasAmuletCrown)),
                    );
                    return (
                      <div
                        key={bpItem.key}
                        className="border border-base-300 bg-base-100 p-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold">
                            {bpItem.name} — <span className="text-purple-300">{bpItem.bpCost} BP</span>{' '}
                            {unlockedCharm ? (
                              <span className="text-[9px] text-success font-bold">[OWNED]</span>
                            ) : (
                              <span className="text-[9px] text-base-content/50">(Có: {ownedCount})</span>
                            )}
                          </div>
                          <div className="text-[9px] text-base-content/60">{bpItem.description}</div>
                        </div>
                        <button
                          type="button"
                          disabled={busy || (trainer.battlePoints ?? 0) < bpItem.bpCost || unlockedCharm}
                          onClick={() => void runAction({ type: 'buy_bp_item', itemKey: bpItem.key, qty: 1 })}
                          className="shrink-0 border border-purple-400/60 bg-purple-500/15 px-2 py-0.5 text-[10px] text-purple-300 hover:bg-purple-500/25 disabled:opacity-35"
                        >
                          {unlockedCharm ? '[MAX]' : '[Buy]'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* RIGHT 1/3: Collapsible Pokédex Reference */}
      {showPokedex && (() => {
        let liveTarget: PokedexLiveTarget | null = null;
        if (tab === 'pvp' && pvpMatch?.status === 'active') {
          const oppMon = pvpMatch.opponent.party[pvpMatch.opponent.activeIndex];
          if (oppMon) {
            liveTarget = {
              dexId: oppMon.dexId,
              name: oppMon.name,
              types: oppMon.types,
              level: oppMon.level,
              spe: oppMon.spe,
              ability: oppMon.ability,
              mode: 'pvp',
            };
          }
        } else if (tab === 'pve' && trainer.activeEncounter) {
          const enc = trainer.activeEncounter;
          liveTarget = {
            dexId: enc.dexId,
            name: enc.name,
            types: enc.types,
            level: enc.level,
            spe: enc.spe,
            ability: enc.ability,
            mode: 'pve',
          };
        }
        const advisorParty =
          tab === 'pvp' && pvpMatch?.status === 'active' ? pvpMatch.you.party : trainer.party;
        return (
          <aside aria-label="Embedded Pokedex" className="hidden md:block md:w-1/3 min-w-[280px] min-h-0">
            <Pokedex
              compact
              liveTarget={liveTarget}
              party={advisorParty}
              inspectDexId={inspectedDex?.dexId ?? null}
              inspectNonce={inspectedDex?.nonce ?? 0}
              caughtDexIds={trainer.caughtDexIds}
              claimedDexMilestones={trainer.claimedDexMilestones}
              busy={busy}
              onClaimDexMilestone={(threshold) =>
                void runAction({ type: 'claim_dex_milestone', threshold })
              }
            />
          </aside>
        );
      })()}
      <PokemonPublicProfileModal
        profile={inspectedProfile}
        loading={profileLoading}
        error={profileError}
        onClose={() => {
          setInspectedProfile(null);
          setProfileError(null);
          setProfileLoading(false);
        }}
      />
    </div>
  );
}
