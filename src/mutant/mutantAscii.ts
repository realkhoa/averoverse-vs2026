/**
 * @file src/mutant/mutantAscii.ts
 * @brief Fixed-width pure ASCII box-drawing renderer for Mutant Garden plots, fruit trees, and progress bars.
 * @details Adapted from DynoFreeChat (MIT License, Copyright (c) 2026 Nguyen Ba Khoa).
 * Keeps every cell strictly inside a 10-character monospace frame (8 inner code points)
 * so 3x3 patches and 9x9 greenhouse grids align with exact grid fidelity.
 */

import {
  EFFECT_NAMES_VI,
  type HybridSeed,
  type PlotState,
  type TreeState,
} from './mutantCatalog';
import {
  effectById,
  itemNameVi,
  plotSynergyAt,
  plotView,
  resolvedTreeEffects,
  strongestEffect,
  treeById,
} from './mutantEngine';

/** @brief Total ASCII character width of one plot box including `+` borders. */
export const CELL_WIDTH = 10;

/** @brief Inner character width between the left and right `|` borders. */
export const CELL_INNER = CELL_WIDTH - 2;

/** @brief Result describing the 6 monospace ASCII lines of one cell plus color tone. */
export interface AsciiCellRender {
  /** @brief Six fixed-width 10-char strings representing rows 0..5 of the plot box. */
  readonly lines: readonly [string, string, string, string, string, string];
  /** @brief Semantic DaisyUI / terminal text tone class for highlighting status. */
  readonly toneClass: string;
}

/**
 * @brief Pads or truncates a string by Unicode code points so it fits exact ASCII column width.
 * @param value Raw label string.
 * @param width Target character column count (default {@link CELL_INNER}).
 * @return Centered/truncated fixed-width string of length `width`.
 */
export function fitAsciiText(value: string, width = CELL_INNER): string {
  const chars = Array.from(value);
  if (chars.length > width) {
    return `${chars.slice(0, Math.max(0, width - 1)).join('')}~`;
  }
  const pad = width - chars.length;
  const left = Math.floor(pad / 2);
  const right = pad - left;
  return `${' '.repeat(left)}${value}${' '.repeat(right)}`;
}

/**
 * @brief Formats millisecond durations into compact ASCII strings fitting an 8-column cell.
 * @param ms Remaining duration in milliseconds.
 * @return Compact duration label (e.g. `45s`, `02:14`, `1g05p`, `CHÍN`).
 */
export function formatAsciiDuration(ms: number): string {
  if (ms <= 0) return 'CHÍN';
  const totalSec = Math.ceil(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const totalMin = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (totalMin < 60) {
    return `${String(totalMin).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  const hours = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  return `${hours}h${String(remMin).padStart(2, '0')}m`;
}

/**
 * @brief Formats coin quantities cleanly with K / M / B / T suffixes for narrow ASCII columns.
 * @param amount Coin quantity.
 * @return Compact human-readable coin string.
 */
export function formatCompactCoins(amount: number): string {
  const n = Math.floor(amount);
  if (Math.abs(n) >= 1_000_000_000_000) return `${(n / 1_000_000_000_000).toFixed(2)}T`;
  if (Math.abs(n) >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString('en-US');
}

/**
 * @brief Builds a fixed-width top or bottom ASCII border segment embedding an optional label.
 * @param label Short tag centered inside dashes (e.g. slot index `01`, `🔒`).
 * @param borderChar Corner character (`+` normally, `#` for locked/special emphasis).
 * @return Exact 10-character horizontal border line.
 */
export function buildAsciiBorder(label = '', borderChar = '+'): string {
  if (!label) return `${borderChar}${'-'.repeat(CELL_INNER)}${borderChar}`;
  const clean = Array.from(label).slice(0, CELL_INNER);
  const dashCount = CELL_INNER - clean.length;
  const left = Math.floor(dashCount / 2);
  const right = dashCount - left;
  return `${borderChar}${'-'.repeat(left)}${clean.join('')}${'-'.repeat(right)}${borderChar}`;
}

/**
 * @brief Renders a fixed-width ASCII progress gauge `[=====>....]`.
 * @param ratio Completion progress clamped in `[0, 1]`.
 * @param innerWidth Number of interior bar slots.
 * @return Formatted ASCII progress bar string.
 */
export function renderAsciiProgressBar(ratio: number, innerWidth = 14): string {
  const clamped = Math.max(0, Math.min(1, ratio));
  const filled = Math.round(clamped * innerWidth);
  const empty = Math.max(0, innerWidth - filled);
  const head = filled > 0 && empty > 0 ? '>' : '';
  const eq = Math.max(0, filled - head.length);
  return `[${'='.repeat(eq)}${head}${'.'.repeat(empty)}]`;
}

/**
 * @brief Renders an empty or locked plot cell into a 6-line fixed-width ASCII box.
 * @param displaySlot One-based plot label shown in header border.
 * @param locked True if the parent 3x3 patch or greenhouse tier is not yet purchased.
 * @param greenhouse True if inside the 9x9 Greenhouse grid.
 * @return Fixed-width {@link AsciiCellRender}.
 */
export function renderEmptyCellAscii(
  displaySlot: number,
  locked: boolean,
  greenhouse = false,
): AsciiCellRender {
  const tag = `${greenhouse ? 'K' : ''}${String(displaySlot).padStart(2, '0')}`;
  if (locked) {
    return {
      lines: [
        buildAsciiBorder(tag, '#'),
        '|        |',
        `|${fitAsciiText('[KHÓA]')}|`,
        `|${fitAsciiText('---##---')}|`,
        '|        |',
        buildAsciiBorder('', '#'),
      ],
      toneClass: 'text-base-content/35',
    };
  }
  return {
    lines: [
      buildAsciiBorder(tag),
      '|        |',
      `|${fitAsciiText(greenhouse ? '[Kính]' : '[Trống]')}|`,
      `|${fitAsciiText('  ....  ')}|`,
      '|        |',
      buildAsciiBorder(),
    ],
    toneClass: greenhouse ? 'text-info/60' : 'text-base-content/55',
  };
}

/**
 * @brief Renders a planted crop plot inside either an outdoor 3x3 patch or 9x9 greenhouse into a 6-line ASCII box.
 * @param plots Flat array of crop slots for computing 3x3 / 9x9 patch synergies.
 * @param slot Zero-based slot index.
 * @param now Evaluation timestamp in milliseconds.
 * @param hybrids Optional player hybrids list.
 * @param greenhouse True when rendering Greenhouse plots.
 * @return Fixed-width {@link AsciiCellRender}.
 */
export function renderPlotCellAscii(
  plots: readonly (PlotState | null)[],
  slot: number,
  now: number,
  hybrids?: readonly HybridSeed[],
  greenhouse = false,
): AsciiCellRender {
  const plot = plots[slot] ?? null;
  if (plot === null) {
    return renderEmptyCellAscii(slot + 1, false, greenhouse);
  }

  const tagParts = [String(slot + 1).padStart(2, '0')];
  if (plot.favorite) tagParts.push('*');
  if (plot.fertilizer) tagParts.push('F');
  if (plot.spray) tagParts.push('S');
  const topLabel = tagParts.join('');

  if (plot.dead) {
    const shortName = itemNameVi(plot.seed, hybrids, true);
    return {
      lines: [
        buildAsciiBorder(topLabel),
        `|${fitAsciiText('X_X')}|`,
        `|${fitAsciiText(shortName)}|`,
        `|${fitAsciiText('[HÉO]')}|`,
        `|${fitAsciiText('NHỔ BỎ')}|`,
        buildAsciiBorder(),
      ],
      toneClass: 'text-error',
    };
  }

  const view = plotView(plot, now, hybrids, greenhouse);
  const glyph = view.seed.art[view.stage] ?? '.';
  const alertPrefix = plot.pest ? '!' : plot.diseasedAt !== undefined ? '%' : '';
  const glyphLine = alertPrefix ? `${alertPrefix}  ${glyph}  ${alertPrefix}` : glyph;

  const strongest = strongestEffect(view.effects.map((e) => e.id));
  let effText = 'Thường';
  if (strongest) {
    const count = view.effects.filter((e) => e.id === strongest.id).length;
    const total = view.effects.length;
    const mark = strongest.mark;
    if (total > count) {
      effText = `${mark}x${count}+${total - count}`;
    } else if (count > 1) {
      effText = `${mark}x${count} ${EFFECT_NAMES_VI[strongest.id]}`;
    } else {
      effText = `${mark} ${EFFECT_NAMES_VI[strongest.id]}`;
    }
  } else if (!plot.watered) {
    effText = 'Chưa tưới';
  }

  const timerText = !plot.watered
    ? '[TƯỚI!]'
    : view.ready
      ? `*CHÍN*`
      : formatAsciiDuration(view.remainingMs);

  const synergy = plotSynergyAt(plots, slot, greenhouse ? 9 : 3, hybrids);
  const synMarks = synergy.ids
    .map((id) => (id === 'trio' ? '3' : id === 'companion' ? 'C' : 'H'))
    .join('');
  const bottomBorder = buildAsciiBorder(synMarks ? `SYN:${synMarks}` : '');

  let toneClass = 'text-base-content';
  if (plot.pest || plot.diseasedAt !== undefined) toneClass = 'text-error';
  else if (!plot.watered) toneClass = 'text-warning';
  else if (view.ready) toneClass = 'text-success font-bold';
  else if (strongest && strongest.multiplier >= 5) toneClass = 'text-secondary';
  else if (view.progress >= 0.5) toneClass = 'text-info';

  return {
    lines: [
      buildAsciiBorder(topLabel),
      `|${fitAsciiText(glyphLine)}|`,
      `|${fitAsciiText(itemNameVi(plot.seed, hybrids, true))}|`,
      `|${fitAsciiText(effText)}|`,
      `|${fitAsciiText(timerText)}|`,
      bottomBorder,
    ],
    toneClass,
  };
}

/**
 * @brief Renders a perennial fruit tree slot into a 6-line fixed-width ASCII box.
 * @param tree Planted TreeState or null when empty.
 * @param slot Zero-based tree slot index.
 * @param now Current clock timestamp.
 * @return Fixed-width {@link AsciiCellRender}.
 */
export function renderTreeCellAscii(
  tree: TreeState | null,
  slot: number,
  now: number,
): AsciiCellRender {
  const tag = `T${String(slot + 1).padStart(2, '0')}`;
  if (!tree) {
    return {
      lines: [
        buildAsciiBorder(tag),
        '|        |',
        `|${fitAsciiText('[Cây trống]')}|`,
        `|${fitAsciiText('  (..)  ')}|`,
        '|        |',
        buildAsciiBorder(),
      ],
      toneClass: 'text-base-content/55',
    };
  }

  const topLabel = `${tag}${tree.favorite ? '*' : ''}${tree.fertilizer ? 'F' : ''}`;
  if (tree.dead) {
    return {
      lines: [
        buildAsciiBorder(topLabel),
        `|${fitAsciiText('X_X')}|`,
        `|${fitAsciiText(itemNameVi(tree.tree, undefined, true))}|`,
        `|${fitAsciiText('[HÉO]')}|`,
        `|${fitAsciiText('ĐỐN BỎ')}|`,
        buildAsciiBorder(),
      ],
      toneClass: 'text-error',
    };
  }

  const def = treeById(tree.tree);
  const total = Math.max(1, tree.readyAt - tree.plantedAt);
  const elapsed = Math.max(0, now - tree.plantedAt);
  const ready = tree.watered && now >= tree.readyAt;
  const progress = tree.watered ? Math.min(1, elapsed / total) : 0;
  const stage = ready ? 3 : tree.watered ? Math.min(2, Math.floor(progress * 3)) : 0;
  const glyph = def?.art[stage] ?? 'Y';
  const effects = resolvedTreeEffects(tree, now);
  const strongest = strongestEffect(effects);
  const effText = strongest
    ? `${strongest.mark} ${effectById(strongest.id) ? EFFECT_NAMES_VI[strongest.id] : strongest.id}`
    : !tree.watered
      ? 'Chưa tưới'
      : 'Thường';

  const timerText = !tree.watered
    ? '[TƯỚI!]'
    : ready
      ? '*HÁI QUẢ*'
      : formatAsciiDuration(Math.max(0, tree.readyAt - now));

  let toneClass = 'text-base-content';
  if (tree.pest) toneClass = 'text-error';
  else if (!tree.watered) toneClass = 'text-warning';
  else if (ready) toneClass = 'text-success font-bold';
  else if (strongest && strongest.multiplier >= 5) toneClass = 'text-secondary';

  return {
    lines: [
      buildAsciiBorder(topLabel),
      `|${fitAsciiText(tree.pest ? `! ${glyph} !` : glyph)}|`,
      `|${fitAsciiText(itemNameVi(tree.tree, undefined, true))}|`,
      `|${fitAsciiText(effText)}|`,
      `|${fitAsciiText(timerText)}|`,
      buildAsciiBorder(tree.harvests > 0 ? `H:${tree.harvests}` : ''),
    ],
    toneClass,
  };
}
