import {
  countLossMenuDishes,
  getRestaurantAmbienceOverview,
  RUSH_HOUR_WINDOW_MS,
} from '@averoverse-restaurant';
import { computeBuildCommitPlan, getLayoutGridSize } from '@averoverse-spatial';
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
import {
  getBaselineOwnedAssets,
  selectActiveRestaurant,
  useBistroStore,
} from '../store/useBistroStore';
import {
  GRAPHICS_PRESET_LABELS,
  type FpsLimit,
  type GraphicsPreset,
} from '../platform/graphicsConfig';
import { formatVnd, formatVndCompact, formatVndNumber } from './format';

/**
 * @file bistro-3d/src/hud/TopTelemetryBar.tsx
 * @brief Corner-anchored Game HUD (Level Crest + Coin Wallet + Star Seal top-left; Cycle Dial + System Popover top-right).
 */

export function TopTelemetryBar() {
  const visitingOwner = useBistroStore((s) => s.visitingOwner);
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
  const draftLayout = useBistroStore((s) => s.draftLayout);
  const draftBaselineLayout = useBistroStore((s) => s.draftBaselineLayout);
  const draftPendingSales = useBistroStore((s) => s.draftPendingSales);
  const draftTargetExpansionLevel = useBistroStore((s) => s.draftTargetExpansionLevel);
  const graphicsSettings = useBistroStore((s) => s.graphicsSettings);
  const measuredFps = useBistroStore((s) => s.measuredFps);
  const setGraphicsPreset = useBistroStore((s) => s.setGraphicsPreset);
  const updateGraphicsSettings = useBistroStore((s) => s.updateGraphicsSettings);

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
    let lastRolloverTriggerAtMs = 0;
    const tick = () => {
      const rem = Math.max(0, nextCycleAtMs - Date.now());
      const mins = Math.floor(rem / 60000);
      const secs = Math.floor((rem % 60000) / 1000);
      setCountdown(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
      setIsRushHour(rem > 0 && rem <= rushWindow);
      if (rem <= 0 && Date.now() - lastRolloverTriggerAtMs >= 5_000) {
        lastRolloverTriggerAtMs = Date.now();
        void refreshFromServer();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [nextCycleAtMs, catalog?.rushHourWindowMs, refreshFromServer]);

  const restaurant = useBistroStore(selectActiveRestaurant);
  const balanceVnd = useBistroStore((s) => (s.visitingState ?? s.gardenState).balanceVnd);
  const commitPlan = useMemo(() => {
    if (!buildMode || !draftLayout) return null;
    const baselineLayout = draftBaselineLayout ?? restaurant.layout;
    const curExp = getLayoutGridSize(baselineLayout).expansionLevel;
    return computeBuildCommitPlan({
      baselineOwnedAssets: getBaselineOwnedAssets(restaurant),
      draftLayout,
      pendingSales: draftPendingSales,
      currentExpansionLevel: curExp,
      targetExpansionLevel: draftTargetExpansionLevel,
      currentBalanceVnd: balanceVnd,
      playerLevel: restaurant.level,
    });
  }, [
    buildMode,
    draftLayout,
    draftBaselineLayout,
    draftPendingSales,
    draftTargetExpansionLevel,
    restaurant,
    balanceVnd,
  ]);
  const overview = useMemo(() => getRestaurantAmbienceOverview(restaurant), [restaurant]);
  const isOpen = restaurant.operatingStatus !== 'CLOSED';
  const xpRequired = Math.max(120, restaurant.level * 120);
  const xpPct = Math.min(100, Math.round((restaurant.xp / xpRequired) * 100));

  const lossCount = useMemo(() => {
    const prices: Record<string, number> = {};
    for (const [id, snap] of Object.entries(marketByItem)) {
      prices[id] = snap.buyPriceVnd;
    }
    return countLossMenuDishes(restaurant.activeMenu, prices);
  }, [restaurant.activeMenu, marketByItem]);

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
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col gap-1.5 p-2 sm:p-3 safe-top">
      <div className="flex items-center justify-between gap-2">
        {/* TOP-LEFT CORNER: Unified Compact Crest + Wallet + Metrics Capsule + Status */}
        <div className="pointer-events-auto flex items-center gap-1.5 min-w-0">
          {/* Level Crest + Wallet Capsule */}
          <button
            type="button"
            onClick={() => setActiveDrawer('roi')}
            className="game-btn flex items-center gap-2 rounded-2xl border-2 px-2 py-1 shrink-0 whitespace-nowrap"
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: 'var(--gold)',
            }}
            title={`Bistro Lv.${restaurant.level} (${restaurant.xp}/${xpRequired} XP) · Ví: ${formatVnd(balanceVnd)}`}
          >
            <span
              className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-display text-[11px] font-extrabold"
              style={{
                background: 'var(--gold)',
                color: 'var(--gold-text)',
                borderColor: 'var(--wood-border)',
              }}
            >
              {restaurant.level}
            </span>
            <div className="hidden xl:flex flex-col text-left leading-none">
              <span className="text-[9px] font-bold opacity-75">Lv.{restaurant.level}</span>
              <div className="mt-0.5 h-1 w-10 overflow-hidden rounded-full bg-black/45">
                <div className="h-full rounded-full" style={{ width: `${xpPct}%`, background: 'var(--gold)' }} />
              </div>
            </div>
            <span className="h-4 w-px bg-white/15 shrink-0" />
            <span
              className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold"
              style={{ background: 'var(--gold)', color: 'var(--gold-text)' }}
            >
              ₫
            </span>
            <span className="hidden lg:inline font-num text-xs font-extrabold tracking-tight text-[#ffd369]">
              {formatVndNumber(balanceVnd)}
            </span>
            <span className="inline lg:hidden font-num text-xs font-extrabold tracking-tight text-[#ffd369]">
              {formatVndCompact(balanceVnd)}
            </span>
            {buildMode && commitPlan && commitPlan.netDeltaVnd !== 0 && (
              <span
                className="font-num rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none"
                style={{
                  background:
                    commitPlan.netDeltaVnd > 0
                      ? 'rgba(34, 197, 94, 0.25)'
                      : commitPlan.projectedBalanceVnd < 0
                        ? 'rgba(239, 68, 68, 0.35)'
                        : 'rgba(244, 63, 94, 0.24)',
                  color:
                    commitPlan.netDeltaVnd > 0
                      ? '#86efac'
                      : commitPlan.projectedBalanceVnd < 0
                        ? '#fecaca'
                        : '#fda4af',
                }}
                title={`Số dư sau khi lưu: ${formatVnd(commitPlan.projectedBalanceVnd)}`}
              >
                {commitPlan.netDeltaVnd > 0
                  ? `+${formatVndCompact(commitPlan.netDeltaVnd)}`
                  : `-${formatVndCompact(Math.abs(commitPlan.netDeltaVnd))}`}
              </span>
            )}
          </button>

          {/* Compact Combined Rating · Ambience · Streak Capsule */}
          <button
            type="button"
            onClick={() => setActiveDrawer('social')}
            className="game-btn flex items-center gap-1.5 rounded-2xl border-2 px-2.5 py-1.5 shrink-0 whitespace-nowrap"
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: 'var(--hud-pill-border)',
            }}
            title={`Đánh giá ${restaurant.rating.toFixed(2)}★ · Ambience ${restaurant.ambienceScore ?? 22}/100${
              (restaurant.serviceStreak ?? 0) >= 2
                ? ` · Chuỗi ${restaurant.serviceStreak} lượt 4-5★`
                : ''
            }`}
          >
            <span className="flex items-center gap-1">
              <Star className="h-3.5 w-3.5 fill-yellow-400 text-yellow-400" />
              <span className="font-num text-xs font-extrabold">{restaurant.rating.toFixed(2)}</span>
            </span>
            <span className="hidden sm:inline h-3.5 w-px bg-white/15" />
            <span className="hidden sm:flex items-center gap-0.5 text-[#fcd34d]">
              <span className="text-[11px] leading-none">✨</span>
              <span className="font-num text-xs font-extrabold">{restaurant.ambienceScore ?? 22}</span>
            </span>
            {(restaurant.serviceStreak ?? 0) >= 2 && (
              <>
                <span className="hidden md:inline h-3.5 w-px bg-white/15" />
                <span className="hidden md:flex items-center gap-0.5 text-[#fb923c]">
                  <span className="text-[11px] leading-none">🔥</span>
                  <span className="font-num text-xs font-extrabold">{restaurant.serviceStreak}</span>
                </span>
              </>
            )}
          </button>

          {/* OPEN / CLOSED Readiness Gate Pill */}
          {!visitingOwner && !buildMode && (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setStatusPopoverOpen((v) => !v)}
                className="game-btn flex items-center gap-1 rounded-2xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold text-white whitespace-nowrap"
                style={{
                  background: isOpen ? 'var(--herb)' : 'var(--wax)',
                  borderColor: 'var(--wood-border)',
                }}
                title="Kiểm tra Checklist Mở Cửa / Đóng Cửa"
              >
                <span>{isOpen ? 'OPEN' : 'CLOSED'}</span>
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

        {/* TOP-RIGHT CORNER: Optional Live FPS Badge + Single-Line Cycle Dial + System Menu */}
        <div ref={sysRef} className="pointer-events-auto relative flex items-center gap-1.5 shrink-0">
          {graphicsSettings.showFpsCounter && (
            <div
              className="hidden sm:flex items-center gap-1 rounded-2xl border-2 px-2 py-1.5 font-num text-[11px] font-extrabold whitespace-nowrap shrink-0"
              style={{
                background: 'var(--hud-pill-bg)',
                color:
                  measuredFps === null
                    ? 'var(--hud-pill-text)'
                    : measuredFps >= 48
                      ? '#4ade80'
                      : measuredFps >= 26
                        ? '#facc15'
                        : '#f87171',
                borderColor: 'var(--hud-pill-border)',
              }}
              title={`Đồ hoạ: ${GRAPHICS_PRESET_LABELS[graphicsSettings.preset]} · Giới hạn ${
                graphicsSettings.fpsLimit === 0 ? 'Max' : `${graphicsSettings.fpsLimit} FPS`
              }`}
            >
              <span>{measuredFps ?? '--'}</span>
              <span className="text-[9px] opacity-80">FPS</span>
            </div>
          )}

          {/* Compact Single-Line Cycle Dial */}
          <div
            className={`game-btn flex items-center gap-1.5 rounded-2xl border-2 px-2.5 py-1.5 whitespace-nowrap shrink-0 ${
              isRushHour ? 'animate-pulse' : ''
            }`}
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: isRushHour ? 'var(--wax)' : 'var(--hud-pill-border)',
            }}
            title={`Chu kỳ máy chủ #${world.cycle} · ${isRushHour ? 'RUSH HOUR' : world.season === 'rainy' ? 'Mùa Mưa' : 'Mùa Khô'} · WebSocket: ${connectionStatus}`}
          >
            <span className="text-xs leading-none">
              {isRushHour ? '🔥' : world.season === 'rainy' ? '🌧️' : '☀️'}
            </span>
            <span className="font-num text-[11px] font-bold">
              C#{world.cycle} · {countdown}
            </span>
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                connectionStatus === 'live'
                  ? 'bg-emerald-400'
                  : connectionStatus === 'offline'
                    ? 'bg-red-400'
                    : 'bg-amber-400 animate-pulse'
              }`}
            />
          </div>

          {/* Account & System Menu Button */}
          <button
            type="button"
            onClick={() => setSysOpen((v) => !v)}
            className="game-btn flex items-center gap-1 rounded-2xl border-2 px-2.5 py-1.5 text-xs font-bold whitespace-nowrap shrink-0"
            style={{
              background: 'var(--hud-pill-bg)',
              color: 'var(--hud-pill-text)',
              borderColor: sysOpen ? 'var(--gold)' : 'var(--hud-pill-border)',
            }}
          >
            <span className="max-w-[78px] truncate font-display">@{user?.username ?? 'bistro'}</span>
            <ChevronDown className="h-3.5 w-3.5 opacity-80 shrink-0" />
          </button>

          {/* Compact System Popover */}
          {sysOpen && (
            <div className="folio-shell absolute right-0 top-12 z-50 w-72 rounded-2xl p-1.5">
              <div className="folio-page rounded-xl p-2.5 space-y-1.5 text-xs font-semibold max-h-[80dvh] overflow-y-auto">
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

                {/* Graphics Quality & FPS Config */}
                <div className="rounded-lg px-2 py-2 space-y-2" style={{ background: 'var(--paper-card)' }}>
                  <div className="flex items-center justify-between text-[11px] font-extrabold">
                    <span>🎮 Đồ hoạ & FPS</span>
                    <span className="font-num text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                      {GRAPHICS_PRESET_LABELS[graphicsSettings.preset]} ·{' '}
                      {graphicsSettings.fpsLimit === 0 ? 'Max' : `${graphicsSettings.fpsLimit} FPS`}
                    </span>
                  </div>

                  {/* Preset selector */}
                  <div className="grid grid-cols-3 gap-1">
                    {(['low', 'medium', 'high'] as GraphicsPreset[]).map((p) => {
                      const active = graphicsSettings.preset === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setGraphicsPreset(p)}
                          className="rounded-md border px-1.5 py-1 text-[10px] font-extrabold transition-colors"
                          style={{
                            background: active ? 'var(--gold)' : 'transparent',
                            color: active ? 'var(--gold-text)' : 'var(--ink-main)',
                            borderColor: active ? 'var(--wood-border)' : 'var(--paper-line)',
                          }}
                        >
                          {GRAPHICS_PRESET_LABELS[p]}
                        </button>
                      );
                    })}
                  </div>

                  {/* FPS Limit selector */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                      Giới hạn FPS
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {([30, 60, 0] as FpsLimit[]).map((lim) => {
                        const active = graphicsSettings.fpsLimit === lim;
                        return (
                          <button
                            key={lim}
                            type="button"
                            onClick={() => updateGraphicsSettings({ fpsLimit: lim })}
                            className="rounded-md border px-2 py-0.5 font-num text-[10px] font-extrabold"
                            style={{
                              background: active ? 'var(--ceramic)' : 'transparent',
                              color: active ? '#ffffff' : 'var(--ink-main)',
                              borderColor: active ? 'var(--wood-border)' : 'var(--paper-line)',
                            }}
                          >
                            {lim === 0 ? 'Max' : lim}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Quick toggles: Shadows, Weather, Show FPS */}
                  <div className="grid grid-cols-3 gap-1 pt-0.5">
                    {(
                      [
                        {
                          label: 'Bóng đổ',
                          active: graphicsSettings.shadowsEnabled,
                          onToggle: () =>
                            updateGraphicsSettings({
                              shadowsEnabled: !graphicsSettings.shadowsEnabled,
                            }),
                        },
                        {
                          label: 'Thời tiết',
                          active: graphicsSettings.weatherParticles,
                          onToggle: () =>
                            updateGraphicsSettings({
                              weatherParticles: !graphicsSettings.weatherParticles,
                            }),
                        },
                        {
                          label: 'Hiện FPS',
                          active: graphicsSettings.showFpsCounter,
                          onToggle: () =>
                            updateGraphicsSettings({
                              showFpsCounter: !graphicsSettings.showFpsCounter,
                            }),
                        },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={item.onToggle}
                        className="rounded-md border px-1 py-1 text-[10px] font-bold"
                        style={{
                          background: item.active ? 'rgba(46, 125, 82, 0.14)' : 'transparent',
                          color: item.active ? 'var(--herb)' : 'var(--ink-muted)',
                          borderColor: item.active ? 'var(--herb)' : 'var(--paper-line)',
                        }}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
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
