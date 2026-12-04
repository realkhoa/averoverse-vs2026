/**
 * @file src/pokemon/pokemonCompetitive.ts
 * @brief Competitive battle mechanics, endgame Battle Tower, Hyper Training, Shiny Charm/Chain, Ranked PvP ELO, and Achievements.
 * @details Houses pure, zero-DOM helpers shared across `pokemonEngine.ts`, `PokemonArenaDO`, `worker/pokemon.ts`, and React UI.
 */

import type {
  PokemonBattleMove,
  PokemonRarity,
  PokemonSideEffects,
  PokemonStatSpread,
  PokemonStatStages,
  PokemonStatusCondition,
  PokemonTrainerState,
  PokemonVolatileState,
  PokemonWeather,
  PokemonWildEncounter,
} from '../../shared/types';

/**
 * @brief Competitive move secondary metadata for entry hazards, screens, hazard clearing, and volatile conditions.
 */
export interface CompetitiveMoveEffect {
  setHazard?: 'stealth-rock' | 'spikes' | 'toxic-spikes' | 'sticky-web';
  clearSideHazards?: boolean;
  defogClear?: boolean;
  setScreen?: 'reflect' | 'light-screen' | 'aurora-veil';
  breakScreens?: boolean;
  inflictConfusion?: boolean;
  confuseAtkBoost?: number;
  setLeechSeed?: boolean;
  createSubstitute?: boolean;
  inflictTaunt?: boolean;
}

/**
 * @brief Competitive move table mapping move slugs to hazard, screen, or volatile behavior.
 */
export const COMPETITIVE_MOVE_EFFECTS: Record<string, CompetitiveMoveEffect> = {
  'stealth-rock': { setHazard: 'stealth-rock' },
  spikes: { setHazard: 'spikes' },
  'toxic-spikes': { setHazard: 'toxic-spikes' },
  'sticky-web': { setHazard: 'sticky-web' },
  'rapid-spin': { clearSideHazards: true },
  defog: { defogClear: true },
  reflect: { setScreen: 'reflect' },
  'light-screen': { setScreen: 'light-screen' },
  'aurora-veil': { setScreen: 'aurora-veil' },
  'brick-break': { breakScreens: true },
  'psychic-fangs': { breakScreens: true },
  'raging-bull': { breakScreens: true },
  'confuse-ray': { inflictConfusion: true },
  supersonic: { inflictConfusion: true },
  swagger: { inflictConfusion: true, confuseAtkBoost: 2 },
  'leech-seed': { setLeechSeed: true },
  substitute: { createSubstitute: true },
  taunt: { inflictTaunt: true },
};

/**
 * @brief Competitive held item specification registered into `BAG_ITEM_CATALOG` and Shop/BP rewards.
 */
export interface CompetitiveHeldItemSpec {
  key: string;
  name: string;
  kind: 'held';
  description: string;
  buyYen: number;
  sellYen: number;
  heldCategory?: 'physical' | 'special' | 'all' | 'leftovers';
  heldMult?: number;
}

/**
 * @brief Endgame competitive held items (Focus Sash, Life Orb, Choice items, Assault Vest, Rocky Helmet).
 */
export const COMPETITIVE_HELD_ITEMS: CompetitiveHeldItemSpec[] = [
  {
    key: 'focus-sash',
    name: 'Focus Sash',
    kind: 'held',
    description: 'Giữ lại ít nhất 1 HP nếu bị đòn kết liễu từ mức đầy máu (1 lần/trận).',
    buyYen: 65_000,
    sellYen: 15_000,
  },
  {
    key: 'life-orb',
    name: 'Life Orb',
    kind: 'held',
    description: 'Tăng 1.3x mọi sát thương gây ra, mất 10% Max HP mỗi đòn đánh trúng.',
    buyYen: 85_000,
    sellYen: 20_000,
    heldCategory: 'all',
    heldMult: 1.3,
  },
  {
    key: 'choice-band',
    name: 'Choice Band',
    kind: 'held',
    description: 'Tăng 1.5x sát thương Vật lý nhưng khóa dùng 1 chiêu suốt lượt ở trên sân.',
    buyYen: 90_000,
    sellYen: 22_000,
    heldCategory: 'physical',
    heldMult: 1.5,
  },
  {
    key: 'choice-specs',
    name: 'Choice Specs',
    kind: 'held',
    description: 'Tăng 1.5x sát thương Đặc biệt nhưng khóa dùng 1 chiêu suốt lượt ở trên sân.',
    buyYen: 90_000,
    sellYen: 22_000,
    heldCategory: 'special',
    heldMult: 1.5,
  },
  {
    key: 'choice-scarf',
    name: 'Choice Scarf',
    kind: 'held',
    description: 'Tăng 1.5x Tốc độ (SPE) nhưng khóa dùng 1 chiêu suốt lượt ở trên sân.',
    buyYen: 90_000,
    sellYen: 22_000,
  },
  {
    key: 'assault-vest',
    name: 'Assault Vest',
    kind: 'held',
    description: 'Tăng 1.5x Sp.Def (SPD) trong trận, không thể dùng chiêu Status.',
    buyYen: 80_000,
    sellYen: 20_000,
  },
  {
    key: 'rocky-helmet',
    name: 'Rocky Helmet',
    kind: 'held',
    description: 'Phản lại 1/6 Max HP sát thương lên kẻ tấn công bằng đòn Vật lý.',
    buyYen: 70_000,
    sellYen: 18_000,
  },
];

/**
 * @brief Complete Pokédex held items (`bad-held-items`, `effort-training`, `training`, `leek`, and Gen 7 Z-Crystals)
 *        omitted from `itemsCatalogStatic.json` so Mart, Bag, and Party match the Pokédex items registry.
 */
export const POKEDEX_EXTRA_HELD_ITEMS: CompetitiveHeldItemSpec[] = [
  {
    key: 'flame-orb',
    name: 'Flame Orb',
    kind: 'held',
    description: 'Tự gây trạng thái Burn vào cuối lượt (kích hoạt Guts / Facade / Flare Boost).',
    buyYen: 45_000,
    sellYen: 12_000,
  },
  {
    key: 'toxic-orb',
    name: 'Toxic Orb',
    kind: 'held',
    description: 'Tự gây trạng thái Kịch Độc vào cuối lượt (kích hoạt Poison Heal / Toxic Boost / Facade).',
    buyYen: 45_000,
    sellYen: 12_000,
  },
  {
    key: 'iron-ball',
    name: 'Iron Ball',
    kind: 'held',
    description: 'Giảm 50% Tốc độ (SPE) và kéo Pokémon Flying/Levitate xuống đất.',
    buyYen: 30_000,
    sellYen: 8_000,
  },
  {
    key: 'lagging-tail',
    name: 'Lagging Tail',
    kind: 'held',
    description: 'Giảm 50% Tốc độ (SPE) để đi sau (phù hợp Trick / phòng thủ chậm).',
    buyYen: 25_000,
    sellYen: 6_000,
  },
  {
    key: 'sticky-barb',
    name: 'Sticky Barb',
    kind: 'held',
    description: 'Gây 12.5% (1/8) Max HP sát thương mỗi cuối lượt lên vật chủ.',
    buyYen: 20_000,
    sellYen: 5_000,
  },
  {
    key: 'full-incense',
    name: 'Full Incense',
    kind: 'held',
    description: 'Giảm 50% Tốc độ (SPE) trong trận; vật phẩm phối giống dòng Snorlax.',
    buyYen: 18_000,
    sellYen: 3_600,
  },
  {
    key: 'macho-brace',
    name: 'Macho Brace',
    kind: 'held',
    description: 'Nhân đôi (×2) điểm EV nhận được khi hạ đối thủ, giảm 50% SPE trong trận.',
    buyYen: 35_000,
    sellYen: 9_000,
  },
  {
    key: 'power-weight',
    name: 'Power Weight',
    kind: 'held',
    description: 'Tặng thêm +8 EV HP mỗi lần hạ gục đối thủ (giảm 50% SPE trong trận).',
    buyYen: 40_000,
    sellYen: 10_000,
  },
  {
    key: 'power-bracer',
    name: 'Power Bracer',
    kind: 'held',
    description: 'Tặng thêm +8 EV ATK mỗi lần hạ gục đối thủ (giảm 50% SPE trong trận).',
    buyYen: 40_000,
    sellYen: 10_000,
  },
  {
    key: 'power-belt',
    name: 'Power Belt',
    kind: 'held',
    description: 'Tặng thêm +8 EV DEF mỗi lần hạ gục đối thủ (giảm 50% SPE trong trận).',
    buyYen: 40_000,
    sellYen: 10_000,
  },
  {
    key: 'power-lens',
    name: 'Power Lens',
    kind: 'held',
    description: 'Tặng thêm +8 EV SPA mỗi lần hạ gục đối thủ (giảm 50% SPE trong trận).',
    buyYen: 40_000,
    sellYen: 10_000,
  },
  {
    key: 'power-band',
    name: 'Power Band',
    kind: 'held',
    description: 'Tặng thêm +8 EV SPD mỗi lần hạ gục đối thủ (giảm 50% SPE trong trận).',
    buyYen: 40_000,
    sellYen: 10_000,
  },
  {
    key: 'power-anklet',
    name: 'Power Anklet',
    kind: 'held',
    description: 'Tặng thêm +8 EV SPE mỗi lần hạ gục đối thủ (giảm 50% SPE trong trận).',
    buyYen: 40_000,
    sellYen: 10_000,
  },
  {
    key: 'lucky-egg',
    name: 'Lucky Egg',
    kind: 'held',
    description: 'Tăng +50% (×1.5) EXP nhận được cho Pokémon mang vật phẩm này.',
    buyYen: 60_000,
    sellYen: 15_000,
  },
  {
    key: 'amulet-coin',
    name: 'Amulet Coin',
    kind: 'held',
    description: 'Nhân đôi (×2) PokéYen nhận được khi Pokémon Lead mang khi thắng trận.',
    buyYen: 65_000,
    sellYen: 16_000,
  },
  {
    key: 'luck-incense',
    name: 'Luck Incense',
    kind: 'held',
    description: 'Nhân đôi (×2) PokéYen nhận được khi Pokémon Lead mang khi thắng trận.',
    buyYen: 65_000,
    sellYen: 16_000,
  },
  {
    key: 'exp-share',
    name: 'Exp. Share',
    kind: 'held',
    description: 'Tăng +25% EXP chia sẻ cho đồng đội giữ trong Party.',
    buyYen: 50_000,
    sellYen: 12_000,
  },
  {
    key: 'soothe-bell',
    name: 'Soothe Bell',
    kind: 'held',
    description: 'Tăng mức thân thiết khi Pokémon cầm trong Party.',
    buyYen: 18_000,
    sellYen: 3_600,
  },
  {
    key: 'cleanse-tag',
    name: 'Cleanse Tag',
    kind: 'held',
    description: 'Bùa hộ mệnh cầm tay giúp tránh quấy nhiễu từ quái yếu.',
    buyYen: 18_000,
    sellYen: 3_600,
  },
  {
    key: 'everstone',
    name: 'Everstone',
    kind: 'held',
    description: 'Giữ nguyên dạng tiến hóa khi lên cấp và giữ Nature khi lai tạo.',
    buyYen: 25_000,
    sellYen: 6_000,
  },
  {
    key: 'pure-incense',
    name: 'Pure Incense',
    kind: 'held',
    description: 'Hương cầm tay truyền thống giúp giữ nhịp ổn định khi phối giống.',
    buyYen: 18_000,
    sellYen: 3_600,
  },
  {
    key: 'leek',
    name: 'Leek',
    kind: 'held',
    description: 'Tăng +2 bậc tỉ lệ Chí mạng cho Farfetch’d & Sirfetch’d.',
    buyYen: 22_000,
    sellYen: 5_000,
  },
  {
    key: 'solganium-z--held',
    name: 'Solganium Z',
    kind: 'held',
    description: 'Held Z-Crystal dành riêng cho Solgaleo.',
    buyYen: 18_000,
    sellYen: 3_600,
  },
  {
    key: 'lunalium-z--held',
    name: 'Lunalium Z',
    kind: 'held',
    description: 'Held Z-Crystal dành riêng cho Lunala.',
    buyYen: 18_000,
    sellYen: 3_600,
  },
  {
    key: 'ultranecrozium-z--held',
    name: 'Ultranecrozium Z',
    kind: 'held',
    description: 'Held Z-Crystal dành riêng cho Ultra Necrozma.',
    buyYen: 18_000,
    sellYen: 3_600,
  },
  {
    key: 'mimikium-z--held',
    name: 'Mimikium Z',
    kind: 'held',
    description: 'Held Z-Crystal dành riêng cho Mimikyu.',
    buyYen: 18_000,
    sellYen: 3_600,
  },
  {
    key: 'lycanium-z--held',
    name: 'Lycanium Z',
    kind: 'held',
    description: 'Held Z-Crystal dành riêng cho Lycanroc.',
    buyYen: 18_000,
    sellYen: 3_600,
  },
  {
    key: 'kommonium-z--held',
    name: 'Kommonium Z',
    kind: 'held',
    description: 'Held Z-Crystal dành riêng cho Kommo-o.',
    buyYen: 18_000,
    sellYen: 3_600,
  },
];

/**
 * @brief Bottle Cap specifications used for Hyper Training Pokémon IVs up to 31.
 */
export interface HyperTrainItemSpec {
  key: string;
  name: string;
  kind: 'loot';
  description: string;
  sellYen: number;
}

export const HYPER_TRAIN_ITEMS: HyperTrainItemSpec[] = [
  {
    key: 'bottle-cap',
    name: 'Bottle Cap',
    kind: 'loot',
    description: 'Hyper Training: Nâng 1 chỉ số IV tùy chọn lên tối đa 31.',
    sellYen: 10_000,
  },
  {
    key: 'gold-bottle-cap',
    name: 'Gold Bottle Cap',
    kind: 'loot',
    description: 'Hyper Training: Nâng cả 6 chỉ số IV lên 31/31 hoàn hảo.',
    sellYen: 40_000,
  },
];

/** Item key required to begin a Battle Tower climb from Floor 1. */
export const TOWER_TICKET_ITEM_KEY = 'tower-ticket';

/** Floor at which cumulative first-clear PokéYen equals the Tower Ticket cost. */
export const TOWER_TICKET_BREAK_EVEN_FLOOR = 20;

/** Base PokéYen scaling factor awarded per Battle Tower floor (`floor * TOWER_FLOOR_BASE_YEN`). */
export const TOWER_FLOOR_BASE_YEN = 2_500;

/**
 * Exact PokéYen price of a Tower Ticket so clearing Floors 1..20 breaks even purely in PokéYen:
 * sum_{k=1..20} (2,500 * k) = 2,500 * 20 * 21 / 2 = ¥525,000.
 */
export const TOWER_TICKET_PRICE_YEN =
  (TOWER_FLOOR_BASE_YEN * TOWER_TICKET_BREAK_EVEN_FLOOR * (TOWER_TICKET_BREAK_EVEN_FLOOR + 1)) / 2;

/**
 * @brief Store specification for the Battle Tower Entry Ticket (`tower-ticket`).
 */
export const TOWER_TICKET_SPEC: {
  key: string;
  name: string;
  kind: 'loot';
  description: string;
  buyYen: number;
  sellYen: number;
} = {
  key: TOWER_TICKET_ITEM_KEY,
  name: 'Tower Ticket',
  kind: 'loot',
  description:
    'Vé vào Tháp Vô Hạn (tốn 1 vé khi mở lượt leo từ F1; qua tầng F20 huề vốn tiền PokéYen chưa tính item/BP).',
  buyYen: TOWER_TICKET_PRICE_YEN,
  sellYen: Math.floor(TOWER_TICKET_PRICE_YEN * 0.5),
};

/**
 * @brief Battle Points (BP) exchange item metadata.
 */
export interface BpShopItemSpec {
  key: string;
  name: string;
  bpCost: number;
  description: string;
  isKeyUnlock?: boolean;
}

/**
 * @brief Endgame Battle Points store purchasable via `buy_bp_item`.
 */
export const BP_SHOP_CATALOG: BpShopItemSpec[] = [
  {
    key: 'tera-orb',
    name: 'Tera Orb',
    bpCost: 3,
    description: 'Tiêu hao 1x khi kích hoạt 💎 Terastal trong trận PvE hoặc PvP (STAB ×2.0).',
  },
  {
    key: 'fresh-start-mochi',
    name: 'Fresh-Start Mochi',
    bpCost: 12,
    description: 'Tẩy sạch toàn bộ 510 EV về 0 để build lại từ đầu.',
  },
  {
    key: 'bottle-cap',
    name: 'Bottle Cap',
    bpCost: 25,
    description: 'Hyper Training nâng 1 chỉ số IV lên 31.',
  },
  {
    key: 'rocky-helmet',
    name: 'Rocky Helmet',
    bpCost: 45,
    description: 'Phản 1/6 Max HP khi dính đòn Vật lý.',
  },
  {
    key: 'tera-prism',
    name: 'Tera Prism',
    bpCost: 45,
    description: 'Đổi Tera Type của 1 Pokémon sang hệ bất kỳ (Terastal STAB ×2.0).',
  },
  {
    key: 'shiny-lure',
    name: 'Shiny Lure',
    bpCost: 50,
    description: 'Radar cao cấp (15 lượt): tăng 6x tỉ lệ gặp loài chọn & +50% tỉ lệ ★ Shiny.',
  },
  {
    key: 'focus-sash',
    name: 'Focus Sash',
    bpCost: 50,
    description: 'Giữ lại 1 HP nếu bị One-Hit KO từ đầy máu.',
  },
  {
    key: 'assault-vest',
    name: 'Assault Vest',
    bpCost: 50,
    description: 'Tăng 1.5x Sp.Def (chặn chiêu Status).',
  },
  {
    key: 'life-orb',
    name: 'Life Orb',
    bpCost: 60,
    description: 'Tăng 1.3x sát thương gây ra (-10% Max HP mỗi đòn).',
  },
  {
    key: 'choice-band',
    name: 'Choice Band',
    bpCost: 60,
    description: 'Tăng 1.5x sát thương Vật lý (khóa 1 chiêu).',
  },
  {
    key: 'choice-specs',
    name: 'Choice Specs',
    bpCost: 60,
    description: 'Tăng 1.5x sát thương Đặc biệt (khóa 1 chiêu).',
  },
  {
    key: 'choice-scarf',
    name: 'Choice Scarf',
    bpCost: 60,
    description: 'Tăng 1.5x Tốc độ trong trận (khóa 1 chiêu).',
  },
  {
    key: 'ability-patch',
    name: 'Ability Patch',
    bpCost: 80,
    description: 'Đổi Trait của Pokémon sang Trait đặc biệt tiếp theo.',
  },
  {
    key: 'tower-ticket',
    name: 'Tower Ticket',
    bpCost: 150,
    description: 'Vé vào Battle Tower Vô Hạn (thay thế chi phí 525,000 ¥ mỗi lượt leo từ F1).',
  },
  {
    key: 'shiny-charm',
    name: 'Shiny Charm',
    bpCost: 150,
    description: 'Bảo vật tăng 3x tỉ lệ gặp & ấp nở Pokémon Shiny vĩnh viễn.',
    isKeyUnlock: true,
  },
  {
    key: 'gold-bottle-cap',
    name: 'Gold Bottle Cap',
    bpCost: 250,
    description: 'Hyper Training nâng toàn bộ 6 chỉ số IV lên 31.',
  },
  {
    key: 'master-ball',
    name: 'Master Ball',
    bpCost: 300,
    description: 'Bóng bắt Pokémon hoang dã tỉ lệ 100%.',
  },
  {
    key: 'exp-charm',
    name: 'Exp. Charm',
    bpCost: 500,
    description: 'Bảo vật vĩnh viễn: +50% EXP nhận được từ trận PvE & Battle Tower.',
    isKeyUnlock: true,
  },
  {
    key: 'amulet-crown',
    name: 'Amulet Crown',
    bpCost: 750,
    description: 'Bảo vật vĩnh viễn: +35% PokéYen nhận được khi thắng PvE & Battle Tower.',
    isKeyUnlock: true,
  },
  {
    key: 'shiny-prism',
    name: 'Shiny Prism',
    bpCost: 1500,
    description: 'Bảo vật tối thượng: chuyển hóa vĩnh viễn 1 Pokémon trong đội hình thành ★ Shiny.',
  },
];

/**
 * @brief Creates a blank `PokemonSideEffects` object with no active hazards or screens.
 * @return Initialized `PokemonSideEffects`.
 */
export function createEmptySideEffects(): PokemonSideEffects {
  return {
    stealthRock: false,
    spikesLayers: 0,
    toxicSpikesLayers: 0,
    stickyWeb: false,
    reflectTurns: 0,
    lightScreenTurns: 0,
    auroraVeilTurns: 0,
  };
}

/**
 * @brief Creates a clean `PokemonVolatileState` object for a freshly switched-in Pokémon.
 * @return Initialized `PokemonVolatileState`.
 */
export function createEmptyVolatileState(): PokemonVolatileState {
  return {
    confusedTurns: 0,
    leechSeeded: false,
    substituteHp: 0,
    tauntTurns: 0,
    choiceLockedMove: null,
    focusSashUsed: false,
    berryConsumed: false,
  };
}

/**
 * @brief Checks whether the held item key is one of the Choice items that locks move selection.
 * @param itemKey Optional held item key.
 * @return True if Choice Band, Choice Specs, or Choice Scarf.
 */
export function isChoiceItem(itemKey?: string | null): boolean {
  return itemKey === 'choice-band' || itemKey === 'choice-specs' || itemKey === 'choice-scarf';
}

const SPEED_HALVING_HELD_ITEMS = new Set([
  'iron-ball',
  'macho-brace',
  'lagging-tail',
  'full-incense',
  'power-weight',
  'power-bracer',
  'power-belt',
  'power-lens',
  'power-band',
  'power-anklet',
]);

/**
 * @brief Returns the passive Speed multiplier granted by a held item (`1.5x` for Choice Scarf, `0.5x` for Iron Ball / Power / Lagging items).
 * @param itemKey Held item slug.
 * @return Speed multiplier (`0.5`, `1`, or `1.5`).
 */
export function getHeldItemSpeedMultiplier(itemKey?: string | null): number {
  if (!itemKey) return 1;
  if (itemKey === 'choice-scarf') return 1.5;
  if (SPEED_HALVING_HELD_ITEMS.has(itemKey)) return 0.5;
  return 1;
}

/**
 * @brief Returns the passive Special Defense multiplier granted by a held item (1.5x for Assault Vest).
 * @param itemKey Held item slug.
 * @return Multiplier >= 1.
 */
export function getHeldItemSpDefMultiplier(itemKey?: string | null): number {
  return itemKey === 'assault-vest' ? 1.5 : 1;
}

/**
 * @brief Computes screen damage mitigation factor (0.5 when a matching screen is active and hit is not critical).
 * @param defenderSide Active screens/hazards on the defender's side.
 * @param category Attacking move category (`physical` | `special` | `status`).
 * @param critical Whether the hit landed as a critical hit (crits bypass screens).
 * @return `0.5` when halved by Reflect/Light Screen/Aurora Veil, otherwise `1`.
 */
export function getScreenDamageMultiplier(
  defenderSide: PokemonSideEffects | undefined,
  category: PokemonBattleMove['category'],
  critical: boolean,
): number {
  if (!defenderSide || critical || category === 'status') return 1;
  if (defenderSide.auroraVeilTurns > 0) return 0.5;
  if (category === 'physical' && defenderSide.reflectTurns > 0) return 0.5;
  if (category === 'special' && defenderSide.lightScreenTurns > 0) return 0.5;
  return 1;
}

/**
 * @brief Triggers active entry hazards (Stealth Rock, Spikes, Toxic Spikes, Sticky Web) on a switching-in Pokémon.
 * @param mon Incoming Pokémon mutated with hazard damage or poison status.
 * @param side Side hazards object (mutated if Poison-type absorbs Toxic Spikes).
 * @param stages Incoming Pokémon's stat stages mutated by Sticky Web.
 * @param getTypeMult Function calculating attacking type effectiveness against defender types.
 * @return Log lines emitted by triggered entry hazards.
 */
export function applyEntryHazards(
  mon: {
    name: string;
    types: string[];
    hp: number;
    maxHp: number;
    ability?: string;
    heldItem?: string;
    status?: PokemonStatusCondition | null;
    statusTurns?: number;
  },
  side: PokemonSideEffects,
  stages: PokemonStatStages,
  getTypeMult: (atkType: string, defTypes: string[]) => number,
): string[] {
  const logs: string[] = [];
  if (mon.hp <= 0) return logs;

  const isGrounded =
    !mon.types.includes('flying') &&
    mon.ability !== 'levitate' &&
    mon.heldItem !== 'air-balloon';

  if (side.stealthRock && mon.ability !== 'magic-guard') {
    const rockMult = getTypeMult('rock', mon.types);
    const dmg = Math.max(1, Math.floor((mon.maxHp * rockMult) / 8));
    mon.hp = Math.max(0, mon.hp - dmg);
    logs.push(`🪨 Đá ngầm (Stealth Rock) gây -${dmg} HP lên ${mon.name.toUpperCase()}!`);
  }

  if (isGrounded && mon.hp > 0 && side.spikesLayers > 0 && mon.ability !== 'magic-guard') {
    const spikesFracs = [0, 1 / 8, 1 / 6, 1 / 4];
    const frac = spikesFracs[Math.min(3, side.spikesLayers)] ?? 1 / 8;
    const dmg = Math.max(1, Math.floor(mon.maxHp * frac));
    mon.hp = Math.max(0, mon.hp - dmg);
    logs.push(`📌 Bẫy chông (Spikes x${side.spikesLayers}) gây -${dmg} HP lên ${mon.name.toUpperCase()}!`);
  }

  if (isGrounded && mon.hp > 0 && side.toxicSpikesLayers > 0) {
    if (mon.types.includes('poison')) {
      side.toxicSpikesLayers = 0;
      logs.push(`☠ ${mon.name.toUpperCase()} (hệ Poison) đã hấp thụ sạch Toxic Spikes!`);
    } else if (
      !mon.types.includes('steel') &&
      mon.ability !== 'immunity' &&
      mon.ability !== 'comatose' &&
      !mon.status
    ) {
      mon.status = side.toxicSpikesLayers >= 2 ? 'toxic' : 'poison';
      mon.statusTurns = 1;
      logs.push(
        `☣ ${mon.name.toUpperCase()} dính ${mon.status === 'toxic' ? 'Độc nặng (TOXIC)' : 'Độc (POISON)'} từ Toxic Spikes!`,
      );
    }
  }

  if (isGrounded && mon.hp > 0 && side.stickyWeb) {
    if (
      mon.ability === 'clear-body' ||
      mon.ability === 'white-smoke' ||
      mon.ability === 'full-metal-body'
    ) {
      logs.push(`${mon.name.toUpperCase()} miễn nhiễm Sticky Web!`);
    } else {
      stages.spe = Math.max(-6, Math.min(6, stages.spe - 1));
      logs.push(`🕸 Mạng nhện (Sticky Web) giảm -1 SPE của ${mon.name.toUpperCase()}!`);
    }
  }

  return logs;
}

/**
 * @brief Decrements Reflect, Light Screen, and Aurora Veil turn counters at the end of each turn.
 * @param side Side effect container to tick down.
 * @param sideLabel Human-readable owner label (`bạn` or `đối thủ`).
 * @return Expiration log messages.
 */
export function tickSideScreens(side: PokemonSideEffects, sideLabel: string): string[] {
  const logs: string[] = [];
  if (side.reflectTurns > 0) {
    side.reflectTurns -= 1;
    if (side.reflectTurns === 0) logs.push(`🛡 Reflect bên ${sideLabel} đã hết tác dụng.`);
  }
  if (side.lightScreenTurns > 0) {
    side.lightScreenTurns -= 1;
    if (side.lightScreenTurns === 0) logs.push(`✨ Light Screen bên ${sideLabel} đã hết tác dụng.`);
  }
  if (side.auroraVeilTurns > 0) {
    side.auroraVeilTurns -= 1;
    if (side.auroraVeilTurns === 0) logs.push(`❄ Aurora Veil bên ${sideLabel} đã tan biến.`);
  }
  return logs;
}

/**
 * @brief Resolves volatile turn locks and Confusion self-damage before a Pokémon executes a move.
 * @param mon Acting Pokémon (`level`, `atk`, `def`, `hp`, `heldItem`, `ability`).
 * @param volatile Mutable volatile combat state for the acting Pokémon.
 * @param move Selected move.
 * @param rng Random generator in `[0, 1)`.
 * @return `{ canAct, logs }` indicating whether move execution proceeds.
 */
export function resolveVolatilePreMove(
  mon: {
    name: string;
    level: number;
    atk: number;
    def: number;
    hp: number;
    heldItem?: string;
    ability?: string;
  },
  volatile: PokemonVolatileState,
  move: PokemonBattleMove,
  rng: () => number = Math.random,
): { canAct: boolean; logs: string[] } {
  const logs: string[] = [];

  if (mon.heldItem === 'assault-vest' && move.category === 'status') {
    logs.push(`🛡 ${mon.name.toUpperCase()} mang Assault Vest nên không thể dùng chiêu Status (${move.name})!`);
    return { canAct: false, logs };
  }

  if (volatile.tauntTurns > 0 && move.category === 'status') {
    logs.push(`🤬 ${mon.name.toUpperCase()} đang bị Taunt (${volatile.tauntTurns}t) — không thể dùng ${move.name}!`);
    return { canAct: false, logs };
  }

  if (
    isChoiceItem(mon.heldItem) &&
    volatile.choiceLockedMove &&
    volatile.choiceLockedMove !== move.name
  ) {
    logs.push(
      `🔒 ${mon.name.toUpperCase()} bị khóa chiêu bởi Choice item — chỉ dùng được ${volatile.choiceLockedMove}!`,
    );
    return { canAct: false, logs };
  }

  if (volatile.confusedTurns > 0) {
    volatile.confusedTurns -= 1;
    if (volatile.confusedTurns <= 0) {
      logs.push(`🌀 ${mon.name.toUpperCase()} đã hết choáng váng (Confusion)!`);
    } else if (rng() < 1 / 3) {
      const selfDmg = Math.max(
        1,
        Math.floor(
          (((2 * mon.level) / 5 + 2) * 40 * (mon.atk / Math.max(1, mon.def))) / 50 + 2,
        ),
      );
      mon.hp = Math.max(0, mon.hp - selfDmg);
      logs.push(`🌀 ${mon.name.toUpperCase()} bị rối loạn tự đánh mình mất -${selfDmg} HP!`);
      return { canAct: false, logs };
    } else {
      logs.push(`🌀 ${mon.name.toUpperCase()} vẫn gượng vượt qua cơn choáng!`);
    }
  }

  if (isChoiceItem(mon.heldItem) && !volatile.choiceLockedMove) {
    volatile.choiceLockedMove = move.name;
  }

  return { canAct: true, logs };
}

/**
 * @brief Resolves end-of-turn Leech Seed drain and Taunt countdown for one combatant.
 * @param mon Pokémon suffering volatile conditions.
 * @param opponent Opposing active Pokémon receiving Leech Seed healing.
 * @param volatile Mutable volatile state of `mon`.
 * @return End-of-turn log lines.
 */
export function applyVolatileEndOfTurn(
  mon: { name: string; hp: number; maxHp: number; ability?: string },
  opponent: { name: string; hp: number; maxHp: number; ability?: string },
  volatile: PokemonVolatileState,
): string[] {
  const logs: string[] = [];
  if (mon.hp <= 0) return logs;

  if (volatile.leechSeeded && opponent.hp > 0 && mon.ability !== 'magic-guard') {
    const drain = Math.max(1, Math.floor(mon.maxHp / 8));
    mon.hp = Math.max(0, mon.hp - drain);
    if (mon.ability === 'liquid-ooze') {
      opponent.hp = Math.max(0, opponent.hp - drain);
      logs.push(
        `☣ Leech Seed hút -${drain} HP từ ${mon.name.toUpperCase()} nhưng ${opponent.name.toUpperCase()} dính phản độc Liquid Ooze!`,
      );
    } else {
      opponent.hp = Math.min(opponent.maxHp, opponent.hp + drain);
      logs.push(
        `🌱 Leech Seed hút -${drain} HP của ${mon.name.toUpperCase()} hồi cho ${opponent.name.toUpperCase()}!`,
      );
    }
  }

  if (volatile.tauntTurns > 0) {
    volatile.tauntTurns -= 1;
    if (volatile.tauntTurns === 0) {
      logs.push(`💬 Hiệu ứng Taunt lên ${mon.name.toUpperCase()} đã kết thúc.`);
    }
  }

  return logs;
}

/**
 * @brief Automatically consumes held `lum-berry` or `sitrus-berry` once per battle when conditions trigger.
 * @param mon Pokémon holding a consumable battle berry.
 * @param volatile Mutable volatile state tracking `berryConsumed` and `confusedTurns`.
 * @return Log lines when a berry activates.
 */
export function applyAutoHeldBerry(
  mon: {
    name: string;
    hp: number;
    maxHp: number;
    heldItem?: string;
    status?: PokemonStatusCondition | null;
    statusTurns?: number;
  },
  volatile: PokemonVolatileState,
): string[] {
  const logs: string[] = [];
  if (!mon.heldItem || volatile.berryConsumed || mon.hp <= 0) return logs;

  if (mon.heldItem === 'lum-berry' && (mon.status || volatile.confusedTurns > 0)) {
    mon.status = null;
    mon.statusTurns = 0;
    volatile.confusedTurns = 0;
    volatile.berryConsumed = true;
    logs.push(`🍓 ${mon.name.toUpperCase()} tự ăn Lum Berry giải sạch mọi trạng thái xấu!`);
    return logs;
  }

  if (mon.heldItem === 'sitrus-berry' && mon.hp <= Math.floor(mon.maxHp / 2)) {
    const heal = Math.max(1, Math.floor(mon.maxHp / 4));
    mon.hp = Math.min(mon.maxHp, mon.hp + heal);
    volatile.berryConsumed = true;
    logs.push(`🍒 ${mon.name.toUpperCase()} tự ăn Sitrus Berry hồi +${heal} HP (${mon.hp}/${mon.maxHp})!`);
  }

  return logs;
}

interface TowerTemplateSpec {
  dexId: number;
  name: string;
  types: string[];
  rarity: PokemonRarity;
  ability: string;
  heldItem: string;
  baseStats: PokemonStatSpread;
  moves: PokemonBattleMove[];
}

const TOWER_TEMPLATES: TowerTemplateSpec[] = [
  {
    dexId: 212,
    name: 'scizor',
    types: ['bug', 'steel'],
    rarity: 'epic',
    ability: 'technician',
    heldItem: 'life-orb',
    baseStats: { hp: 70, atk: 130, def: 100, spa: 55, spd: 80, spe: 65 },
    moves: [
      { name: 'bullet-punch', type: 'steel', category: 'physical', power: 40, accuracy: 100, pp: 30, maxPp: 30 },
      { name: 'x-scissor', type: 'bug', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
      { name: 'swords-dance', type: 'normal', category: 'status', power: null, accuracy: null, pp: 20, maxPp: 20 },
    ],
  },
  {
    dexId: 445,
    name: 'garchomp',
    types: ['dragon', 'ground'],
    rarity: 'epic',
    ability: 'rough-skin',
    heldItem: 'rocky-helmet',
    baseStats: { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 },
    moves: [
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'dragon-claw', type: 'dragon', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'stealth-rock', type: 'rock', category: 'status', power: null, accuracy: null, pp: 20, maxPp: 20 },
      { name: 'stone-edge', type: 'rock', category: 'physical', power: 100, accuracy: 80, pp: 5, maxPp: 5 },
    ],
  },
  {
    dexId: 248,
    name: 'tyranitar',
    types: ['rock', 'dark'],
    rarity: 'epic',
    ability: 'sand-stream',
    heldItem: 'assault-vest',
    baseStats: { hp: 100, atk: 134, def: 110, spa: 95, spd: 100, spe: 61 },
    moves: [
      { name: 'stone-edge', type: 'rock', category: 'physical', power: 100, accuracy: 80, pp: 5, maxPp: 5 },
      { name: 'crunch', type: 'dark', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'ice-punch', type: 'ice', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
    ],
  },
  {
    dexId: 887,
    name: 'dragapult',
    types: ['dragon', 'ghost'],
    rarity: 'epic',
    ability: 'infiltrator',
    heldItem: 'choice-specs',
    baseStats: { hp: 88, atk: 120, def: 75, spa: 100, spd: 75, spe: 142 },
    moves: [
      { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
    ],
  },
  {
    dexId: 637,
    name: 'volcarona',
    types: ['bug', 'fire'],
    rarity: 'epic',
    ability: 'flame-body',
    heldItem: 'focus-sash',
    baseStats: { hp: 85, atk: 60, def: 65, spa: 135, spd: 105, spe: 100 },
    moves: [
      { name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'bug-buzz', type: 'bug', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'quiver-dance', type: 'bug', category: 'status', power: null, accuracy: null, pp: 20, maxPp: 20 },
    ],
  },
  {
    dexId: 130,
    name: 'gyarados',
    types: ['water', 'flying'],
    rarity: 'rare',
    ability: 'intimidate',
    heldItem: 'lum-berry',
    baseStats: { hp: 95, atk: 125, def: 79, spa: 60, spd: 100, spe: 81 },
    moves: [
      { name: 'waterfall', type: 'water', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'crunch', type: 'dark', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'dragon-dance', type: 'dragon', category: 'status', power: null, accuracy: null, pp: 20, maxPp: 20 },
    ],
  },
  {
    dexId: 598,
    name: 'ferrothorn',
    types: ['grass', 'steel'],
    rarity: 'rare',
    ability: 'iron-barbs',
    heldItem: 'leftovers',
    baseStats: { hp: 74, atk: 94, def: 131, spa: 54, spd: 116, spe: 20 },
    moves: [
      { name: 'power-whip', type: 'grass', category: 'physical', power: 120, accuracy: 85, pp: 10, maxPp: 10 },
      { name: 'iron-head', type: 'steel', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'leech-seed', type: 'grass', category: 'status', power: null, accuracy: 90, pp: 10, maxPp: 10 },
      { name: 'spikes', type: 'ground', category: 'status', power: null, accuracy: null, pp: 20, maxPp: 20 },
    ],
  },
  {
    dexId: 384,
    name: 'rayquaza',
    types: ['dragon', 'flying'],
    rarity: 'legendary',
    ability: 'air-lock',
    heldItem: 'choice-band',
    baseStats: { hp: 105, atk: 150, def: 90, spa: 150, spd: 90, spe: 95 },
    moves: [
      { name: 'outrage', type: 'dragon', category: 'physical', power: 120, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'extreme-speed', type: 'normal', category: 'physical', power: 80, accuracy: 100, pp: 5, maxPp: 5 },
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'brick-break', type: 'fighting', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
    ],
  },
  {
    dexId: 150,
    name: 'mewtwo',
    types: ['psychic'],
    rarity: 'legendary',
    ability: 'pressure',
    heldItem: 'choice-specs',
    baseStats: { hp: 106, atk: 110, def: 90, spa: 154, spd: 90, spe: 130 },
    moves: [
      { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'aura-sphere', type: 'fighting', category: 'special', power: 80, accuracy: null, pp: 20, maxPp: 20 },
      { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
    ],
  },
  {
    dexId: 382,
    name: 'kyogre',
    types: ['water'],
    rarity: 'legendary',
    ability: 'drizzle',
    heldItem: 'choice-scarf',
    baseStats: { hp: 100, atk: 100, def: 90, spa: 150, spd: 140, spe: 90 },
    moves: [
      { name: 'surf', type: 'water', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'thunder', type: 'electric', category: 'special', power: 110, accuracy: 70, pp: 10, maxPp: 10 },
      { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'calm-mind', type: 'psychic', category: 'status', power: null, accuracy: null, pp: 20, maxPp: 20 },
    ],
  },
  {
    dexId: 383,
    name: 'groudon',
    types: ['ground'],
    rarity: 'legendary',
    ability: 'drought',
    heldItem: 'assault-vest',
    baseStats: { hp: 100, atk: 150, def: 140, spa: 100, spd: 90, spe: 90 },
    moves: [
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'fire-punch', type: 'fire', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'stone-edge', type: 'rock', category: 'physical', power: 100, accuracy: 80, pp: 5, maxPp: 5 },
      { name: 'brick-break', type: 'fighting', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
    ],
  },
  {
    dexId: 376,
    name: 'metagross',
    types: ['steel', 'psychic'],
    rarity: 'epic',
    ability: 'clear-body',
    heldItem: 'assault-vest',
    baseStats: { hp: 80, atk: 135, def: 130, spa: 95, spd: 90, spe: 70 },
    moves: [
      { name: 'meteor-mash', type: 'steel', category: 'physical', power: 90, accuracy: 90, pp: 10, maxPp: 10 },
      { name: 'zen-headbutt', type: 'psychic', category: 'physical', power: 80, accuracy: 90, pp: 15, maxPp: 15 },
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'bullet-punch', type: 'steel', category: 'physical', power: 40, accuracy: 100, pp: 30, maxPp: 30 },
    ],
  },
  {
    dexId: 149,
    name: 'dragonite',
    types: ['dragon', 'flying'],
    rarity: 'epic',
    ability: 'multiscale',
    heldItem: 'lum-berry',
    baseStats: { hp: 91, atk: 134, def: 95, spa: 100, spd: 100, spe: 80 },
    moves: [
      { name: 'dragon-claw', type: 'dragon', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'extreme-speed', type: 'normal', category: 'physical', power: 80, accuracy: 100, pp: 5, maxPp: 5 },
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'dragon-dance', type: 'dragon', category: 'status', power: null, accuracy: null, pp: 20, maxPp: 20 },
    ],
  },
  {
    dexId: 748,
    name: 'toxapex',
    types: ['poison', 'water'],
    rarity: 'rare',
    ability: 'regenerator',
    heldItem: 'rocky-helmet',
    baseStats: { hp: 50, atk: 63, def: 152, spa: 53, spd: 142, spe: 35 },
    moves: [
      { name: 'scald', type: 'water', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'sludge-bomb', type: 'poison', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'toxic-spikes', type: 'poison', category: 'status', power: null, accuracy: null, pp: 20, maxPp: 20 },
      { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 5, maxPp: 5 },
    ],
  },
  {
    dexId: 493,
    name: 'arceus',
    types: ['normal'],
    rarity: 'mythical',
    ability: 'multitype',
    heldItem: 'life-orb',
    baseStats: { hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 },
    moves: [
      { name: 'extreme-speed', type: 'normal', category: 'physical', power: 80, accuracy: 100, pp: 5, maxPp: 5 },
      { name: 'shadow-claw', type: 'ghost', category: 'physical', power: 70, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'swords-dance', type: 'normal', category: 'status', power: null, accuracy: null, pp: 20, maxPp: 20 },
    ],
  },
  {
    dexId: 888,
    name: 'zacian',
    types: ['fairy', 'steel'],
    rarity: 'legendary',
    ability: 'intrepid-sword',
    heldItem: 'focus-sash',
    baseStats: { hp: 92, atk: 150, def: 115, spa: 80, spd: 115, spe: 138 },
    moves: [
      { name: 'play-rough', type: 'fairy', category: 'physical', power: 90, accuracy: 90, pp: 10, maxPp: 10 },
      { name: 'iron-head', type: 'steel', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
      { name: 'crunch', type: 'dark', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
    ],
  },
];

/**
 * @brief Deterministic scaling metadata describing an Infinite Battle Tower floor.
 */
export interface BattleTowerFloorProfile {
  floor: number;
  tier: number;
  enemyLevel: number;
  isMilestoneBoss: boolean;
  isMajorBoss: boolean;
  teamSize: number;
  hpMultiplier: number;
  statMultiplier: number;
  speedMultiplier: number;
  rewardBp: number;
  bonusDrop: 'bottle-cap' | 'gold-bottle-cap' | null;
}

/**
 * @brief Computes infinite uncapped scaling, enemy team size, and rewards for a Battle Tower floor.
 * @param floor 1-based Battle Tower floor number (`streak + 1`).
 * @return Structured `BattleTowerFloorProfile`.
 */
export function getBattleTowerFloorProfile(floor: number): BattleTowerFloorProfile {
  const safeFloor = Math.max(1, Math.floor(floor));
  const tier = Math.floor((safeFloor - 1) / 10) + 1;
  const enemyLevel = 48 + safeFloor * 4;
  const isMilestoneBoss = safeFloor % 5 === 0;
  const isMajorBoss = safeFloor % 10 === 0;
  const baseTeamSize = safeFloor >= 50 ? 4 : safeFloor >= 25 ? 3 : safeFloor >= 10 ? 2 : 1;
  const teamSize = Math.min(
    6,
    baseTeamSize + (isMilestoneBoss ? 1 : 0) + (safeFloor >= 100 && isMajorBoss ? 1 : 0),
  );
  const hpMultiplier = Number(
    ((isMajorBoss ? 1.75 : isMilestoneBoss ? 1.45 : 1.15) * (1 + (safeFloor - 1) * 0.035)).toFixed(2),
  );
  const statMultiplier = Number(
    ((1.05 + (safeFloor - 1) * 0.022) * (isMilestoneBoss ? 1.12 : 1)).toFixed(2),
  );
  const speedMultiplier = Number((1.0 + Math.min(2.5, (safeFloor - 1) * 0.015)).toFixed(2));
  const rewardBp = 5 + safeFloor * 2 + (isMilestoneBoss ? 10 : 0) + (isMajorBoss ? 15 : 0);
  const bonusDrop: 'bottle-cap' | 'gold-bottle-cap' | null =
    safeFloor % 25 === 0 ? 'gold-bottle-cap' : safeFloor % 10 === 0 ? 'bottle-cap' : null;

  return {
    floor: safeFloor,
    tier,
    enemyLevel,
    isMilestoneBoss,
    isMajorBoss,
    teamSize,
    hpMultiplier,
    statMultiplier,
    speedMultiplier,
    rewardBp,
    bonusDrop,
  };
}

/**
 * @brief Generates a single scaled Battle Tower combatant instance from a template spec.
 * @param chosen Template species and competitive kit.
 * @param profile Floor scaling profile.
 * @param memberLevel Actual combat level for this slot.
 * @param slotIndex 1-based slot index inside the floor's team.
 * @param computeStatsFn Callback calculating level-scaled stats (`computeScaledStats`).
 * @return Configured `PokemonWildEncounter` combatant.
 */
function instantiateTowerCombatant(
  chosen: TowerTemplateSpec,
  profile: BattleTowerFloorProfile,
  memberLevel: number,
  slotIndex: number,
  computeStatsFn: (
    base: PokemonStatSpread,
    level: number,
  ) => { maxHp: number; atk: number; def: number; spa: number; spd: number; spe: number },
): PokemonWildEncounter {
  const scaled = computeStatsFn(chosen.baseStats, memberLevel);
  const maxHp = Math.max(1, Math.round(scaled.maxHp * profile.hpMultiplier));
  const title = profile.isMajorBoss
    ? `Apex Tower F${profile.floor}`
    : profile.isMilestoneBoss
      ? `Tower Boss F${profile.floor}`
      : `Battle Tower F${profile.floor}`;

  return {
    uid: `tower-f${profile.floor}-s${slotIndex}-${chosen.dexId}-${Date.now()}`,
    dexId: chosen.dexId,
    name: chosen.name,
    types: [...chosen.types],
    level: memberLevel,
    hp: maxHp,
    maxHp,
    atk: Math.max(1, Math.round(scaled.atk * profile.statMultiplier)),
    def: Math.max(1, Math.round(scaled.def * profile.statMultiplier)),
    spa: Math.max(1, Math.round(scaled.spa * profile.statMultiplier)),
    spd: Math.max(1, Math.round(scaled.spd * profile.statMultiplier)),
    spe: Math.max(1, Math.round(scaled.spe * profile.speedMultiplier)),
    baseStats: { ...chosen.baseStats },
    moves: chosen.moves.map((m) => ({ ...m })),
    catchRate: 0,
    zoneId: 'battle-tower',
    rarity: chosen.rarity,
    ability: chosen.ability,
    heldItem: chosen.heldItem,
    isBoss: false,
    isTower: true,
    towerFloor: profile.floor,
    bossTitle: title,
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
  };
}

/**
 * @brief Generates an infinitely scaling, multi-Pokémon Battle Tower encounter for the given floor number.
 * @param floor 1-based Battle Tower floor (`streak + 1`).
 * @param rng Random generator in `[0, 1)`.
 * @param computeStatsFn Callback calculating level-scaled stats (`computeScaledStats`).
 * @return Lead `PokemonWildEncounter` carrying `bossQueue` teammates when `teamSize > 1`.
 */
export function buildBattleTowerEncounter(
  floor: number,
  rng: () => number,
  computeStatsFn: (
    base: PokemonStatSpread,
    level: number,
  ) => { maxHp: number; atk: number; def: number; spa: number; spd: number; spe: number },
): PokemonWildEncounter {
  const profile = getBattleTowerFloorProfile(floor);
  const nonLegendPool = TOWER_TEMPLATES.filter((t) => t.rarity !== 'legendary' && t.rarity !== 'mythical');
  const legendPool = TOWER_TEMPLATES.filter((t) => t.rarity === 'legendary' || t.rarity === 'mythical');
  const basePool = profile.floor >= 20 ? TOWER_TEMPLATES : nonLegendPool;

  const picked: TowerTemplateSpec[] = [];
  const usedDex = new Set<number>();

  // Reserve the final slot on milestone floors for a Legendary/Mythical Ace.
  const preAceSlots = profile.isMilestoneBoss ? Math.max(0, profile.teamSize - 1) : profile.teamSize;
  for (let i = 0; i < preAceSlots; i += 1) {
    const candidates = basePool.filter((t) => !usedDex.has(t.dexId));
    const pool = candidates.length > 0 ? candidates : basePool;
    const chosen = pool[Math.floor(rng() * pool.length)] ?? TOWER_TEMPLATES[0]!;
    usedDex.add(chosen.dexId);
    picked.push(chosen);
  }

  if (profile.isMilestoneBoss) {
    const aceCandidates = legendPool.filter((t) => !usedDex.has(t.dexId));
    const pool = aceCandidates.length > 0 ? aceCandidates : legendPool;
    const ace = pool[Math.floor(rng() * pool.length)] ?? TOWER_TEMPLATES[6]!;
    usedDex.add(ace.dexId);
    picked.push(ace);
  }

  const members = picked.map((spec, idx) => {
    const isAce = idx === picked.length - 1;
    const memberLevel =
      picked.length > 1 && !isAce ? Math.max(50, profile.enemyLevel - 2) : profile.enemyLevel;
    return instantiateTowerCombatant(spec, profile, memberLevel, idx + 1, computeStatsFn);
  });

  const lead = members[0]!;
  return {
    ...lead,
    bossQueue: members.slice(1),
    bossPartyIndex: 1,
    bossPartyTotal: members.length,
  };
}

/**
 * @brief Computes effective Shiny probability incorporating Shiny Charm (3x) and species Catch/KO chain multipliers.
 * @param state Trainer state containing `hasShinyCharm`, `shinyChainDexId`, and `shinyChainCount`.
 * @param targetDexId Optional species Dex ID to test chain match against.
 * @param baseRate Baseline shiny probability (defaults to `1 / 512`).
 * @return Effective probability capped at `1 / 8` (`0.125`).
 */
export function getEffectiveShinyRate(
  state: Pick<PokemonTrainerState, 'hasShinyCharm' | 'shinyChainDexId' | 'shinyChainCount'>,
  targetDexId?: number,
  baseRate = 1 / 512,
): number {
  const charmMult = state.hasShinyCharm ? 3 : 1;
  let chainMult = 1;
  if (
    targetDexId !== undefined &&
    state.shinyChainDexId === targetDexId &&
    (state.shinyChainCount ?? 0) > 0
  ) {
    const chain = state.shinyChainCount ?? 0;
    if (chain >= 50) chainMult = 4;
    else if (chain >= 25) chainMult = 3;
    else if (chain >= 10) chainMult = 2;
  }
  return Math.min(1 / 8, baseRate * charmMult * chainMult);
}

/**
 * @brief Computes standard Elo rating deltas after a ranked PvP match.
 * @param winnerElo Winner's pre-match Elo rating.
 * @param loserElo Loser's pre-match Elo rating.
 * @param kFactor Rating volatility constant (defaults to 32).
 * @return `{ delta, winnerNext, loserNext }` where `loserNext` is floored at 100.
 */
export function computePvpEloDelta(
  winnerElo: number,
  loserElo: number,
  kFactor = 32,
): { delta: number; winnerNext: number; loserNext: number } {
  const expectedWinner = 1 / (1 + Math.pow(10, (loserElo - winnerElo) / 400));
  const delta = Math.max(4, Math.round(kFactor * (1 - expectedWinner)));
  return {
    delta,
    winnerNext: winnerElo + delta,
    loserNext: Math.max(100, loserElo - delta),
  };
}

/**
 * @brief Resolves the competitive rank tier badge and color tone for a PvP Elo rating.
 * @param elo Numeric PvP Elo rating (defaults to 1000).
 * @return Rank tier label and badge CSS class.
 */
export function getPvpRankTier(elo = 1000): { tier: string; badgeClass: string } {
  if (elo >= 1800) {
    return { tier: 'Master', badgeClass: 'border-error/70 bg-error/15 text-error' };
  }
  if (elo >= 1600) {
    return { tier: 'Diamond', badgeClass: 'border-cyan-400/70 bg-cyan-500/15 text-cyan-300' };
  }
  if (elo >= 1400) {
    return { tier: 'Platinum', badgeClass: 'border-purple-400/70 bg-purple-500/15 text-purple-300' };
  }
  if (elo >= 1200) {
    return { tier: 'Gold', badgeClass: 'border-warning/70 bg-warning/15 text-warning' };
  }
  if (elo >= 1050) {
    return { tier: 'Silver', badgeClass: 'border-info/60 bg-info/15 text-info' };
  }
  return { tier: 'Bronze', badgeClass: 'border-base-300 bg-base-200/60 text-base-content/75' };
}

/**
 * @brief Single Trainer Achievement milestone entry shown in the Trainer Profile panel.
 */
export interface TrainerAchievementEntry {
  id: string;
  title: string;
  detail: string;
  unlocked: boolean;
  progress: string;
}

/**
 * @brief Computes Trainer milestone achievements from boss defeats, Pokédex captures, Shiny pulls, Tower streaks, and PvP wins.
 * @param state Authoritative `PokemonTrainerState`.
 * @return Ordered list of `TrainerAchievementEntry` items.
 */
export function computeTrainerAchievements(state: PokemonTrainerState): TrainerAchievementEntry[] {
  const bosses = new Set(state.defeatedBossZones ?? []);
  const caught = (state.caughtDexIds ?? []).length;
  const shinyCount = [...(state.party ?? []), ...(state.box ?? [])].filter((m) => Boolean(m.isShiny)).length;
  const towerBest = state.battleTowerBest ?? 0;
  const pvpWins = state.pvpWins ?? 0;

  return [
    {
      id: 'first-boss',
      title: 'Gym Challenger',
      detail: 'Hạ gục World Boss đầu tiên (Route 01)',
      unlocked: bosses.has('route-1'),
      progress: `${Math.min(1, bosses.size)}/1`,
    },
    {
      id: 'champion-4',
      title: 'League Champion',
      detail: 'Chinh phục toàn bộ Worlds 1–4',
      unlocked: ['route-1', 'cerulean', 'mt-silver', 'victory-road'].every((z) => bosses.has(z)),
      progress: `${['route-1', 'cerulean', 'mt-silver', 'victory-road'].filter((z) => bosses.has(z)).length}/4`,
    },
    {
      id: 'godslayer-8',
      title: 'Hall of Origin Godslayer',
      detail: 'Hạ Creator Arceus mở khóa trần Lv.200',
      unlocked: bosses.has('hall-of-origin'),
      progress: `${Math.min(8, bosses.size)}/8`,
    },
    {
      id: 'astral-apex-12',
      title: 'Astral Apex Conqueror',
      detail: 'Chinh phục Worlds 1–12 & mở khóa trần Lv.300',
      unlocked: bosses.has('astral-nexus'),
      progress: `${Math.min(12, bosses.size)}/12`,
    },
    {
      id: 'tempest-emperor-16',
      title: 'Tempest Sovereign',
      detail: 'Chinh phục Worlds 1–16 & mở khóa trần Lv.600',
      unlocked: bosses.has('tempest-spire'),
      progress: `${Math.min(16, bosses.size)}/16`,
    },
    {
      id: 'omega-pantheon-20',
      title: 'Omega Pantheon Overlord',
      detail: 'Chinh phục toàn bộ Worlds 1–20 & mở khóa trần Lv.1000',
      unlocked: bosses.has('omega-pantheon'),
      progress: `${Math.min(20, bosses.size)}/20`,
    },
    {
      id: 'dex-50',
      title: 'Field Researcher',
      detail: 'Sưu tầm 50 loài vào Pokédex',
      unlocked: caught >= 50,
      progress: `${Math.min(50, caught)}/50`,
    },
    {
      id: 'dex-250',
      title: 'Master Collector',
      detail: 'Sưu tầm 250 loài vào Pokédex',
      unlocked: caught >= 250,
      progress: `${Math.min(250, caught)}/250`,
    },
    {
      id: 'shiny-collector',
      title: 'Starlight Hunter',
      detail: 'Sở hữu ít nhất 1 Pokémon ★ Shiny',
      unlocked: shinyCount >= 1,
      progress: `${shinyCount}/1`,
    },
    {
      id: 'tower-streak-5',
      title: 'Tower Ascendant',
      detail: 'Đạt kỷ lục chuỗi thắng 5 tầng Battle Tower',
      unlocked: towerBest >= 5,
      progress: `${Math.min(5, towerBest)}/5`,
    },
    {
      id: 'pvp-challenger',
      title: 'Arena Duelist',
      detail: 'Thắng 3 trận PvP thời gian thực',
      unlocked: pvpWins >= 3,
      progress: `${Math.min(3, pvpWins)}/3`,
    },
  ];
}

/**
 * @brief Executes secondary competitive move effects (hazards, screens, hazard clearing, Substitute, Confusion, Leech Seed, Taunt).
 * @param input Combatants, side effects, volatile states, stages, weather, and damage dealt.
 * @return Descriptive log messages generated by competitive effects.
 */
export function applyCompetitiveMoveEffect(input: {
  move: PokemonBattleMove;
  attacker: { name: string; hp: number; maxHp: number; ability?: string };
  defender: { name: string; hp: number; maxHp: number; types: string[]; ability?: string };
  attackerSide: PokemonSideEffects;
  defenderSide: PokemonSideEffects;
  attackerVolatile: PokemonVolatileState;
  defenderVolatile: PokemonVolatileState;
  defenderStages: PokemonStatStages;
  weather: PokemonWeather;
  damageDealt: number;
}): string[] {
  const eff = COMPETITIVE_MOVE_EFFECTS[input.move.name];
  if (!eff) return [];
  const logs: string[] = [];

  if (eff.setHazard === 'stealth-rock') {
    if (!input.defenderSide.stealthRock) {
      input.defenderSide.stealthRock = true;
      logs.push(`🪨 Đá nhọn Stealth Rock được rải sang sân ${input.defender.name.toUpperCase()}!`);
    } else {
      logs.push('🪨 Stealth Rock đã có sẵn trên sân đối thủ.');
    }
  } else if (eff.setHazard === 'spikes') {
    if (input.defenderSide.spikesLayers < 3) {
      input.defenderSide.spikesLayers += 1;
      logs.push(`📌 Bẫy chông Spikes (tầng ${input.defenderSide.spikesLayers}/3) đã đặt lên sân đối thủ!`);
    } else {
      logs.push('📌 Spikes đã đạt tối đa 3 tầng.');
    }
  } else if (eff.setHazard === 'toxic-spikes') {
    if (input.defenderSide.toxicSpikesLayers < 2) {
      input.defenderSide.toxicSpikesLayers += 1;
      logs.push(`☠ Toxic Spikes (tầng ${input.defenderSide.toxicSpikesLayers}/2) đã đặt lên sân đối thủ!`);
    } else {
      logs.push('☠ Toxic Spikes đã đạt tối đa 2 tầng.');
    }
  } else if (eff.setHazard === 'sticky-web') {
    if (!input.defenderSide.stickyWeb) {
      input.defenderSide.stickyWeb = true;
      logs.push('🕸 Mạng nhện Sticky Web đã giăng lên sân đối thủ!');
    } else {
      logs.push('🕸 Sticky Web đã có sẵn trên sân đối thủ.');
    }
  }

  if (eff.clearSideHazards && input.damageDealt > 0) {
    const hadAny =
      input.attackerSide.stealthRock ||
      input.attackerSide.spikesLayers > 0 ||
      input.attackerSide.toxicSpikesLayers > 0 ||
      input.attackerSide.stickyWeb ||
      input.attackerVolatile.leechSeeded;
    input.attackerSide.stealthRock = false;
    input.attackerSide.spikesLayers = 0;
    input.attackerSide.toxicSpikesLayers = 0;
    input.attackerSide.stickyWeb = false;
    input.attackerVolatile.leechSeeded = false;
    if (hadAny) {
      logs.push(`🌪 ${input.attacker.name.toUpperCase()} thổi bay toàn bộ bẫy & Leech Seed bên sân mình!`);
    }
  }

  if (eff.defogClear) {
    for (const s of [input.attackerSide, input.defenderSide]) {
      s.stealthRock = false;
      s.spikesLayers = 0;
      s.toxicSpikesLayers = 0;
      s.stickyWeb = false;
    }
    input.defenderSide.reflectTurns = 0;
    input.defenderSide.lightScreenTurns = 0;
    input.defenderSide.auroraVeilTurns = 0;
    logs.push(`💨 ${input.attacker.name.toUpperCase()} dùng Defog xóa sạch bẫy 2 bên & màn chắn đối thủ!`);
  }

  if (eff.setScreen === 'reflect') {
    input.attackerSide.reflectTurns = 5;
    logs.push('🛡 Dựng màn chắn Reflect (giảm 50% sát thương Vật lý trong 5 lượt)!');
  } else if (eff.setScreen === 'light-screen') {
    input.attackerSide.lightScreenTurns = 5;
    logs.push('✨ Dựng màn chắn Light Screen (giảm 50% sát thương Đặc biệt trong 5 lượt)!');
  } else if (eff.setScreen === 'aurora-veil') {
    input.attackerSide.auroraVeilTurns = 5;
    const snowNote = input.weather === 'snow' ? ' (cộng hưởng Snow)' : '';
    logs.push(`❄ Dựng màn chắn Aurora Veil (giảm 50% mọi sát thương trong 5 lượt)${snowNote}!`);
  }

  if (eff.breakScreens && input.damageDealt > 0) {
    const broke =
      input.defenderSide.reflectTurns > 0 ||
      input.defenderSide.lightScreenTurns > 0 ||
      input.defenderSide.auroraVeilTurns > 0;
    if (broke) {
      input.defenderSide.reflectTurns = 0;
      input.defenderSide.lightScreenTurns = 0;
      input.defenderSide.auroraVeilTurns = 0;
      logs.push(`💥 ${input.move.name} phá vỡ toàn bộ màn chắn (Screen) bên đối thủ!`);
    }
  }

  if (eff.createSubstitute) {
    const cost = Math.max(1, Math.floor(input.attacker.maxHp * 0.25));
    if (input.attackerVolatile.substituteHp > 0) {
      logs.push(`🎎 ${input.attacker.name.toUpperCase()} đã có sẵn hình nhân Substitute!`);
    } else if (input.attacker.hp <= cost) {
      logs.push(`⚠ ${input.attacker.name.toUpperCase()} không đủ HP để tạo Substitute!`);
    } else {
      input.attacker.hp -= cost;
      input.attackerVolatile.substituteHp = cost;
      logs.push(`🎎 ${input.attacker.name.toUpperCase()} hy sinh -${cost} HP tạo hình nhân Substitute!`);
    }
  }

  const bypassSub = input.attacker.ability === 'infiltrator';
  const subBlocked = input.defenderVolatile.substituteHp > 0 && !bypassSub;

  if (eff.setLeechSeed && input.defender.hp > 0) {
    if (subBlocked) {
      logs.push('🎎 Hình nhân Substitute chặn đứng Leech Seed!');
    } else if (input.defender.types.includes('grass')) {
      logs.push(`🌿 ${input.defender.name.toUpperCase()} (hệ Grass) miễn nhiễm Leech Seed!`);
    } else if (!input.defenderVolatile.leechSeeded) {
      input.defenderVolatile.leechSeeded = true;
      logs.push(`🌱 Hạt giống hút máu Leech Seed bám vào ${input.defender.name.toUpperCase()}!`);
    }
  }

  if (eff.inflictConfusion && input.defender.hp > 0) {
    if (subBlocked) {
      logs.push('🎎 Hình nhân Substitute chặn đứng hiệu ứng Confusion!');
    } else if (input.defender.ability === 'own-tempo') {
      logs.push(`${input.defender.name.toUpperCase()} [Own Tempo] miễn nhiễm Confusion!`);
    } else {
      if (eff.confuseAtkBoost) {
        input.defenderStages.atk = Math.max(-6, Math.min(6, input.defenderStages.atk + eff.confuseAtkBoost));
        logs.push(`📈 ${input.defender.name.toUpperCase()} được tăng +${eff.confuseAtkBoost} ATK từ ${input.move.name}!`);
      }
      if (input.defenderVolatile.confusedTurns <= 0) {
        input.defenderVolatile.confusedTurns = 3;
        logs.push(`🌀 ${input.defender.name.toUpperCase()} bị rối loạn (Confusion)!`);
      }
    }
  }

  if (eff.inflictTaunt && input.defender.hp > 0) {
    if (subBlocked) {
      logs.push('🎎 Hình nhân Substitute chặn đứng Taunt!');
    } else if (input.defender.ability === 'oblivious' || input.defender.ability === 'aroma-veil') {
      logs.push(`${input.defender.name.toUpperCase()} miễn nhiễm Taunt!`);
    } else {
      input.defenderVolatile.tauntTurns = 3;
      logs.push(`🤬 ${input.defender.name.toUpperCase()} dính Taunt (cấm chiêu Status trong 3 lượt)!`);
    }
  }

  return logs;
}

/**
 * @brief Resolves incoming attack damage against a defender, absorbing damage into Substitute when present.
 * @param params Defender, defender volatile state, attacker ability, raw damage, and Focus Sash trigger flag.
 * @return Outcome flags (`absorbedBySubstitute`, `subBroken`) and emitted combat log lines.
 */
export function applyDamageWithSubstitute(params: {
  defender: { name: string; hp: number };
  defenderVolatile: PokemonVolatileState;
  attackerAbility?: string;
  damage: number;
  focusSashTriggered?: boolean;
}): { absorbedBySubstitute: boolean; subBroken: boolean; logs: string[] } {
  const logs: string[] = [];
  if (params.damage <= 0) {
    return { absorbedBySubstitute: false, subBroken: false, logs };
  }
  const bypassSub = params.attackerAbility === 'infiltrator';
  if (params.defenderVolatile.substituteHp > 0 && !bypassSub) {
    params.defenderVolatile.substituteHp = Math.max(0, params.defenderVolatile.substituteHp - params.damage);
    const subBroken = params.defenderVolatile.substituteHp === 0;
    logs.push(
      subBroken
        ? `🎎 Hình nhân Substitute của ${params.defender.name.toUpperCase()} hứng ${params.damage} dmg và đã vỡ!`
        : `🎎 Hình nhân Substitute của ${params.defender.name.toUpperCase()} hứng ${params.damage} dmg (còn ${params.defenderVolatile.substituteHp} HP)!`,
    );
    return { absorbedBySubstitute: true, subBroken, logs };
  }
  params.defender.hp = Math.max(0, params.defender.hp - params.damage);
  if (params.focusSashTriggered) {
    params.defenderVolatile.focusSashUsed = true;
    logs.push(`🎗 ${params.defender.name.toUpperCase()} bám trụ còn 1 HP nhờ Focus Sash!`);
  }
  return { absorbedBySubstitute: false, subBroken: false, logs };
}

/**
 * @brief Daily reward cap for Offline Async PvP Mirror Arena victories (strictly 0 ELO change).
 */
export const MAX_DAILY_MIRROR_REWARDS = 5;

/**
 * @brief Minimum online Ranked PvP matches required within a season month to claim tier rewards.
 */
export const MIN_PVP_SEASON_GAMES = 3;

/**
 * @brief Computes the Vietnam-local (`UTC+7`) Ranked PvP Season month key `YYYY-MM` and remaining duration until reset.
 * @param nowMs Epoch timestamp in milliseconds.
 * @return `{ seasonKey, seasonEndsInMs }` object.
 */
export function getVnSeasonMonthInfo(nowMs: number = Date.now()): {
  seasonKey: string;
  seasonEndsInMs: number;
} {
  const vnOffsetMs = 7 * 60 * 60_000;
  const vn = new Date(nowMs + vnOffsetMs);
  const year = vn.getUTCFullYear();
  const monthIdx = vn.getUTCMonth();
  const seasonKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
  const nextMonthStartUtcMs = Date.UTC(year, monthIdx + 1, 1, 0, 0, 0) - vnOffsetMs;
  return {
    seasonKey,
    seasonEndsInMs: Math.max(0, nextMonthStartUtcMs - nowMs),
  };
}

/**
 * @brief Resolves the monthly Ranked PvP Season reward package corresponding to a player's season peak ELO.
 * @param peakElo Peak or current online PvP ELO score.
 * @return Structured reward summary `{ tier, yen, bp, itemKey, itemQty, itemName }`.
 */
export function getPvpSeasonRewardBundle(peakElo = 1000): {
  tier: string;
  yen: number;
  bp: number;
  itemKey: string;
  itemQty: number;
  itemName: string;
} {
  if (peakElo >= 1800) {
    return {
      tier: 'Master',
      yen: 250_000,
      bp: 80,
      itemKey: 'gold-bottle-cap',
      itemQty: 1,
      itemName: 'Gold Bottle Cap',
    };
  }
  if (peakElo >= 1600) {
    return {
      tier: 'Diamond',
      yen: 140_000,
      bp: 50,
      itemKey: 'masterBall',
      itemQty: 1,
      itemName: 'Master Ball',
    };
  }
  if (peakElo >= 1400) {
    return {
      tier: 'Platinum',
      yen: 80_000,
      bp: 35,
      itemKey: 'tera-prism',
      itemQty: 1,
      itemName: 'Tera Prism',
    };
  }
  if (peakElo >= 1200) {
    return {
      tier: 'Gold',
      yen: 45_000,
      bp: 20,
      itemKey: 'bottle-cap',
      itemQty: 1,
      itemName: 'Bottle Cap',
    };
  }
  if (peakElo >= 1050) {
    return {
      tier: 'Silver',
      yen: 25_000,
      bp: 12,
      itemKey: 'ultra-ball',
      itemQty: 5,
      itemName: 'Ultra Ball',
    };
  }
  return {
    tier: 'Bronze',
    yen: 15_000,
    bp: 8,
    itemKey: 'rare-candy',
    itemQty: 3,
    itemName: 'Rare Candy',
  };
}
