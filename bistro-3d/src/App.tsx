import { useEffect, useState } from 'react';
import { AuthModal } from './hud/AuthModal';
import { BottomDock } from './hud/BottomDock';
import { BuildModeHud } from './hud/BuildModeHud';
import { DrawerSheet } from './hud/DrawerSheet';
import { LoadingScreen } from './hud/LoadingScreen';
import { LoginScreen } from './hud/LoginScreen';
import { StationSlotPanel } from './hud/StationSlotPanel';
import { TableActionBar } from './hud/TableActionBar';
import { TopTelemetryBar } from './hud/TopTelemetryBar';
import { BistroCanvas } from './scene/BistroCanvas';
import { useBistroStore } from './store/useBistroStore';

/**
 * @file bistro-3d/src/App.tsx
 * @brief Auth-gated and Preload-gated root for Isometric Cozy 3D Bistro.
 *        Server sync + resource preload run on LoadingScreen before mounting the 3D Canvas & HUD.
 */

function AuthenticatedBistroShell() {
  const startGameSession = useBistroStore((s) => s.startGameSession);
  const uiTheme = useBistroStore((s) => s.uiTheme);

  useEffect(() => {
    const cleanup = startGameSession();
    return cleanup;
  }, [startGameSession]);

  return (
    <main className={`theme-${uiTheme} relative h-dvh w-screen overflow-hidden bg-[#1b120c]`}>
      <BistroCanvas />
      <TopTelemetryBar />
      <DrawerSheet />
      <TableActionBar />
      <StationSlotPanel />
      <BottomDock />
      <BuildModeHud />
      <AuthModal />
    </main>
  );
}

export function App() {
  const authChecked = useBistroStore((s) => s.authChecked);
  const user = useBistroStore((s) => s.user);
  const uiTheme = useBistroStore((s) => s.uiTheme);
  const bootPhase = useBistroStore((s) => s.bootPhase);
  const canvasReady = useBistroStore((s) => s.canvasReady);
  const initAuthSession = useBistroStore((s) => s.initAuthSession);
  const runBootSequence = useBistroStore((s) => s.runBootSequence);

  const [loadingDismissed, setLoadingDismissed] = useState(false);

  useEffect(() => {
    void initAuthSession();
  }, [initAuthSession]);

  useEffect(() => {
    if (!user) {
      setLoadingDismissed(false);
      return;
    }
    if (bootPhase === 'idle') {
      setLoadingDismissed(false);
      void runBootSequence();
    }
  }, [user, bootPhase, runBootSequence]);

  useEffect(() => {
    if (bootPhase !== 'ready' || !canvasReady) {
      setLoadingDismissed(false);
      return;
    }
    const timer = setTimeout(() => {
      setLoadingDismissed(true);
    }, 340);
    return () => clearTimeout(timer);
  }, [bootPhase, canvasReady]);

  if (!authChecked) {
    return (
      <main
        className={`theme-${uiTheme} flex h-dvh w-screen items-center justify-center`}
        style={{ background: 'var(--scene-backdrop)' }}
      >
        <div className="folio-shell rounded-2xl p-1.5">
          <div className="folio-page rounded-xl px-5 py-3 font-display text-xs font-extrabold">
            Đang kiểm tra phiên đăng nhập...
          </div>
        </div>
      </main>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const sceneMounted = bootPhase === 'ready';
  const showLoadingOverlay = !sceneMounted || !loadingDismissed;

  return (
    <>
      {sceneMounted && <AuthenticatedBistroShell />}
      {showLoadingOverlay && <LoadingScreen fadingOut={sceneMounted && canvasReady} />}
    </>
  );
}
