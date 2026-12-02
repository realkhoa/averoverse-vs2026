/**
 * @file src/utils/stealthText.ts
 * @brief Deterministic Unicode-emoji and graphical-symbol adapter converting rich UI text into pure ASCII in Stealth Mode.
 * @details Applied strictly at render time so authoritative Cloudflare D1 and localStorage payloads remain unmodified.
 */

import { createElement, Fragment } from 'react';
import { useUiMode, type UiMode } from './uiMode';

/**
 * @brief Dictionary mapping graphical Unicode symbols and emojis used across AveroVerse modules to monospace ASCII tags.
 */
export const STEALTH_SYMBOL_MAP: Readonly<Record<string, string>> = {
  // Navigation, Shell, Pokémon Combat & Progress UI
  '💎': '[TERA]',
  '⚡': '[!]',
  '🔒': '[LOCK]',
  '🔓': '[OPEN]',
  '★': '*',
  '☆': '.',
  '🧬': '[DNA]',
  '📦': '[BOX]',
  '🎞': '[CNV]',
  '💬': '[MSG]',
  '📊': '[STK]',
  '🌐': '[WEB]',
  '🌱': '[PLT]',
  '🌸': '[FLW]',
  '🍽': '[BST]',
  '📈': '[UP]',
  '📉': '[DN]',
  '📖': '[DOC]',
  '🏅': '[RNK]',
  '🏆': '[TRP]',
  '🎁': '[GIFT]',
  '🤖': '[AI]',
  '🐉': '[RAID]',
  '☀': '[DAY]',
  '🗓': '[WK]',
  '🗼': '[TWR]',
  '✓': '[OK]',
  '✅': '[OK]',
  '❌': '[X]',
  '✖': '[X]',
  '⚠': '[WARN]',
  '💰': '[$]',
  '🤝': '[TRD]',
  '🎲': '[RND]',
  '🔮': '[ORB]',
  '✨': '[FX]',
  '🪄': '[FX]',
  '🛡': '[DEF]',
  '🪨': '[RCK]',
  '📌': '[PIN]',
  '☠': '[PSN]',
  '☣': '[TOX]',
  '🕸': '[WEB]',
  '💧': '[H2O]',
  '💦': '[H2O]',
  '🔥': '[FIR]',
  '❄': '[ICE]',
  '💥': '[HIT]',
  '💉': '[HP+]',
  '🍓': '[BRY]',
  '🍒': '[BRY]',
  '🌀': '[CNF]',
  '🤬': '[TNT]',
  '✏': '[EDT]',
  '🪪': '[ID]',
  '🔍': '[SRC]',
  '🔔': '[ALR]',
  '🔊': '[SND]',
  '🔇': '[MUTE]',
  '🎮': '[APP]',
  '🛒': '[SHP]',
  '⚔': '[VS]',
  '👑': '[VIP]',
  '🎉': '[GG]',
  '🎊': '[GG]',
  '🔄': '[SYNC]',
  '↩': '[RET]',
  '⏭': '[>>]',
  '⏸': '[||]',
  '▶': '[>]',
  '🧪': '[LAB]',
  '🧫': '[LAB]',
  '🐣': '[EGG]',
  '🥚': '[EGG]',
  '🐾': '[PKM]',
  '🪙': '[C]',
  '🧾': '[LOG]',
  '🚀': '[GPU]',
  '⚙': '[CFG]',
  '🏥': '[MED]',
  '🎒': '[BAG]',
  '🏪': '[MRT]',
  '🧭': '[NAV]',
  '🌾': '[FRM]',
  '🎯': '[AIM]',
  '🌙': '[NGT]',
  '🌧': '[RN]',
  '💨': '[SPD]',
  '🪵': '[WOD]',
  '🎫': '[TKT]',
  '📡': '[RDR]',
  '🐢': '[SLW]',
  '📋': '[QST]',
  '🥇': '[#1]',
  '🥈': '[#2]',
  '🥉': '[#3]',
  '💀': '[KO]',
  '🏜': '[SND]',
  '🌿': '[GRS]',
  '🌫': '[MST]',
  '✦': '*',
  '🍡': '[MCH]',
  '🫐': '[BRY]',
  '🎎': '[SUB]',
  '⭐': '*',
  '🐝': '[BEE]',
  '🍯': '[HNY]',
  '👍': '[+1]',
  '❤️': '<3',
  '❤': '<3',
  '👀': '[LOOK]',
  '😂': ':D',
  '🧀': '[CHS]',
  '🎬': '[VID]',
  '🖼': '[IMG]',
  '🎵': '[AUD]',
  '🚄': '[FST]',
  '🧵': '[THR]',
  // Flowers
  '🌼': '(*)',
  '🌻': '(O)',
  '🌹': '@>-',
  '🪷': '\\_/',
  '🪻': 'iii',
  '🌺': '{*}',
  '🌷': '<*>',
  '💐': '{**}',
  // Typographic arrows & UI bullets -> ASCII
  '→': '->',
  '←': '<-',
  '↑': '^',
  '↓': 'v',
  '»': '>>',
  '«': '<<',
  '½': '1/2',
  '—': '-',
  '–': '-',
  '⇄': '<->',
  '↔': '<->',
  '×': 'x',
  '▲': '^',
  '▼': 'v',
  '▾': 'v',
  '▸': '>',
  '►': '>',
  '•': '-',
  '·': '|',
  '°': 'deg',
  '○': 'o',
  '●': '*',
  '█': '#',
  '░': '.',
  '↻': '[~]',
  '⏱': '[T]',
  '📤': '[OUT]',
  '⚖': '[CMP]',
  '💯': '[100]',
  '🗑': '[DEL]',
  '💤': '[SLP]',
  '≥': '>=',
  '≤': '<=',
  '∞': 'INF',
};

const STRIP_VARIATION_RE = /[\uFE0E\uFE0F\u200D]/g;
const ASTRAL_EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;

/**
 * @brief Converts text containing emojis or rich typographic symbols to ASCII when `mode === 'stealth'`.
 * @param text Raw UI string, label, or log line.
 * @param mode Active `UiMode` (`'normal'` or `'stealth'`).
 * @return Original string when `mode === 'normal'`, or clean ASCII string when `mode === 'stealth'`.
 */
export function formatTextForUiMode(text: string, mode: UiMode): string {
  if (mode !== 'stealth' || !text) return text;
  let out = text.replace(STRIP_VARIATION_RE, '');
  for (const [sym, replacement] of Object.entries(STEALTH_SYMBOL_MAP)) {
    if (out.includes(sym)) {
      out = out.split(sym).join(replacement);
    }
  }
  out = out.replace(ASTRAL_EMOJI_RE, '[*]');
  return out.replace(/ {2,}/g, ' ').trim();
}

/**
 * @brief Hook returning a memo-friendly formatter bound to the current `UiMode`.
 * @return Function `(text: string) => string` transforming text only in Stealth Mode.
 */
export function useStealthFormatter(): (text: string) => string {
  const { uiMode } = useUiMode();
  return (text: string) => formatTextForUiMode(text, uiMode);
}

/**
 * @brief Renders text safely formatted for the active `UiMode` (Normal vs ASCII Stealth).
 * @param props `{ text }` input string.
 * @return Formatted string child fragment.
 */
export function StealthText({ text }: { readonly text: string }) {
  const { uiMode } = useUiMode();
  return createElement(Fragment, null, formatTextForUiMode(text, uiMode));
}
