import type { PublicConfig } from '@averoverse/protocol';
import { useConfigStore } from '../state/config';
import { useSessionStore } from '../state/session';
import { useUiStore } from '../state/ui';
import { ActionDock } from './ActionDock';
import { DebugPanel } from './DebugPanel';
import { PtzControls } from './PtzControls';

const CONNECTION_LABEL: Record<string, string> = {
  idle: 'chưa kết nối',
  connecting: 'đang nối',
  open: 'trực tuyến',
  reconnecting: 'đang nối lại',
  closed: 'đã đóng',
};

function formatOfflineCap(config: PublicConfig | null): string {
  if (!config) return '—';
  const hours = Math.round(config.limits.offlineCapMs / 3_600_000);
  return `${hours}h`;
}

/**
 * Heads-up display.
 *
 * DOM, not WebGL: text stays selectable, screen readers work, and the font
 * renders crisply over a 3D scene without a 3D text pipeline. Every number here
 * is a placeholder in this build — the HUD is wired to the server's published
 * config, not to imaginary game state.
 */
export function Hud() {
  const handle = useSessionStore((state) => state.handle);
  const connection = useUiStore((state) => state.connection);
  const debugOpen = useUiStore((state) => state.debugOpen);
  const toggleDebug = useUiStore((state) => state.toggleDebug);
  const config = useConfigStore((state) => state.config);

  return (
    <div className="hud">
      <header className="hud__topbar">
        <div className="hud__brand">
          <span className="hud__brand-mark" aria-hidden="true">
            ❧
          </span>
          <div>
            <h1 className="hud__brand-name">AveroVerse</h1>
            <p className="hud__brand-sub">Khu vườn &amp; nhà hàng</p>
          </div>
        </div>

        <div className="hud__status">
          <span className={`hud__dot hud__dot--${connection}`} aria-hidden="true" />
          <span className="hud__status-label">{CONNECTION_LABEL[connection] ?? connection}</span>
        </div>

        <div className="hud__resources">
          <span className="hud__chip">
            <span className="hud__chip-key">Xu</span>
            <span className="hud__chip-value">—</span>
          </span>
          <span className="hud__chip">
            <span className="hud__chip-key">Hạt</span>
            <span className="hud__chip-value">—</span>
          </span>
          <span className="hud__chip" title="Thời gian offline tối đa được cộng dồn">
            <span className="hud__chip-key">AFK</span>
            <span className="hud__chip-value">{formatOfflineCap(config)}</span>
          </span>
        </div>

        <div className="hud__account">
          <span className="hud__handle" title="Danh tính khách, lưu bằng cookie httpOnly">
            {handle ?? 'khách'}
          </span>
          <button
            type="button"
            className="hud__icon-button"
            onClick={toggleDebug}
            aria-pressed={debugOpen}
            title="Bảng chẩn đoán (Ctrl+`)"
          >
            ⌥
          </button>
        </div>
      </header>

      <div className="hud__spacer" />

      <PtzControls />
      <ActionDock />

      {debugOpen ? <DebugPanel /> : null}
    </div>
  );
}
