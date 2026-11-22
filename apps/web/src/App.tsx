import { lazy, Suspense, useEffect } from 'react';
import { useLobbySocket } from './net/useLobbySocket';
import { useConfigStore } from './state/config';
import { useSessionStore } from './state/session';
import { BootOverlay } from './ui/BootOverlay';
import { Hud } from './ui/Hud';

/**
 * The render layer is loaded lazily so the shell (HTML, CSS, HUD) paints before
 * the ~900 kB Three.js chunk arrives. On a phone over 4G that is the difference
 * between "the game opens" and "a blank screen for two seconds".
 */
const GameCanvas = lazy(async () => {
  const module = await import('./scene/GameCanvas');
  return { default: module.GameCanvas };
});

/**
 * Shell composition.
 *
 * Three layers, deliberately separate so none of them can grow into the others:
 *   1. the Three.js canvas — owns the render loop and nothing else;
 *   2. the HUD — DOM, React, accessible, no WebGL;
 *   3. the boot overlay — the only UI shown before a session exists.
 */
export function App() {
  const status = useSessionStore((state) => state.status);
  const ensureGuest = useSessionStore((state) => state.ensureGuest);
  const loadConfig = useConfigStore((state) => state.load);

  useEffect(() => {
    void loadConfig();
    void ensureGuest();
  }, [ensureGuest, loadConfig]);

  useLobbySocket();

  return (
    <div className="app-shell">
      <Suspense fallback={<div className="scene-layer" />}>
        <GameCanvas />
      </Suspense>
      <Hud />
      {status !== 'ready' ? <BootOverlay status={status} /> : null}
    </div>
  );
}
