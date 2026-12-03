/**
 * @file src/pokemon/PokemonEffectBadges.tsx
 * @brief Visual badge builders and components displaying active Pokémon and team-wide effects.
 * @details Summarizes Mega Evolution, status conditions, stat stages, Protect, weather/terrain
 *          ability synergies, traits, held items, dispatch locks, and level-cap warnings.
 */

import type {
  PokemonOwnedInstance,
  PokemonSideEffects,
  PokemonStatStages,
  PokemonStatusCondition,
  PokemonTerrain,
  PokemonVolatileState,
  PokemonWeather,
} from '../../shared/types';
import { formatPokemonName } from './pokedexData';
import {
  ABILITY_CATALOG,
  BAG_ITEM_CATALOG,
  formatAbilityName,
  getMatchingMegaStone,
  getStageMultiplier,
  MEGA_STONE_CATALOG,
} from './pokemonEngine';
import { useStealthFormatter } from '../utils/stealthText';

/**
 * @brief Supported semantic color tones for effect badges.
 */
export type EffectBadgeTone =
  | 'danger'
  | 'warning'
  | 'success'
  | 'info'
  | 'purple'
  | 'cyan'
  | 'neutral';

/**
 * @brief Single rendered effect pill with accessible tooltip metadata.
 */
export interface PokemonEffectBadge {
  id: string;
  label: string;
  title: string;
  tone: EffectBadgeTone;
}

/**
 * @brief Input fields describing an individual Pokémon's active combat or roster effects.
 */
export interface PokemonEffectBadgeInput {
  dexId?: number;
  name?: string;
  status?: PokemonStatusCondition | null;
  statusTurns?: number;
  stages?: PokemonStatStages | null;
  volatile?: PokemonVolatileState | null;
  isProtected?: boolean;
  isMega?: boolean;
  ability?: string;
  heldItem?: string | null;
  weather?: PokemonWeather;
  terrain?: PokemonTerrain;
  isDispatched?: boolean;
  isOverCap?: boolean;
  isFainted?: boolean;
}

/**
 * @brief Input fields describing team-wide and battlefield-wide active effects.
 */
export interface TeamEffectBadgeInput {
  party: PokemonOwnedInstance[];
  weather?: PokemonWeather;
  weatherTurns?: number;
  terrain?: PokemonTerrain;
  terrainTurns?: number;
  side?: PokemonSideEffects | null;
  hasShinyCharm?: boolean;
  hasExpCharm?: boolean;
  hasAmuletCrown?: boolean;
  dispatchedUids?: ReadonlySet<string>;
  levelCap?: number;
}

const TONE_CLASSES: Record<EffectBadgeTone, string> = {
  danger: 'border-error/60 bg-error/15 text-error',
  warning: 'border-warning/60 bg-warning/15 text-warning',
  success: 'border-success/60 bg-success/15 text-success',
  info: 'border-info/60 bg-info/15 text-info',
  purple: 'border-purple-400/70 bg-purple-500/15 text-purple-300',
  cyan: 'border-cyan-400/70 bg-cyan-500/15 text-cyan-300',
  neutral: 'border-base-300 bg-base-100 text-base-content/75',
};

const COMPACT_STATUS_ICONS: Record<PokemonStatusCondition, string> = {
  burn: '🔥BRN',
  paralysis: '⚡PAR',
  poison: '☠PSN',
  toxic: '☣TOX',
  sleep: '💤SLP',
  freeze: '❄FRZ',
};

const SPEED_SYNERGY_MAP: ReadonlyArray<{
  ability: string;
  weather?: PokemonWeather;
  terrain?: PokemonTerrain;
  fieldLabel: string;
}> = [
  { ability: 'swift-swim', weather: 'rain', fieldLabel: 'Rain' },
  { ability: 'chlorophyll', weather: 'sun', fieldLabel: 'Sun' },
  { ability: 'sand-rush', weather: 'sandstorm', fieldLabel: 'Sandstorm' },
  { ability: 'slush-rush', weather: 'snow', fieldLabel: 'Snow' },
  { ability: 'surge-surfer', terrain: 'electric', fieldLabel: 'Electric Terrain' },
];

/**
 * @brief Formats a major status condition into an ultra-compact icon+code label for tight buttons.
 * @param status Major status condition (`burn`, `paralysis`, `poison`, `toxic`, `sleep`, `freeze`).
 * @return Compact icon string (e.g. `'🔥BRN'`) or null when healthy.
 */
export function formatCompactStatusIcon(status?: PokemonStatusCondition | null): string | null {
  if (!status) return null;
  return COMPACT_STATUS_ICONS[status] ?? status.toUpperCase();
}

/**
 * @brief Builds a single primary status badge with turn counters and explanatory tooltip.
 * @param status Major status condition.
 * @param statusTurns Remaining/active status counter (shown for Sleep turns).
 * @return Constructed PokemonEffectBadge or null when unaffected.
 */
function buildStatusBadge(
  status?: PokemonStatusCondition | null,
  statusTurns?: number,
): PokemonEffectBadge | null {
  if (!status) return null;
  switch (status) {
    case 'burn':
      return {
        id: 'status-burn',
        label: '🔥 BRN',
        title: 'Burn: -50% physical damage and loses 1/16 HP per turn',
        tone: 'danger',
      };
    case 'paralysis':
      return {
        id: 'status-par',
        label: '⚡ PAR',
        title: 'Paralysis: -50% Speed and 25% chance to be immobilized',
        tone: 'warning',
      };
    case 'poison':
      return {
        id: 'status-psn',
        label: '☠ PSN',
        title: 'Poison: loses 1/8 HP per turn',
        tone: 'purple',
      };
    case 'toxic':
      return {
        id: 'status-tox',
        label: '☣ TOX',
        title: 'Badly Poisoned: escalating toxic damage every turn',
        tone: 'purple',
      };
    case 'sleep':
      return {
        id: 'status-slp',
        label: (statusTurns ?? 0) > 0 ? `💤 SLP (${statusTurns}t)` : '💤 SLP',
        title: 'Sleep: unable to attack until waking up',
        tone: 'info',
      };
    case 'freeze':
      return {
        id: 'status-frz',
        label: '❄ FRZ',
        title: 'Freeze: unable to attack until thawed (20% chance per turn)',
        tone: 'cyan',
      };
    default:
      return null;
  }
}

/**
 * @brief Builds an ordered list of visual effect badges describing a single Pokémon's active modifiers.
 * @param input Individual Pokémon battle/roster flags, stages, trait, held item, and field context.
 * @return Array of PokemonEffectBadge objects ready for rendering above a Pokémon card.
 */
export function buildPokemonEffectBadges(input: PokemonEffectBadgeInput): PokemonEffectBadge[] {
  const badges: PokemonEffectBadge[] = [];

  if (input.isFainted) {
    badges.push({
      id: 'ko',
      label: '💀 KO',
      title: 'Pokémon fainted (0 HP)',
      tone: 'danger',
    });
  }

  if (input.isMega) {
    badges.push({
      id: 'mega',
      label: '⚡ MEGA',
      title: 'Mega Evolution active (+100 BST)',
      tone: 'purple',
    });
  }

  const statusBadge = buildStatusBadge(input.status, input.statusTurns);
  if (statusBadge) badges.push(statusBadge);

  if (input.isProtected) {
    badges.push({
      id: 'protect',
      label: '🛡 PROTECT',
      title: 'Protected against incoming attacks this turn',
      tone: 'info',
    });
  }

  if (input.volatile) {
    const vol = input.volatile;
    if ((vol.confusedTurns ?? 0) > 0) {
      badges.push({
        id: 'vol-confused',
        label: `🌀 CONFUSED (${vol.confusedTurns}t)`,
        title: `Confused for ${vol.confusedTurns} more turn(s): 33% chance to hit itself`,
        tone: 'warning',
      });
    }
    if (vol.leechSeeded) {
      badges.push({
        id: 'vol-leech-seed',
        label: '🌱 SEEDED',
        title: 'Leech Seed active: loses 1/8 max HP per turn to opponent',
        tone: 'success',
      });
    }
    if ((vol.substituteHp ?? 0) > 0) {
      badges.push({
        id: 'vol-substitute',
        label: `🎎 SUB (${vol.substituteHp})`,
        title: `Substitute decoy active with ${vol.substituteHp} HP remaining`,
        tone: 'info',
      });
    }
    if ((vol.tauntTurns ?? 0) > 0) {
      badges.push({
        id: 'vol-taunt',
        label: `🤬 TAUNT (${vol.tauntTurns}t)`,
        title: `Taunted for ${vol.tauntTurns} more turn(s): cannot use status moves`,
        tone: 'danger',
      });
    }
    if (vol.choiceLockedMove) {
      const lockedLabel = formatPokemonName(vol.choiceLockedMove);
      badges.push({
        id: 'vol-choice-lock',
        label: `🔒 ${lockedLabel}`,
        title: `Choice-locked into ${lockedLabel} until switching out`,
        tone: 'purple',
      });
    }
  }

  if (input.stages) {
    for (const stat of ['atk', 'def', 'spa', 'spd', 'spe'] as const) {
      const val = input.stages[stat];
      if (!val) continue;
      const mult = getStageMultiplier(val).toFixed(2);
      const statLabel = stat.toUpperCase();
      badges.push({
        id: `stage-${stat}`,
        label: val > 0 ? `▲ ${statLabel}+${val}` : `▼ ${statLabel}${val}`,
        title: `${statLabel} stage ${val > 0 ? `+${val}` : val} (${mult}x)`,
        tone: val > 0 ? 'success' : 'danger',
      });
    }
  }

  if (input.ability) {
    const synergy = SPEED_SYNERGY_MAP.find(
      (s) =>
        s.ability === input.ability &&
        ((s.weather && s.weather === input.weather) || (s.terrain && s.terrain === input.terrain)),
    );
    if (synergy) {
      badges.push({
        id: 'speed-synergy',
        label: '💨 x2 SPE',
        title: `${formatAbilityName(input.ability)} doubles Speed in ${synergy.fieldLabel}`,
        tone: 'cyan',
      });
    }

    const abName = formatAbilityName(input.ability);
    const abDesc = ABILITY_CATALOG[input.ability]?.description ?? abName;
    badges.push({
      id: `ability-${input.ability}`,
      label: `✦ ${abName}`,
      title: `Trait ${abName}: ${abDesc}`,
      tone: 'success',
    });
  }

  if (input.heldItem) {
    const itemName = BAG_ITEM_CATALOG[input.heldItem]?.name ?? formatPokemonName(input.heldItem);
    const itemDesc = BAG_ITEM_CATALOG[input.heldItem]?.description ?? itemName;
    const stoneSpec = MEGA_STONE_CATALOG[input.heldItem];
    const baseName = input.name?.toLowerCase() ?? '';
    const isMatchingMega = Boolean(
      stoneSpec &&
        baseName &&
        (stoneSpec.speciesName === baseName || baseName.startsWith(`${stoneSpec.speciesName}-`)),
    );
    badges.push({
      id: `held-${input.heldItem}`,
      label: isMatchingMega ? `💎 ${itemName}` : `🎒 ${itemName}`,
      title: isMatchingMega ? `Matching Mega Stone: ${itemDesc}` : itemDesc,
      tone: isMatchingMega ? 'purple' : 'neutral',
    });
  }

  if (input.isDispatched) {
    badges.push({
      id: 'dispatched',
      label: '🚀 DISPATCH',
      title: 'Currently deployed on a Dispatch mission',
      tone: 'info',
    });
  }

  if (input.isOverCap) {
    badges.push({
      id: 'overcap',
      label: '⚠ OVER CAP',
      title: 'Exceeds trainer badge Level Cap',
      tone: 'danger',
    });
  }

  return badges;
}

/**
 * @brief Builds an ordered list of team-wide and battlefield-wide effect badges.
 * @param input Party roster, active battlefield Weather/Terrain, dispatched UIDs, and Level Cap.
 * @return Array of PokemonEffectBadge objects summarizing active buffs/conditions for the team.
 */
export function buildTeamEffectBadges(input: TeamEffectBadgeInput): PokemonEffectBadge[] {
  const badges: PokemonEffectBadge[] = [];

  if (input.weather && input.weather !== 'none') {
    const t = input.weatherTurns ?? 0;
    const weatherMeta: Record<
      Exclude<PokemonWeather, 'none'>,
      { label: string; title: string; tone: EffectBadgeTone }
    > = {
      sun: {
        label: `☀ SUN (${t}t)`,
        title: 'Harsh Sunlight: +50% Fire damage, -50% Water damage',
        tone: 'warning',
      },
      rain: {
        label: `🌧 RAIN (${t}t)`,
        title: 'Heavy Rain: +50% Water damage, -50% Fire damage',
        tone: 'info',
      },
      sandstorm: {
        label: `🏜 SAND (${t}t)`,
        title: 'Sandstorm: +50% Rock Sp.Def, chip damage to non-Rock/Ground/Steel',
        tone: 'warning',
      },
      snow: {
        label: `❄ SNOW (${t}t)`,
        title: 'Snowstorm: +50% Ice Defense & enables Slush Rush',
        tone: 'cyan',
      },
    };
    const meta = weatherMeta[input.weather];
    badges.push({ id: `weather-${input.weather}`, ...meta });
  }

  if (input.terrain && input.terrain !== 'none') {
    const t = input.terrainTurns ?? 0;
    const terrainMeta: Record<
      Exclude<PokemonTerrain, 'none'>,
      { label: string; title: string; tone: EffectBadgeTone }
    > = {
      electric: {
        label: `⚡ E-TERRAIN (${t}t)`,
        title: 'Electric Terrain: +30% Electric damage & blocks Sleep',
        tone: 'warning',
      },
      grassy: {
        label: `🌿 G-TERRAIN (${t}t)`,
        title: 'Grassy Terrain: +30% Grass damage & heals 1/16 HP/turn',
        tone: 'success',
      },
      psychic: {
        label: `🔮 P-TERRAIN (${t}t)`,
        title: 'Psychic Terrain: +30% Psychic damage & blocks priority',
        tone: 'purple',
      },
      misty: {
        label: `🌫 M-TERRAIN (${t}t)`,
        title: 'Misty Terrain: -50% Dragon damage & blocks major statuses',
        tone: 'cyan',
      },
    };
    const meta = terrainMeta[input.terrain];
    badges.push({ id: `terrain-${input.terrain}`, ...meta });
  }

  if (input.side) {
    const s = input.side;
    if (s.stealthRock) {
      badges.push({
        id: 'side-stealth-rock',
        label: '🪨 Stealth Rock',
        title: 'Stealth Rock on your side: Rock-type damage on switch-in',
        tone: 'danger',
      });
    }
    if ((s.spikesLayers ?? 0) > 0) {
      badges.push({
        id: 'side-spikes',
        label: `📌 Spikes x${s.spikesLayers}`,
        title: `Spikes (${s.spikesLayers}/3 layers): grounded switch-ins take entry damage`,
        tone: 'danger',
      });
    }
    if ((s.toxicSpikesLayers ?? 0) > 0) {
      badges.push({
        id: 'side-toxic-spikes',
        label: `☠ T-Spikes x${s.toxicSpikesLayers}`,
        title: `Toxic Spikes (${s.toxicSpikesLayers}/2 layers): poisons grounded switch-ins`,
        tone: 'purple',
      });
    }
    if (s.stickyWeb) {
      badges.push({
        id: 'side-sticky-web',
        label: '🕸 Sticky Web',
        title: 'Sticky Web on your side: -1 Speed stage to grounded switch-ins',
        tone: 'warning',
      });
    }
    if ((s.reflectTurns ?? 0) > 0) {
      badges.push({
        id: 'side-reflect',
        label: `🛡 Reflect (${s.reflectTurns}t)`,
        title: `Reflect active for ${s.reflectTurns} more turn(s): halves physical damage`,
        tone: 'info',
      });
    }
    if ((s.lightScreenTurns ?? 0) > 0) {
      badges.push({
        id: 'side-light-screen',
        label: `✨ L-Screen (${s.lightScreenTurns}t)`,
        title: `Light Screen active for ${s.lightScreenTurns} more turn(s): halves special damage`,
        tone: 'cyan',
      });
    }
    if ((s.auroraVeilTurns ?? 0) > 0) {
      badges.push({
        id: 'side-aurora-veil',
        label: `❄ Veil (${s.auroraVeilTurns}t)`,
        title: `Aurora Veil active for ${s.auroraVeilTurns} more turn(s): halves physical & special damage`,
        tone: 'cyan',
      });
    }
  }

  if (input.hasShinyCharm) {
    badges.push({
      id: 'team-shiny-charm',
      label: '🔮 Shiny Charm',
      title: 'Shiny Charm active: 3x Shiny encounter & hatch multiplier',
      tone: 'purple',
    });
  }
  if (input.hasExpCharm) {
    badges.push({
      id: 'team-exp-charm',
      label: '✨ Exp. Charm (+50% EXP)',
      title: 'Exp. Charm active: +50% EXP earned from PvE and Battle Tower wins',
      tone: 'info',
    });
  }
  if (input.hasAmuletCrown) {
    badges.push({
      id: 'team-amulet-crown',
      label: '👑 Amulet Crown (+35% ¥)',
      title: 'Amulet Crown active: +35% PokéYen earned from PvE and Battle Tower wins',
      tone: 'warning',
    });
  }

  const hasEggBoost = input.party.some(
    (m) => m.ability === 'flame-body' || m.ability === 'magma-armor',
  );
  if (hasEggBoost) {
    badges.push({
      id: 'team-flame-body',
      label: '🔥 Flame Body (-50% ấp trứng)',
      title: 'Flame Body / Magma Armor in party halves Daycare egg hatch duration',
      tone: 'warning',
    });
  }

  const activeMegaCount = input.party.filter((m) => Boolean(m.isMega)).length;
  if (activeMegaCount > 0) {
    badges.push({
      id: 'team-mega-active',
      label: `⚡ Mega Active x${activeMegaCount}`,
      title: `${activeMegaCount} party Pokémon currently Mega Evolved`,
      tone: 'purple',
    });
  }

  const megaReadyCount = input.party.filter(
    (m) => !m.isMega && Boolean(getMatchingMegaStone(m)),
  ).length;
  if (megaReadyCount > 0) {
    badges.push({
      id: 'team-mega-ready',
      label: `💎 Mega Ready x${megaReadyCount}`,
      title: `${megaReadyCount} party Pokémon holding a matching Mega Stone`,
      tone: 'purple',
    });
  }

  const statusCount = input.party.filter((m) => Boolean(m.status)).length;
  if (statusCount > 0) {
    badges.push({
      id: 'team-status',
      label: `⚠ ${statusCount} Status`,
      title: `${statusCount} party Pokémon affected by status conditions`,
      tone: 'danger',
    });
  }

  const faintedCount = input.party.filter((m) => m.hp <= 0).length;
  if (faintedCount > 0) {
    badges.push({
      id: 'team-ko',
      label: `💀 ${faintedCount} KO`,
      title: `${faintedCount} fainted Pokémon in party`,
      tone: 'danger',
    });
  }

  const heldCount = input.party.filter((m) => Boolean(m.heldItem)).length;
  if (heldCount > 0) {
    badges.push({
      id: 'team-held',
      label: `🎒 ${heldCount} Held`,
      title: `${heldCount} party Pokémon equipped with held items`,
      tone: 'neutral',
    });
  }

  if (input.dispatchedUids) {
    const dispatchedCount = input.party.filter((m) => input.dispatchedUids!.has(m.uid)).length;
    if (dispatchedCount > 0) {
      badges.push({
        id: 'team-dispatch',
        label: `🚀 ${dispatchedCount} Dispatch`,
        title: `${dispatchedCount} party Pokémon busy on Dispatch missions`,
        tone: 'info',
      });
    }
  }

  if (input.levelCap !== undefined) {
    const overCapCount = input.party.filter((m) => m.level > input.levelCap!).length;
    if (overCapCount > 0) {
      badges.push({
        id: 'team-overcap',
        label: `⚠ ${overCapCount} Over Cap`,
        title: `${overCapCount} party Pokémon exceed Lv.${input.levelCap} Cap`,
        tone: 'danger',
      });
    }
  }

  return badges;
}

/**
 * @brief Renders a compact wrapping strip of effect badges above an individual Pokémon.
 * @param props Badges array and optional container CSS classes.
 * @return Flex-wrapped badge container or null when empty.
 */
export function PokemonEffectBadgeBar({
  badges,
  className,
}: {
  badges: PokemonEffectBadge[];
  className?: string;
}) {
  const fmtUi = useStealthFormatter();
  if (badges.length === 0) return null;
  return (
    <div className={`flex flex-wrap items-center gap-1 ${className ?? ''}`.trim()}>
      {badges.map((b) => (
        <span
          key={b.id}
          title={fmtUi(b.title)}
          className={`inline-flex items-center rounded-xs border px-1.5 py-0.5 text-[8px] font-semibold leading-none ${TONE_CLASSES[b.tone]}`}
        >
          {fmtUi(b.label)}
        </span>
      ))}
    </div>
  );
}

/**
 * @brief Renders a bordered banner displaying team-wide and battlefield-wide active effects.
 * @param props Strip label prefix, badges array, and optional CSS classes.
 * @return Styled team effect summary bar or null when empty.
 */
export function TeamEffectBadgeBar({
  label,
  badges,
  className,
}: {
  label: string;
  badges: PokemonEffectBadge[];
  className?: string;
}) {
  const fmtUi = useStealthFormatter();
  if (badges.length === 0) return null;
  return (
    <div
      className={`border border-base-300/80 bg-base-200/35 px-2.5 py-1 flex flex-wrap items-center gap-1.5 text-[10px] ${className ?? ''}`.trim()}
    >
      <span className="text-[9px] font-semibold text-base-content/60">{label}:</span>
      {badges.map((b) => (
        <span
          key={b.id}
          title={fmtUi(b.title)}
          className={`inline-flex items-center rounded-xs border px-1.5 py-0.5 text-[8px] font-semibold leading-none ${TONE_CLASSES[b.tone]}`}
        >
          {fmtUi(b.label)}
        </span>
      ))}
    </div>
  );
}
