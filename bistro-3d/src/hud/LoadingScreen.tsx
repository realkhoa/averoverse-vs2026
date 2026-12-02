import { useState } from 'react';
import { DEFAULT_API_BASE_URL } from '../sdk/config';
import { useBistroStore } from '../store/useBistroStore';

/**
 * @file bistro-3d/src/hud/LoadingScreen.tsx
 * @brief Minimal full-screen loading bar showing current sync/preload step above the bar.
 */

interface LoadingScreenProps {
  fadingOut?: boolean;
}

const LOCAL_WORKER_URL = 'http://127.0.0.1:8787';

export function LoadingScreen({ fadingOut = false }: LoadingScreenProps) {
  const uiTheme = useBistroStore((s) => s.uiTheme);
  const bootPhase = useBistroStore((s) => s.bootPhase);
  const bootProgress = useBistroStore((s) => s.bootProgress);
  const bootStepLabel = useBistroStore((s) => s.bootStepLabel);
  const bootError = useBistroStore((s) => s.bootError);
  const canvasReady = useBistroStore((s) => s.canvasReady);
  const apiBaseUrl = useBistroStore((s) => s.apiBaseUrl);
  const runBootSequence = useBistroStore((s) => s.runBootSequence);
  const signOut = useBistroStore((s) => s.signOut);
  const updateApiBaseUrl = useBistroStore((s) => s.updateApiBaseUrl);

  const [serverInput, setServerInput] = useState(apiBaseUrl);
  const [switchingServer, setSwitchingServer] = useState(false);

  const handleApplyServer = async (targetUrl: string) => {
    setSwitchingServer(true);
    try {
      await updateApiBaseUrl(targetUrl);
      setServerInput(useBistroStore.getState().apiBaseUrl);
    } finally {
      setSwitchingServer(false);
    }
  };

  const displayPct = Math.max(4, Math.min(100, bootProgress));
  const statusText =
    bootPhase === 'ready' && !canvasReady
      ? 'Đang khởi tạo khung cảnh 3D...'
      : bootStepLabel;

  return (
    <div
      className={`theme-${uiTheme} fixed inset-0 z-50 flex items-center justify-center p-6 transition-opacity duration-300 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{ background: 'var(--scene-backdrop)' }}
    >
      <div className="w-full max-w-sm space-y-2.5">
        {bootPhase === 'error' ? (
          <div className="folio-shell rounded-2xl p-1.5">
            <div className="folio-page rounded-xl p-4 space-y-3 text-center">
              <div className="text-xs font-bold" style={{ color: 'var(--wax)' }}>
                {bootError ?? 'Không thể đồng bộ dữ liệu từ server.'}
              </div>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void runBootSequence()}
                  className="game-btn rounded-xl border-2 px-3.5 py-1.5 text-xs font-extrabold text-white"
                  style={{ background: 'var(--herb)', borderColor: 'var(--wood-border)' }}
                >
                  Thử lại
                </button>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="game-btn rounded-xl border px-3 py-1.5 text-xs font-bold"
                  style={{
                    background: 'var(--paper-card)',
                    color: 'var(--ink-main)',
                    borderColor: 'var(--paper-line)',
                  }}
                >
                  Đổi tài khoản
                </button>
              </div>
              <div
                className="border-t pt-2.5 space-y-1.5 text-left"
                style={{ borderColor: 'var(--paper-line)' }}
              >
                <div className="text-[10px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                  Backend Worker URL
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={serverInput}
                    onChange={(e) => setServerInput(e.target.value)}
                    placeholder={DEFAULT_API_BASE_URL}
                    className="flex-1 min-w-0 rounded-lg border bg-white px-2 py-1 font-num text-[11px] text-[#261811] focus:outline-none"
                    style={{ borderColor: 'var(--paper-line)' }}
                  />
                  <button
                    type="button"
                    disabled={switchingServer}
                    onClick={() => void handleApplyServer(serverInput)}
                    className="game-btn shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold disabled:opacity-50"
                    style={{
                      background: 'var(--gold)',
                      color: 'var(--gold-text)',
                      borderColor: 'var(--wood-border)',
                    }}
                  >
                    Áp dụng
                  </button>
                </div>
                <button
                  type="button"
                  disabled={switchingServer}
                  onClick={() =>
                    void handleApplyServer(
                      apiBaseUrl !== LOCAL_WORKER_URL ? LOCAL_WORKER_URL : DEFAULT_API_BASE_URL,
                    )
                  }
                  className="text-[10px] font-bold underline disabled:opacity-50"
                  style={{ color: 'var(--ceramic)' }}
                >
                  {apiBaseUrl !== LOCAL_WORKER_URL
                    ? 'Dùng Worker local (127.0.0.1:8787)'
                    : 'Dùng mặc định (avero.khoav4.com)'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#f7ebd4]">
              <span className="truncate">{statusText}</span>
              <span className="font-num shrink-0 text-[#ffd369]">{displayPct}%</span>
            </div>
            <div
              className="h-3 w-full overflow-hidden rounded-full border-2 p-0.5"
              style={{
                background: 'var(--wood-dark)',
                borderColor: 'var(--hud-pill-border)',
              }}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${displayPct}%`,
                  background: 'linear-gradient(90deg, var(--gold-deep), var(--gold))',
                }}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
