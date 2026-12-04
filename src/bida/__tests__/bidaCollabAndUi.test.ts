/**
 * @file src/bida/__tests__/bidaCollabAndUi.test.ts
 * @brief React SSR component & WebSocket URL builder tests for BidaPool, BidaLibre, and Collab UI bindings.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildBidaWebSocketUrl } from '../../services/workerApi';
import { UiModeProvider } from '../../utils/uiMode';
import { BidaLibre } from '../BidaLibre';
import { BidaPool } from '../BidaPool';
import { computeBidaAnimFrameIndex } from '../BidaWorkspace';

describe('Bida UI & Collab URL client integration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds WebSocket URLs targeting /api/bida/ws with room, mode, collab, and guest parameters', () => {
    vi.stubGlobal('window', {
      location: { protocol: 'https:', host: 'avero.khoav4.com' },
      dispatchEvent: () => true,
    });
    const wsUrl = buildBidaWebSocketUrl('room99', 'bida-test-1', 'libre', 'pvp');
    expect(wsUrl).toBe('wss://avero.khoav4.com/api/bida/ws?room=ROOM99&mode=libre&collab=pvp&guestId=bida-test-1');
  });

  it('renders both BidaPool and BidaLibre cleanly in SSR for Normal and Stealth UI modes', () => {
    const poolHtml = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'normal',
        children: createElement(BidaPool, { currentUser: null }),
      }),
    );
    expect(poolHtml).toContain('BIDA // ASCII TERMINAL');
    expect(poolHtml).toContain('[8-BALL POOL / LO]');
    expect(poolHtml).toContain('[1: P1 GAN BI]');
    expect(poolHtml).toContain('[2: P2 CAST TAIL]');
    expect(poolHtml).toContain('GIU LUC 1-100 (SPACE)');

    const libreStealthHtml = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'stealth',
        children: createElement(BidaLibre, { currentUser: null }),
      }),
    );
    expect(libreStealthHtml).toContain('[CAROM LIBRE / PHANG]');
    expect(libreStealthHtml).toContain('Target: 15 pts');
    expect(libreStealthHtml).not.toContain('<svg');
  });

  it('never produces negative or out-of-bounds animation frame indices when rAF timestamps lag behind performance.now()', () => {
    expect(computeBidaAnimFrameIndex(-12.5, 45, 33.333)).toBe(0);
    expect(computeBidaAnimFrameIndex(-0.001, 45, 33.333)).toBe(0);
    expect(computeBidaAnimFrameIndex(Number.NaN, 45, 33.333)).toBe(0);
    expect(computeBidaAnimFrameIndex(0, 45, 33.333)).toBe(0);
    expect(computeBidaAnimFrameIndex(100, 45, 33.333)).toBe(3);
    expect(computeBidaAnimFrameIndex(50_000, 45, 33.333)).toBe(44);
    expect(computeBidaAnimFrameIndex(50, 0, 33.333)).toBe(0);
  });
});
