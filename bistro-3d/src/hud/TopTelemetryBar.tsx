import {
  computeRestaurantRoiDashboard,
  getRestaurantAmbienceOverview,
  getRestaurantState,
  RUSH_HOUR_WINDOW_MS,
} from '@averoverse-restaurant';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  LogOut,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Server,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useBistroStore } from '../store/useBistroStore';
import { formatVnd } from './format';

/**
 * @file bistro-3d/src/hud/TopTelemetryBar.tsx
 * @brief Corner-anchored Game HUD (Level Crest + Coin Wallet + Star Seal top-left; Cycle Dial + System Popover top-right).
 */

export function TopTelemetryBar() {
  const gardenState = useBistroStore((s) => s.gardenState);
  const visitingOwner = useBistroStore((s) => s.visitingOwner);
  const visitingState = useBistroStore((s) => s.visitingState);
  const exitVisit = useBistroStore((s) => s.exitVisit);
  const world = useBistroStore((s) => s.world);
  const nextCycleAtMs = useBistroStore((s) => s.nextCycleAtMs);
  const catalog = useBistroStore((s) => s.catalog);
  const marketByItem = useBistroStore((s) => s.marketByItem);
  const connectionStatus = useBistroStore((s) => s.connectionStatus);
  const running = useBistroStore((s) => s.running);
  const setRunning = useBistroStore((s) => s.setRunning);
  const cozyMode = useBistroStore((s) => s.cozyMode);
  const setCozyMode = useBistroStore((s) => s.setCozyMode);
  const uiTheme = useBistroStore((s) => s.uiTheme);
  const setUiTheme = useBistroStore((s) => s.setUiTheme);
  const user = useBistroStore((s) => s.user);
  const setAuthModalOpen = useBistroStore((s) => s.setAuthModalOpen);
  const setActiveDrawer = useBistroStore((s) => s.setActiveDrawer);
  const resetCameraView = useBistroStore((s) => s.resetCameraView);
  const musicMuted = useBistroStore((s) => s.musicMuted);
  const musicVolume = useBistroStore((s) => s.musicVolume);
  const toggleMusicMuted = useBistroStore((s) => s.toggleMusicMuted);
  const setMusicVolume = useBistroStore((s) => s.setMusicVolume);
  const sfxMuted = useBistroStore((s) => s.sfxMuted);
  const toggleSfxMuted = useBistroStore((s) => s.toggleSfxMuted);
  const signOut = useBistroStore((s) => s.signOut);
  const refreshFromServer = useBistroStore((s) => s.refreshFromServer);
  const dispatchRestaurantAction = useBistroStore((s) => s.dispatchRestaurantAction);
  const enterBuildMode = useBistroStore((s) => s.enterBuildMode);
  const buildMode = useBistroStore((s) => s.buildMode);

  const [countdown, setCountdown] = useState('12:00');
  const [isRushHour, setIsRushHour] = useState(false);
  const [sysOpen, setSysOpen] = useState(false);
  const [statusPopoverOpen, setStatusPopoverOpen] = useState(false);
  const sysRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sysOpen) return;
    const onDown = (e: PointerEvent) => {
      if (sysRef.current && !sysRef.current.contains(e.target as Node)) {
        setSysOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [sysOpen]);

  useEffect(() => {
    const rushWindow = catalog?.rushHourWindowMs ?? RUSH_HOUR_WINDOW_MS;
    const tick = () => {
      const rem = Math.max(0, nextCycleAtMs - Date.now());
      const mins = Math.floor(rem / 60000);
      const secs = Math.floor((rem % 60000) / 1000);
      setCountdown(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
      setIsRushHour(rem > 0 && rem <= rushWindow);
      if (rem <= 0) {
        void refreshFromServer();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [nextCycleAtMs, catalog?.rushHourWindowMs, refreshFromServer]);

  const activeState = visitingState ?? gardenState;
  const restaurant = useMemo(
    () => getRestaurantState(activeState.restaurant),
    [activeState.restaurant],
  );
  const overview = useMemo(() => getRestaurantAmbienceOverview(restaurant), [restaurant]);
  const isOpen = restaurant.operatingStatus !== 'CLOSED';
  const xpRequired = Math.max(120, restaurant.level * 120);
  const xpPct = Math.min(100, Math.round((restaurant.xp / xpRequired) * 100));

  const lossCount = useMemo(() => {
    const prices: Record<string, number> = {};
    for (const [id, snap] of Object.entries(marketByItem)) {
      prices[id] = snap.buyPriceVnd;
    }
    return computeRestaurantRoiDashboard(restaurant, prices).lossMenuDishes.length;
  }, [restaurant, marketByItem]);

  if (cozyMode) {
    return (
      <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex justify-end p-3 safe-top">
        <button
          type="button"
          onClick={() => setCozyMode(false)}
          className="pointer-events-auto game-btn flex items-center gap-1.5 rounded-2xl border-2 px-3 py-1.5 text-xs font-bold"
          style={{
            background: 'var(--hud-pill-bg)',
            color: 'var(--hud-pill-text)',
            borderColor: 'var(--gold)',
          }}
        >
          <Camera className="h-3.5 w-3.5" style={{ color: 'var(--gold)' }} />
          <span>Hiện HUD (H)</span>
        </button>
      </div>
    );
  }

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col gap-2 p-2.5 sm:p-3.5 safe-top">
      <div className="flex items-start justify-between gap-2">
        {/* TOP-LEFT CORNER: Level Crest + Wallet + Rating Seal */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Level Crest */}
          <button
            type="button"
            onClick={() => setActiveDrawer('roi')}
            className="game-btn flex items-center gap-2 rounded-2xl border-2 px-2.5 py-1.5"
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: 'var(--hud-pill-border)',
            }}
            title={`Bistro Level ${restaurant.level} (${restaurant.xp}/${xpRequired} XP)`}
          >
            <span
              className="flex h-7 w-7 items-center justify-center rounded-full border-2 font-display text-xs font-extrabold"
              style={{
                background: 'var(--gold)',
                color: 'var(--gold-text)',
                borderColor: 'var(--wood-border)',
              }}
            >
              {restaurant.level}
            </span>
            <div className="hidden sm:block text-left leading-tight">
              <div className="text-[10px] font-semibold opacity-80">Bistro Lv.{restaurant.level}</div>
              <div className="mt-0.5 h-1.5 w-14 overflow-hidden rounded-full bg-black/45">
                <div className="h-full rounded-full" style={{ width: `${xpPct}%`, background: 'var(--gold)' }} />
              </div>
            </div>
          </button>

          {/* Tactile Coin Wallet */}
          <button
            type="button"
            onClick={() => setActiveDrawer('roi')}
            className="game-btn flex items-center gap-1.5 rounded-2xl border-2 px-3 py-1.5"
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: 'var(--gold)',
            }}
            title="Mở Sổ Kế Toán & ROI"
          >
            <span
              className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-extrabold"
              style={{ background: 'var(--gold)', color: 'var(--gold-text)' }}
            >
              ₫
            </span>
            <span className="font-num text-xs sm:text-sm font-extrabold tracking-tight text-[#ffd369]">
              {formatVnd(activeState.balanceVnd)}
            </span>
          </button>

          {/* Star Rating Seal */}
          <button
            type="button"
            onClick={() => setActiveDrawer('social')}
            className="game-btn flex items-center gap-1 rounded-2xl border-2 px-2.5 py-1.5"
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: 'var(--hud-pill-border)',
            }}
            title="Mở Sổ Khách & Phố Ẩm Thực"
          >
            <Star className="h-3.5 w-3.5 fill-yellow-400 text-yellow-400" />
            <span className="font-num text-xs font-extrabold">{restaurant.rating.toFixed(2)}</span>
          </button>

          {/* Ambience Score Seal */}
          <button
            type="button"
            onClick={() => setActiveDrawer('roi')}
            className="hidden sm:flex game-btn items-center gap-1 rounded-2xl border-2 px-2.5 py-1.5"
            style={{
              background: 'var(--hud-pill-bg)',
              color: '#fcd34d',
              borderColor: 'var(--hud-pill-border)',
            }}
            title="Điểm Ambience nhà hàng"
          >
            <span className="text-xs leading-none">✨</span>
            <span className="font-num text-xs font-extrabold">{restaurant.ambienceScore ?? 22}</span>
          </button>

          {/* Service Streak Seal (shown at streak >= 2) */}
          {(restaurant.serviceStreak ?? 0) >= 2 && (
            <button
              type="button"
              onClick={() => setActiveDrawer('social')}
              className="hidden sm:flex game-btn items-center gap-1 rounded-2xl border-2 px-2.5 py-1.5"
              style={{
                background: 'var(--hud-pill-bg)',
                color: '#fb923c',
                borderColor: 'var(--gold)',
              }}
              title={`Chuỗi phục vụ ${restaurant.serviceStreak} lượt 4-5★ liên tiếp (Kỷ lục: ${restaurant.bestServiceStreak ?? restaurant.serviceStreak}) · +${Math.min(8, Math.floor((restaurant.serviceStreak ?? 0) / 5) * 2)}% tip`}
            >
              <span className="text-xs leading-none">🔥</span>
              <span className="font-num text-xs font-extrabold">{restaurant.serviceStreak}</span>
            </button>
          )}

          {/* OPEN / CLOSED Readiness Gate Pill */}
          {!visitingOwner && !buildMode && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setStatusPopoverOpen((v) => !v)}
                className="game-btn flex items-center gap-1.5 rounded-2xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold text-white"
                style={{
                  background: isOpen ? 'var(--herb)' : 'var(--wax)',
                  borderColor: 'var(--wood-border)',
                }}
                title="Kiểm tra Checklist Mở Cửa / Đóng Cửa"
              >
                <span>{isOpen ? '🟢 OPEN' : '🔴 CLOSED'}</span>
                {!isOpen && !overview.readiness.canOpen && (
                  <span className="rounded-full bg-black/30 px-1.5 font-num text-[9px]">
                    -{overview.readiness.hardMissingCount}
                  </span>
                )}
              </button>

              {statusPopoverOpen && (
                <div className="folio-shell absolute left-0 top-11 z-50 w-72 rounded-2xl p-1.5">
                  <div className="folio-page rounded-xl p-2.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between border-b pb-1" style={{ borderColor: 'var(--paper-line)' }}>
                      <span className="font-display font-extrabold">
                        {isOpen ? '🟢 Nhà hàng Đang Mở' : '🔴 Nhà hàng Đang Đóng'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setStatusPopoverOpen(false)}
                        className="text-[10px] opacity-60 hover:opacity-100"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="space-y-1 max-h-48 overflow-y-auto text-[11px]">
                      {overview.readiness.checks.map((chk) => (
                        <div key={chk.id} className="flex items-start gap-1.5">
                          <span>{chk.passed ? '✅' : chk.required ? '❌' : '⚠️'}</span>
                          <div>
                            <div className="font-bold">{chk.label}</div>
                            <div className="text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                              {chk.detail}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        disabled={!isOpen && !overview.readiness.canOpen}
                        onClick={() => {
                          setStatusPopoverOpen(false);
                          void dispatchRestaurantAction({
                            type: 'set_operating_status',
                            status: isOpen ? 'CLOSED' : 'OPEN',
                          });
                        }}
                        className="flex-1 rounded-xl border-2 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-40"
                        style={{
                          background: isOpen ? 'var(--wax)' : 'var(--herb)',
                          borderColor: 'var(--wood-border)',
                        }}
                      >
                        {isOpen ? 'Tạm Đóng Cửa' : 'Mở Cửa Quán'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStatusPopoverOpen(false);
                          enterBuildMode();
                        }}
                        className="rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold"
                        style={{
                          background: 'var(--gold)',
                          color: 'var(--gold-text)',
                          borderColor: 'var(--wood-border)',
                        }}
                      >
                        🏗️ Xây dựng
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {lossCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveDrawer('roi')}
              className="game-btn flex items-center gap-1 rounded-2xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold text-white"
              style={{
                background: 'var(--wax)',
                borderColor: 'var(--wood-border)',
              }}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Lỗ ({lossCount})</span>
            </button>
          )}
        </div>

        {/* TOP-RIGHT CORNER: Cycle Dial + System Menu Popover */}
        <div ref={sysRef} className="pointer-events-auto relative flex items-center gap-1.5 sm:gap-2">
          {/* Mechanical Cycle Dial */}
          <div
            className={`game-btn flex items-center gap-2 rounded-2xl border-2 px-3 py-1.5 ${
              isRushHour ? 'animate-pulse' : ''
            }`}
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: isRushHour ? 'var(--wax)' : 'var(--hud-pill-border)',
            }}
            title={`Chu kỳ máy chủ #${world.cycle} · ${world.season === 'rainy' ? 'Mùa Mưa' : 'Mùa Khô'}`}
          >
            <span className="text-sm leading-none">
              {isRushHour ? '🔥' : world.season === 'rainy' ? '🌧️' : '☀️'}
            </span>
            <div className="leading-tight">
              <div className="font-num text-[11px] font-bold">
                C#{world.cycle} · {countdown}
              </div>
              <div className="hidden sm:block text-[9px] opacity-75">
                {isRushHour ? 'RUSH HOUR' : world.season === 'rainy' ? 'Mùa Mưa' : 'Mùa Khô'}
              </div>
            </div>
            <span
              className={`h-2 w-2 rounded-full ${
                connectionStatus === 'live'
                  ? 'bg-emerald-400'
                  : connectionStatus === 'offline'
                    ? 'bg-red-400'
                    : 'bg-amber-400 animate-pulse'
              }`}
              title={`WebSocket: ${connectionStatus}`}
            />
          </div>

          {/* Account & System Menu Button */}
          <button
            type="button"
            onClick={() => setSysOpen((v) => !v)}
            className="game-btn flex items-center gap-1.5 rounded-2xl border-2 px-2.5 py-2 text-xs font-bold"
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: sysOpen ? 'var(--gold)' : 'var(--hud-pill-border)',
            }}
          >
            <span className="max-w-[84px] truncate font-display">@{user?.username ?? 'bistro'}</span>
            <ChevronDown className="h-3.5 w-3.5 opacity-80" />
          </button>

          {/* Compact System Popover */}
          {sysOpen && (
            <div className="folio-shell absolute right-0 top-12 z-50 w-64 rounded-2xl p-1.5">
              <div className="folio-page rounded-xl p-2.5 space-y-1.5 text-xs font-semibold">
                <div className="flex items-center justify-between border-b pb-1.5" style={{ borderColor: 'var(--paper-line)' }}>
                  <span className="font-display text-xs font-extrabold">⚙️ Điều khiển Quán</span>
                  <span className="font-num text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                    {connectionStatus === 'live' ? '● Live' : connectionStatus}
                  </span>
                </div>

                {!visitingOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setRunning(!running);
                      setSysOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-black/10"
                  >
                    <span className="flex items-center gap-2">
                      {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      <span>{running ? 'Tạm dừng mô phỏng' : 'Tiếp tục mô phỏng'}</span>
                    </span>
                    <kbd className="font-num text-[10px] opacity-60">Space</kbd>
                  </button>
                )}

                <div className="rounded-lg px-2 py-1.5 space-y-1.5" style={{ background: 'var(--paper-card)' }}>
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={toggleMusicMuted}
                      className="flex items-center gap-1.5"
                    >
                      {musicMuted ? <VolumeX className="h-3.5 w-3.5 opacity-60" /> : <Volume2 className="h-3.5 w-3.5" style={{ color: 'var(--gold-deep)' }} />}
                      <span>Nhạc nền</span>
                    </button>
                    <button
                      type="button"
                      onClick={toggleSfxMuted}
                      className="rounded px-1.5 py-0.5 text-[10px] font-bold border"
                      style={{
                        borderColor: 'var(--paper-line)',
                        color: sfxMuted ? 'var(--ink-muted)' : 'var(--herb)',
                      }}
                    >
                      SFX: {sfxMuted ? 'Tắt' : 'Bật'}
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.6}
                    step={0.05}
                    value={musicMuted ? 0 : musicVolume}
                    onChange={(e) => setMusicVolume(Number(e.target.value))}
                    className="w-full accent-amber-600 h-1.5"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    resetCameraView();
                    setSysOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-black/10"
                >
                  <span className="flex items-center gap-2">
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Đặt lại góc nhìn 3D</span>
                  </span>
                  <kbd className="font-num text-[10px] opacity-60">R</kbd>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCozyMode(true);
                    setSysOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-black/10"
                >
                  <span className="flex items-center gap-2">
                    <Camera className="h-3.5 w-3.5" />
                    <span>Chế độ ngắm 3D</span>
                  </span>
                  <kbd className="font-num text-[10px] opacity-60">H</kbd>
                </button>

                {/* Theme Switcher */}
                <button
                  type="button"
                  onClick={() => setUiTheme(uiTheme === 'brass' ? 'izakaya' : 'brass')}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-black/10"
                >
                  <span className="flex items-center gap-2">
                    <Palette className="h-3.5 w-3.5" />
                    <span>Giao diện</span>
                  </span>
                  <span className="text-[10px] font-bold" style={{ color: 'var(--ceramic)' }}>
                    {uiTheme === 'brass' ? 'La Carte' : 'Izakaya'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAuthModalOpen(true);
                    setSysOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-black/10"
                >
                  <span className="flex items-center gap-2">
                    <Server className="h-3.5 w-3.5" />
                    <span>Tài khoản & Máy chủ</span>
                  </span>
                </button>

                <div className="border-t pt-1" style={{ borderColor: 'var(--paper-line)' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setSysOpen(false);
                      void signOut();
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 font-extrabold hover:bg-black/10"
                    style={{ color: 'var(--wax)' }}
                  >
                    <span className="flex items-center gap-2">
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Đăng xuất</span>
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Visiting Neighbor Banner */}
      {visitingOwner && (
        <div className="pointer-events-auto mx-auto flex items-center gap-3 rounded-2xl border-2 px-3.5 py-1.5 text-xs font-semibold shadow-xl" style={{ background: 'var(--hud-pill-bg)', color: 'var(--hud-pill-text)', borderColor: 'var(--ceramic)' }}>
          <span>
            🏘️ Đang thăm quán 3D của <strong>{visitingOwner.displayName}</strong> (@{visitingOwner.username})
          </span>
          <button
            type="button"
            onClick={exitVisit}
            className="game-btn rounded-xl border-2 px-2.5 py-1 text-[11px] font-extrabold text-white"
            style={{ background: 'var(--ceramic)', borderColor: 'var(--wood-border)' }}
          >
            Về quán của tôi
          </button>
        </div>
      )}
    </header>
  );
}
