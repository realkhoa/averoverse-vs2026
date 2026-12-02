/**
 * @file src/utils/__tests__/stealthMode.test.ts
 * @brief Unit and component SSR tests verifying Normal vs ASCII Stealth UI behavior, icon suppression, ASCII charts, and media gating.
 */

import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Star } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import {
  buildStealthAsciiBar,
  StealthMediaGate,
  UiDivider,
  UiIcon,
  UiProgressBar,
  UiStatusDot,
} from '../../components/StealthPrimitives';
import { SolutionExplorer } from '../../components/SolutionExplorer';
import { buildCropAsciiTag, CropIcon } from '../../garden/CropIcon';
import { PokemonAsciiAvatar } from '../../pokemon/PokemonAsciiAvatar';
import { buildPokemonEffectBadges, PokemonEffectBadgeBar } from '../../pokemon/PokemonEffectBadges';
import { StockChart } from '../../stock/StockChart';
import {
  buildAsciiLineOrCandleGrid,
  buildAsciiSignedBarRows,
  buildAsciiVolumeRows,
  sampleAsciiSeries,
} from '../stealthChart';
import { formatTextForUiMode, STEALTH_SYMBOL_MAP, StealthText } from '../stealthText';
import { resolveInitialUiMode, UiModeProvider } from '../uiMode';

const EMOJI_AND_SYMBOL_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}★☆→←↑↓≥≤∞█░]/u;

describe('Stealth Mode foundation & formatting', () => {
  it('resolves UI mode priority cleanly from query string -> storage -> default normal', () => {
    expect(resolveInitialUiMode('stealth', 'normal')).toBe('stealth');
    expect(resolveInitialUiMode('normal', 'stealth')).toBe('normal');
    expect(resolveInitialUiMode(null, 'stealth')).toBe('stealth');
    expect(resolveInitialUiMode('invalid', 'stealth')).toBe('stealth');
    expect(resolveInitialUiMode(undefined, undefined)).toBe('normal');
  });

  it('keeps strings intact in normal mode and eliminates emojis/icons in stealth mode', () => {
    const richSample = '💎 ★ Pokémon 🌸 🌼 🐝 🍯 👍 ❤️ 😂 ↑↓ ≥10 ≤20 ∞ |███░░|';
    expect(formatTextForUiMode(richSample, 'normal')).toBe(richSample);

    const ascii = formatTextForUiMode(richSample, 'stealth');
    expect(ascii).not.toMatch(EMOJI_AND_SYMBOL_RE);
    expect(ascii).toContain('[TERA]');
    expect(ascii).toContain('[FLW]');
    expect(ascii).toContain('(*)');
    expect(ascii).toContain('[BEE]');
    expect(ascii).toContain('###..');
    expect(ascii).toContain('INF');

    for (const key of Object.keys(STEALTH_SYMBOL_MAP)) {
      const converted = formatTextForUiMode(`item ${key} ok`, 'stealth');
      expect(converted).not.toMatch(EMOJI_AND_SYMBOL_RE);
    }
  });

  it('builds compact 3-char crop ASCII tags cleanly', () => {
    expect(buildCropAsciiTag('tomato')).toBe('[TOM]');
    expect(buildCropAsciiTag('green_bean')).toBe('[GBE]');
    expect(buildCropAsciiTag('sweet_bell_pepper')).toBe('[SBP]');
  });

  it('renders monospace ASCII progress bars and downsampled ASCII chart grids', () => {
    expect(buildStealthAsciiBar(50, 100, 10)).toBe('[#####.....]');

    const series = Array.from({ length: 40 }, (_, i) => ({
      open: 20 + i * 0.2,
      high: 21 + i * 0.2,
      low: 19 + i * 0.2,
      value: 20.5 + i * 0.2,
      volume: (i + 1) * 1000,
    }));
    const sampled = sampleAsciiSeries(series, 16);
    expect(sampled.length).toBe(16);
    expect(sampled[sampled.length - 1]).toEqual(series[series.length - 1]);

    const grid = buildAsciiLineOrCandleGrid({
      rows: 8,
      colStride: 2,
      connectLine: true,
      upperBand: sampled.map((s) => s.high),
      lowerBand: sampled.map((s) => s.low),
      referenceValues: [21.5, 20.5],
      points: sampled.map((s) => ({ value: s.value })),
    });
    const volRows = buildAsciiVolumeRows(sampled.map((s) => s.volume), 2, 1);
    const imbRows = buildAsciiSignedBarRows([-10, 0, 15, -5], 1, 1);

    expect(grid).toHaveLength(8);
    expect(grid.join('\n')).toMatch(/[\/\\\-]/);
    expect(grid.join('\n')).toContain("'");
    expect(grid.join('\n')).toContain(',');
    expect(volRows).toHaveLength(2);
    expect(imbRows).toHaveLength(3);
    expect(grid.join('\n')).not.toMatch(EMOJI_AND_SYMBOL_RE);
    expect(imbRows.join('\n')).toContain('^');
    expect(imbRows.join('\n')).toContain('v');
  });
});

describe('Stealth Mode React component rendering', () => {
  it('suppresses lucide SVG icons and renders ASCII fallback inside UiModeProvider stealth mode', () => {
    const normalHtml = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'normal',
        children: createElement(UiIcon, { icon: Star, ascii: '[*]', className: 'h-4 w-4' }),
      }),
    );
    expect(normalHtml).toContain('<svg');

    const stealthWithAscii = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'stealth',
        children: createElement(UiIcon, { icon: Star, ascii: '[*]', className: 'h-4 w-4' }),
      }),
    );
    expect(stealthWithAscii).not.toContain('<svg');
    expect(stealthWithAscii).toContain('[*]');

    const stealthDecorative = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'stealth',
        children: createElement(UiIcon, { icon: Star, decorative: true, ascii: '[*]' }),
      }),
    );
    expect(stealthDecorative).toBe('');
  });

  it('replaces CropIcon images/SVGs and gates preview media behind StealthMediaGate', () => {
    const normalCrop = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'normal',
        children: createElement(CropIcon, { cropId: 'tomato', iconUrl: 'https://example.com/tomato.png' }),
      }),
    );
    expect(normalCrop).toContain('<img');

    const stealthCrop = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'stealth',
        children: createElement(CropIcon, { cropId: 'tomato', iconUrl: 'https://example.com/tomato.png' }),
      }),
    );
    expect(stealthCrop).not.toContain('<img');
    expect(stealthCrop).not.toContain('<svg');
    expect(stealthCrop).toContain('[TOM]');

    const stealthGate = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'stealth',
        children: createElement(StealthMediaGate, {
          label: 'Attachment screenshot',
          children: createElement('img', { src: 'https://example.com/shot.png', alt: 'shot' }),
        }),
      }),
    );
    expect(stealthGate).not.toContain('<img');
    expect(stealthGate).toContain('[MEDIA HIDDEN IN STEALTH: Attachment screenshot | CLICK TO PEEK]');
  });

  it('renders ASCII chart instead of SVG in StockChart and ASCII text/badges in Stealth Mode', () => {
    const candles = [
      { time: '09:15', open: 100, high: 105, low: 98, close: 103, volume: 12000 },
      { time: '09:30', open: 103, high: 107, low: 101, close: 102, volume: 18000 },
      { time: '09:45', open: 102, high: 108, low: 102, close: 106, volume: 22000 },
    ];
    const normalChart = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'normal',
        children: createElement(StockChart, {
          symbol: 'FPT',
          candles,
          timeframe: '15m',
          onChangeTimeframe: () => {},
        }),
      }),
    );
    expect(normalChart).toContain('<svg');

    const stealthChart = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'stealth',
        children: createElement(StockChart, {
          symbol: 'FPT',
          candles,
          timeframe: '15m',
          onChangeTimeframe: () => {},
        }),
      }),
    );
    expect(stealthChart).not.toContain('<svg');
    expect(stealthChart).toContain('<pre');
    expect(stealthChart).toContain('VOL');

    const stealthPokemon = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'stealth',
        children: createElement(
          Fragment,
          null,
          createElement(PokemonAsciiAvatar, {
            dexId: 25,
            name: 'pikachu',
            ascii: 'PIKA_ASCII',
            isShiny: true,
          }),
          createElement(StealthText, { text: '🔥 ★ 💎' }),
          createElement(PokemonEffectBadgeBar, {
            badges: buildPokemonEffectBadges({
              dexId: 25,
              name: 'pikachu',
              status: 'paralysis',
              isMega: true,
            }),
          }),
        ),
      }),
    );
    expect(stealthPokemon).not.toContain('<img');
    expect(stealthPokemon).not.toContain('<svg');
    expect(stealthPokemon).not.toMatch(EMOJI_AND_SYMBOL_RE);
    expect(stealthPokemon).toContain('[FIR] * [TERA]');
  });

  it('converts custom dividers, progress bars, status dots, and multi-depth tree lines to ASCII in Stealth Mode', () => {
    const normalCustom = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'normal',
        children: createElement(
          Fragment,
          null,
          createElement(UiDivider, { orientation: 'vertical' }),
          createElement(UiDivider, { orientation: 'horizontal' }),
          createElement(UiProgressBar, { value: 50, max: 100 }),
          createElement(UiStatusDot, { active: true, tone: 'success' }),
        ),
      }),
    );
    expect(normalCustom).toContain('<progress');
    expect(normalCustom).toContain('rounded-full');

    const stealthCustom = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'stealth',
        children: createElement(
          Fragment,
          null,
          createElement(UiDivider, { orientation: 'vertical' }),
          createElement(UiDivider, { orientation: 'horizontal' }),
          createElement(UiProgressBar, { value: 50, max: 100, width: 10 }),
          createElement(UiStatusDot, { active: true, tone: 'success' }),
          createElement(UiStatusDot, { active: false, tone: 'success' }),
        ),
      }),
    );
    expect(stealthCustom).not.toContain('<progress');
    expect(stealthCustom).toContain('|');
    expect(stealthCustom).toContain('----');
    expect(stealthCustom).toContain('[#####.....]');
    expect(stealthCustom).toContain('50%');
    expect(stealthCustom).toContain('>*<');
    expect(stealthCustom).toContain('>o<');

    const treeHtml = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'stealth',
        children: createElement(SolutionExplorer, {
          root: {
            id: 'sln-averoverse',
            name: 'AveroVerse.sln',
            kind: 'solution',
            path: '/',
            properties: {},
            children: [
              {
                id: 'proj-web',
                name: 'src',
                kind: 'project',
                path: '/src',
                properties: {},
                children: [
                  {
                    id: 'file-a',
                    name: 'App.tsx',
                    kind: 'file',
                    path: '/src/App.tsx',
                    language: 'typescript',
                    properties: {},
                  },
                ],
              },
              {
                id: 'proj-worker',
                name: 'worker',
                kind: 'project',
                path: '/worker',
                properties: {},
              },
            ],
          },
          selectedNodeId: null,
          onSelectNode: () => {},
          onOpenFile: () => {},
          onRefresh: () => {},
        }),
      }),
    );
    expect(treeHtml).toContain('|--');
    expect(treeHtml).toContain('|  `--');
    expect(treeHtml).toContain('`--');
  });
});
