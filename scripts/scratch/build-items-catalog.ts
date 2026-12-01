/**
 * @file scripts/scratch/build-items-catalog.ts
 * @brief Compiles all playable items from `itemsStatic.json` and all 68 berries from `berriesStatic.json`
 *        into `src/pokemon/itemsCatalogStatic.json` with pre-parsed combat, healing, catch, vitamin,
 *        evolution, held-item, and shop metadata.
 */

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import itemsRaw from '../../src/pokemon/itemsStatic.json';
import berriesRaw from '../../src/pokemon/berriesStatic.json';

interface RawItem {
  id: number;
  n: string;
  c: string;
  cost: number;
  d: string;
}

interface RawBerry {
  id: number;
  n: string;
  gt: number;
  mh: number;
  sz: number;
  ngp: number;
  ngt: string;
}

export type CatalogItemKind =
  | 'ball'
  | 'medicine'
  | 'berry'
  | 'vitamin'
  | 'stone'
  | 'held'
  | 'loot';

export interface CompiledItemRecord {
  key: string;
  name: string;
  category: string;
  kind: CatalogItemKind;
  description: string;
  buyYen: number;
  sellYen: number;
  catchMult?: number;
  healHp?: number;
  restorePp?: number;
  reviveHalf?: boolean;
  reviveFull?: boolean;
  levelUp?: boolean;
  expGrant?: number;
  vitaminStat?: 'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe' | 'pp';
  stoneTypes?: string[];
  heldBoostType?: string;
  heldCategory?: 'physical' | 'special' | 'all' | 'leftovers';
  heldMult?: number;
  berryGrowthMs?: number;
  berryBaseYield?: number;
}

const SKIP_CATEGORIES = new Set([
  'all-machines',
  'unused',
  'plot-advancement',
  'event-items',
  'all-mail',
  'data-cards',
  'picnic',
  'sandwich-ingredients',
  'curry-ingredients',
  'tm-materials',
  'dynamax-crystals',
  'apricorn-box',
  'baking-only',
  'mulch',
]);

const STONE_TYPE_MAP: Record<string, string[]> = {
  'fire-stone': ['fire'],
  'water-stone': ['water'],
  'thunder-stone': ['electric'],
  'leaf-stone': ['grass', 'bug'],
  'moon-stone': ['dark', 'normal', 'poison'],
  'sun-stone': ['psychic', 'grass', 'fire'],
  'shiny-stone': ['fairy', 'flying'],
  'dusk-stone': ['ghost', 'dark'],
  'dawn-stone': ['ice', 'fighting', 'psychic'],
  'ice-stone': ['ice'],
  'metal-coat': ['steel'],
  'dragon-scale': ['dragon'],
  'electirizer': ['electric'],
  'magmarizer': ['fire'],
  'prism-scale': ['water'],
  'reaper-cloth': ['ghost'],
  'kings-rock': ['water', 'psychic', 'rock'],
  'deep-sea-tooth': ['water'],
  'deep-sea-scale': ['water'],
  'up-grade': ['normal'],
  'dubious-disc': ['normal'],
  'protector': ['rock', 'ground'],
  'razor-claw': ['dark', 'ice'],
  'razor-fang': ['ground', 'flying'],
  'oval-stone': ['normal'],
  'whipped-dream': ['fairy'],
  'sachet': ['fairy'],
  'linking-cord': ['ghost', 'rock', 'fighting', 'psychic'],
};

const TYPE_ITEM_MAP: Record<string, string> = {
  charcoal: 'fire',
  'flame-plate': 'fire',
  'mystic-water': 'water',
  'splash-plate': 'water',
  magnet: 'electric',
  'zap-plate': 'electric',
  'miracle-seed': 'grass',
  'meadow-plate': 'grass',
  'never-melt-ice': 'ice',
  'icicle-plate': 'ice',
  'black-belt': 'fighting',
  'fist-plate': 'fighting',
  'poison-barb': 'poison',
  'toxic-plate': 'poison',
  'soft-sand': 'ground',
  'earth-plate': 'ground',
  'sharp-beak': 'flying',
  'sky-plate': 'flying',
  'twisted-spoon': 'psychic',
  'mind-plate': 'psychic',
  'silver-powder': 'bug',
  'insect-plate': 'bug',
  'hard-stone': 'rock',
  'stone-plate': 'rock',
  'spell-tag': 'ghost',
  'spooky-plate': 'ghost',
  'dragon-fang': 'dragon',
  'draco-plate': 'dragon',
  'black-glasses': 'dark',
  'dread-plate': 'dark',
  'metal-coat': 'steel',
  'iron-plate': 'steel',
  'silk-scarf': 'normal',
  'pixie-plate': 'fairy',
  'fairy-feather': 'fairy',
};

/**
 * @brief Formats a kebab-case identifier into Title Case.
 * @param raw Kebab-case name.
 * @return Title Case string.
 */
function formatTitle(raw: string): string {
  return raw
    .split('-')
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

/**
 * @brief Builds `src/pokemon/itemsCatalogStatic.json` from `itemsStatic.json` and `berriesStatic.json`.
 */
function main(): void {
  const items = itemsRaw as RawItem[];
  const berries = berriesRaw as RawBerry[];
  const out: Record<string, CompiledItemRecord> = {};

  // 1. Compile all 68 Berries
  for (const b of berries) {
    const key = `${b.n}-berry`;
    const durationMs = Math.max(45_000, Math.min(180_000, (b.gt || 3) * 20_000));
    const baseYield = Math.max(2, Math.min(4, Math.floor((b.mh || 4) / 2)));
    const healHp = b.n === 'sitrus' ? 35 : b.n === 'oran' ? 15 : b.n === 'enigma' ? 45 : 15;
    const restorePp = b.n === 'leppa' ? 10 : undefined;
    const sellYen = b.n === 'sitrus' ? 180 : b.n === 'leppa' ? 200 : b.n === 'pinap' ? 250 : 100 + Math.min(200, b.ngp || 60);
    out[key] = {
      key,
      name: `${formatTitle(b.n)} Berry`,
      category: 'berry',
      kind: 'berry',
      description: restorePp
        ? `Berry trồng được (${Math.round(durationMs / 1000)}s). Hồi +${restorePp} PP các chiêu hoặc bán lấy ${sellYen} ¥.`
        : `Berry trồng được (${Math.round(durationMs / 1000)}s). Hồi +${healHp} HP hoặc bán lấy ${sellYen} ¥.`,
      buyYen: sellYen * 3,
      sellYen,
      healHp: restorePp ? undefined : healHp,
      restorePp,
      berryGrowthMs: durationMs,
      berryBaseYield: baseYield,
    };
  }

  // 2. Compile playable items from itemsStatic.json
  for (const it of items) {
    if (SKIP_CATEGORIES.has(it.c)) continue;
    const key = it.n;
    if (out[key]) continue; // Berries already handled

    const desc = (it.d || '').replace(/\s+/g, ' ').trim();
    const baseCost = it.cost > 0 ? it.cost : 1_000;

    if (it.c === 'standard-balls' || it.c === 'special-balls' || it.c === 'apricorn-balls') {
      let catchMult = 1.5;
      let buyYen = Math.max(200, baseCost);
      if (key === 'master-ball') {
        catchMult = 255;
        buyYen = 0; // Not sold in PokéMart!
      } else if (key === 'poke-ball') {
        catchMult = 1.0;
        buyYen = 200;
      } else if (key === 'great-ball') {
        catchMult = 1.5;
        buyYen = 600;
      } else if (key === 'ultra-ball') {
        catchMult = 2.0;
        buyYen = 1_200;
      } else if (key === 'quick-ball' || key === 'beast-ball') {
        catchMult = key === 'beast-ball' ? 3.5 : 3.0;
        buyYen = key === 'beast-ball' ? 5_000 : 2_000;
      } else if (key === 'dusk-ball' || key === 'timer-ball' || it.c === 'apricorn-balls') {
        catchMult = 2.5;
        buyYen = 1_800;
      } else {
        catchMult = 1.8;
        buyYen = 1_000;
      }
      out[key] = {
        key,
        name: formatTitle(key),
        category: it.c,
        kind: 'ball',
        description: desc || `PokéBall với hệ số bắt ${catchMult}x.`,
        buyYen,
        sellYen: buyYen > 0 ? Math.floor(buyYen * 0.4) : 0,
        catchMult,
      };
      continue;
    }

    if (it.c === 'healing' || it.c === 'status-cures' || it.c === 'revival' || it.c === 'pp-recovery' || it.c === 'medicine' || it.c === 'picky-healing') {
      let healHp: number | undefined;
      let restorePp: number | undefined;
      let reviveHalf: boolean | undefined;
      let reviveFull: boolean | undefined;
      if (key === 'max-revive' || key === 'revival-herb') reviveFull = true;
      else if (key === 'revive' || it.c === 'revival') reviveHalf = true;
      else if (key === 'max-elixir' || key === 'max-ether') restorePp = 99;
      else if (it.c === 'pp-recovery') restorePp = 10;
      else if (key === 'max-potion' || key === 'full-restore') healHp = 9999;
      else if (key === 'hyper-potion') healHp = 120;
      else if (key === 'super-potion') healHp = 60;
      else if (key === 'moomoo-milk') healHp = 100;
      else if (key === 'lemonade') healHp = 70;
      else if (key === 'soda-pop') healHp = 50;
      else healHp = 25;

      const buyYen = reviveFull
        ? 4_000
        : reviveHalf
          ? 1_200
          : restorePp
            ? 2_500
            : healHp && healHp >= 9999
              ? 3_000
              : healHp && healHp >= 120
                ? 1_500
                : healHp && healHp >= 60
                  ? 700
                  : 300;
      out[key] = {
        key,
        name: formatTitle(key),
        category: it.c,
        kind: 'medicine',
        description: desc || 'Vật phẩm hồi phục cho Pokémon.',
        buyYen,
        sellYen: Math.floor(buyYen * 0.45),
        healHp,
        restorePp,
        reviveHalf,
        reviveFull,
      };
      continue;
    }

    if (it.c === 'vitamins' || it.c === 'species-candies' || it.c === 'nature-mints') {
      let levelUp: boolean | undefined;
      let expGrant: number | undefined;
      let vitaminStat: CompiledItemRecord['vitaminStat'];
      if (key === 'rare-candy') levelUp = true;
      else if (key === 'exp-candy-xs') expGrant = 100;
      else if (key === 'exp-candy-s') expGrant = 300;
      else if (key === 'exp-candy-m') expGrant = 1_000;
      else if (key === 'exp-candy-l') expGrant = 3_000;
      else if (key === 'exp-candy-xl') expGrant = 10_000;
      else if (key === 'hp-up' || key === 'health-feather') vitaminStat = 'hp';
      else if (key === 'protein' || key === 'muscle-feather') vitaminStat = 'atk';
      else if (key === 'iron' || key === 'resist-feather') vitaminStat = 'def';
      else if (key === 'calcium' || key === 'genius-feather') vitaminStat = 'spa';
      else if (key === 'zinc' || key === 'clever-feather') vitaminStat = 'spd';
      else if (key === 'carbos' || key === 'swift-feather') vitaminStat = 'spe';
      else if (key === 'pp-up' || key === 'pp-max') vitaminStat = 'pp';
      else expGrant = 250;

      const buyYen = levelUp
        ? 15_000
        : expGrant
          ? Math.max(1_000, expGrant * 2)
          : vitaminStat
            ? 8_000
            : 3_000;
      out[key] = {
        key,
        name: formatTitle(key),
        category: it.c,
        kind: 'vitamin',
        description: desc || 'Tăng cường sức mạnh & EXP cho Pokémon.',
        buyYen,
        sellYen: Math.min(3_000, Math.floor(buyYen * 0.2)),
        levelUp,
        expGrant,
        vitaminStat,
      };
      continue;
    }

    if (it.c === 'evolution') {
      const stoneTypes = STONE_TYPE_MAP[key] ?? ['normal', 'water', 'fire', 'electric', 'grass', 'fairy', 'dark', 'ghost'];
      const isSpecial = key.includes('shiny') || key.includes('dusk') || key.includes('dawn') || key.includes('ice');
      const buyYen = isSpecial ? 28_000 : 25_000;
      out[key] = {
        key,
        name: formatTitle(key),
        category: it.c,
        kind: 'stone',
        description: desc || `Đá/Vật phẩm tiến hóa hệ ${stoneTypes.join('/').toUpperCase()} (+25% chỉ số gốc).`,
        buyYen,
        sellYen: 1_250,
        stoneTypes,
      };
      continue;
    }

    if (
      it.c === 'held-items' ||
      it.c === 'choice' ||
      it.c === 'type-enhancement' ||
      it.c === 'plates' ||
      it.c === 'jewels' ||
      it.c === 'scarves' ||
      it.c === 'mega-stones' ||
      it.c === 'z-crystals' ||
      it.c === 'tera-shard' ||
      it.c === 'memories' ||
      it.c === 'species-specific'
    ) {
      const heldBoostType = TYPE_ITEM_MAP[key];
      let heldCategory: CompiledItemRecord['heldCategory'] = 'all';
      let heldMult = 1.15;
      if (key === 'choice-band' || key === 'muscle-band') {
        heldCategory = 'physical';
        heldMult = key === 'choice-band' ? 1.35 : 1.15;
      } else if (key === 'choice-specs' || key === 'wise-glasses') {
        heldCategory = 'special';
        heldMult = key === 'choice-specs' ? 1.35 : 1.15;
      } else if (key === 'life-orb') {
        heldCategory = 'all';
        heldMult = 1.3;
      } else if (key === 'leftovers' || key === 'shell-bell') {
        heldCategory = 'leftovers';
        heldMult = 1.0;
      } else if (heldBoostType) {
        heldCategory = 'all';
        heldMult = 1.2;
      }
      const buyYen = heldMult >= 1.3 ? 35_000 : 18_000;
      out[key] = {
        key,
        name: formatTitle(key),
        category: it.c,
        kind: 'held',
        description: desc || 'Trang bị cho Pokémon để tăng sức mạnh trong trận đấu.',
        buyYen,
        sellYen: Math.floor(buyYen * 0.2),
        heldBoostType,
        heldCategory,
        heldMult,
      };
      continue;
    }

    if (it.c === 'loot' || it.c === 'collectibles' || it.c === 'dex-completion' || it.c === 'spelunking' || it.c === 'flutes') {
      const sellYen = key === 'big-nugget' ? 5_000 : key === 'comet-shard' ? 4_000 : key === 'nugget' ? 1_500 : key === 'stardust' ? 800 : Math.max(300, Math.min(3_000, Math.floor(baseCost / 2)));
      out[key] = {
        key,
        name: formatTitle(key),
        category: it.c,
        kind: 'loot',
        description: desc || `Chiến lợi phẩm giá trị, bán được ${sellYen.toLocaleString('en-US')} ¥.`,
        buyYen: 0,
        sellYen,
      };
    }
  }

  const list = Object.values(out);
  const outPath = resolve('src/pokemon/itemsCatalogStatic.json');
  writeFileSync(outPath, JSON.stringify(list), 'utf8');
  console.log(`Generated ${list.length} playable items & berries -> ${outPath}`);
}

main();
