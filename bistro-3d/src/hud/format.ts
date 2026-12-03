import type { MarketPriceStatus } from '@averoverse-market';
import { MARKET_FLOOR_STREAK_THRESHOLD } from '@averoverse-market';

/**
 * @file bistro-3d/src/hud/format.ts
 * @brief Formatting helpers for VND currency and Market wax-stamp colors.
 */

export function formatVnd(vnd: number): string {
  return `${Math.round(vnd).toLocaleString('en-US')} đ`;
}

export function formatVndNumber(vnd: number): string {
  return Math.round(vnd).toLocaleString('en-US');
}

export function formatVndCompact(vnd: number): string {
  const abs = Math.abs(vnd);
  const sign = vnd < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 100_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return `${sign}${Math.round(abs).toLocaleString('en-US')}`;
}

const SPECIAL_INGREDIENT_NAMES: Record<string, string> = {
  jasmine_flower: 'Hoa Nhài',
  orchid_flower: 'Hoa Lan',
  lotus_flower: 'Hoa Sen',
  rose_flower: 'Hoa Hồng',
  lavender_flower: 'Oải Hương',
  sunflower: 'Hướng Dương',
  raw_honey: 'Mật Ong Rừng',
  fruit_honey: 'Mật Ong Hoa Quả',
  royal_jelly: 'Sữa Ong Chúa',
  beeswax: 'Sáp Ong',
};

export function resolveIngredientLabel(itemId: string, marketName?: string): string {
  if (marketName && marketName.trim().length > 0) return marketName;
  if (SPECIAL_INGREDIENT_NAMES[itemId]) return SPECIAL_INGREDIENT_NAMES[itemId];
  return itemId
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export function getMarketStatusBadge(
  status: MarketPriceStatus,
  floorStreak: number,
): { label: string; colorVar: string } {
  switch (status) {
    case 'deep_crash':
      return { label: `Rớt sâu (${floorStreak}c)`, colorVar: 'var(--wax)' };
    case 'floor_warning':
      return {
        label: `Kẹt sàn (${floorStreak}/${MARKET_FLOOR_STREAK_THRESHOLD}c)`,
        colorVar: 'var(--gold-deep)',
      };
    case 'oversupply':
      return { label: 'Dư cung', colorVar: 'var(--gold-deep)' };
    case 'scarcity':
      return { label: 'Khan hiếm', colorVar: 'var(--herb)' };
    default:
      return { label: 'Ổn định', colorVar: 'var(--ink-muted)' };
  }
}
