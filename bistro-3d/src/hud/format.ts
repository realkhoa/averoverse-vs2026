import type { MarketPriceStatus } from '@averoverse-market';
import { MARKET_FLOOR_STREAK_THRESHOLD } from '@averoverse-market';

/**
 * @file bistro-3d/src/hud/format.ts
 * @brief Formatting helpers for VND currency and Market wax-stamp colors.
 */

export function formatVnd(vnd: number): string {
  return `${Math.round(vnd).toLocaleString('en-US')} đ`;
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
