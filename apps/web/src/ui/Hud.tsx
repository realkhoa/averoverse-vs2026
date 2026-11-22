/**
 * @file Hud.tsx
 * @brief Heads-up display with live resource counters, NPC dialogs, and action notifications.
 * @details Renders accessible HTML HUD layers over the 3D WebGL scene: connection indicator,
 * currency, inventory counts, camera PTZ widget, bottom action dock, and speech bubbles.
 */

import type { PublicConfig } from '@averoverse/protocol';
import { useConfigStore } from '../state/config';
import { useGameplayStore } from '../state/gameplay';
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
 * @brief Heads-up display overlay rendering 2D user interface.
 * @return React JSX element.
 */
export function Hud() {
  const handle = useSessionStore((state) => state.handle);
  const connection = useUiStore((state) => state.connection);
  const debugOpen = useUiStore((state) => state.debugOpen);
  const toggleDebug = useUiStore((state) => state.toggleDebug);
  const config = useConfigStore((state) => state.config);

  // Reactive gameplay resources
  const coins = useGameplayStore((state) => state.coins);
  const inventory = useGameplayStore((state) => state.inventory);
  const dishesCooked = useGameplayStore((state) => state.dishesCooked);
  const speechBubble = useGameplayStore((state) => state.speechBubble);
  const clearSpeechBubble = useGameplayStore((state) => state.clearSpeechBubble);
  const notifications = useGameplayStore((state) => state.notifications);
  const dismissNotification = useGameplayStore((state) => state.dismissNotification);

  const totalProduce =
    (inventory.carrot ?? 0) +
    (inventory.tomato ?? 0) +
    (inventory.wheat ?? 0) +
    (inventory.pumpkin ?? 0) +
    (inventory.berry ?? 0);

  return (
    <div className="hud">
      <header className="hud__topbar">
        <div className="hud__brand">
          <span className="hud__brand-mark" aria-hidden="true">
            ❧
          </span>
          <div>
            <h1 className="hud__brand-name">AveroVerse</h1>
            <p className="hud__brand-sub">Khu vườn &amp; nhà hàng 3D</p>
          </div>
        </div>

        <div className="hud__status">
          <span className={`hud__dot hud__dot--${connection}`} aria-hidden="true" />
          <span className="hud__status-label">{CONNECTION_LABEL[connection] ?? connection}</span>
        </div>

        <div className="hud__resources">
          <span className="hud__chip" title="Số lượng Xu vàng hiện có">
            <span className="hud__chip-key">Xu</span>
            <span className="hud__chip-value">{coins} 🪙</span>
          </span>
          <span
            className="hud__chip"
            title={`Kho nông sản: 🥕 ${inventory.carrot} | 🍅 ${inventory.tomato} | 🌾 ${inventory.wheat} | 🎃 ${inventory.pumpkin} | 🫐 ${inventory.berry}`}
          >
            <span className="hud__chip-key">Nông sản</span>
            <span className="hud__chip-value">{totalProduce} 🧺</span>
          </span>
          <span className="hud__chip" title="Số món ăn đã chế biến tại quán">
            <span className="hud__chip-key">Món ăn</span>
            <span className="hud__chip-value">{dishesCooked} 🍲</span>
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

      {/* Floating NPC Speech Bubble */}
      {speechBubble ? (
        <section className="hud__dialog-card" aria-label="Hội thoại nhân vật">
          <div className="hud__dialog-body">
            <h2 className="hud__dialog-speaker">{speechBubble.speaker}</h2>
            <p className="hud__dialog-text">{speechBubble.text}</p>
          </div>
          <button
            type="button"
            className="hud__dialog-close"
            onClick={clearSpeechBubble}
            title="Đóng hội thoại"
            aria-label="Đóng hội thoại"
          >
            ✕
          </button>
        </section>
      ) : null}

      {/* Floating Action Notifications Stack */}
      {notifications.length > 0 ? (
        <aside className="hud__toast-stack" aria-label="Thông báo hành động">
          {notifications.map((notif) => (
            <button
              type="button"
              key={notif.id}
              className={`hud__toast hud__toast--${notif.kind}`}
              onClick={() => dismissNotification(notif.id)}
              title="Nhấn để đóng"
            >
              {notif.text}
            </button>
          ))}
        </aside>
      ) : null}

      <div className="hud__spacer" />

      <PtzControls />
      <ActionDock />

      {debugOpen ? <DebugPanel /> : null}
    </div>
  );
}
