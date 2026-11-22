/**
 * @file PtzControls.tsx
 * @brief On-screen Pan, Tilt, Zoom (PTZ) HUD control widget for the 3D viewport.
 * @details Provides intuitive D-Pad panning, vertical tilt, azimuth rotation, zoom buttons,
 * and quick-jump camera presets (Farm, Bistro, Overview).
 */

import { useState } from 'react';
import { type CameraPreset, useCameraStore } from '../state/camera';

/**
 * @brief Renders the PTZ camera navigation overlay.
 * @return Interactive React element.
 */
export function PtzControls() {
  const [collapsed, setCollapsed] = useState(false);
  const activePreset = useCameraStore((state) => state.activePreset);
  const setPreset = useCameraStore((state) => state.setPreset);
  const pan = useCameraStore((state) => state.pan);
  const tilt = useCameraStore((state) => state.tilt);
  const rotate = useCameraStore((state) => state.rotate);
  const zoom = useCameraStore((state) => state.zoom);
  const reset = useCameraStore((state) => state.reset);

  const PAN_STEP = 1.2;
  const ROTATE_STEP = 0.2;
  const TILT_STEP = 0.12;
  const ZOOM_STEP = 1.8;

  return (
    <aside className="ptz-widget" aria-label="Điều khiển camera 3D (PTZ)">
      <button
        type="button"
        className="ptz-toggle-btn"
        onClick={() => setCollapsed(!collapsed)}
        title="Bật/tắt bảng điều khiển camera (PTZ)"
      >
        <span>🎥 Camera PTZ</span>
        <span aria-hidden="true">{collapsed ? '▲' : '▼'}</span>
      </button>

      {!collapsed && (
        <div className="ptz-panel">
          {/* Preset Focal Points */}
          <div className="ptz-presets">
            {(
              [
                ['overview', '⟲ Toàn cảnh'],
                ['farm', '🌾 Vườn'],
                ['bistro', '🍳 Quán'],
              ] as const
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                className={`ptz-preset-btn ${activePreset === preset ? 'ptz-preset-btn--active' : ''}`}
                onClick={() => setPreset(preset as CameraPreset)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ptz-controls-grid">
            {/* Pan Directional D-Pad */}
            <div className="ptz-dpad">
              <button
                type="button"
                className="ptz-dpad-btn ptz-dpad-btn--up"
                onClick={() => pan(0, -PAN_STEP)}
                title="Dịch lên (W / ↑)"
              >
                ▲
              </button>
              <button
                type="button"
                className="ptz-dpad-btn ptz-dpad-btn--left"
                onClick={() => pan(-PAN_STEP, 0)}
                title="Dịch trái (A / ←)"
              >
                ◀
              </button>
              <button
                type="button"
                className="ptz-dpad-btn ptz-dpad-btn--center"
                onClick={reset}
                title="Về trung tâm (Space / Home)"
              >
                ⦿
              </button>
              <button
                type="button"
                className="ptz-dpad-btn ptz-dpad-btn--right"
                onClick={() => pan(PAN_STEP, 0)}
                title="Dịch phải (D / →)"
              >
                ▶
              </button>
              <button
                type="button"
                className="ptz-dpad-btn ptz-dpad-btn--down"
                onClick={() => pan(0, PAN_STEP)}
                title="Dịch xuống (S / ↓)"
              >
                ▼
              </button>
            </div>

            {/* Orbit Rotation & Tilt */}
            <div className="ptz-actions-col">
              <div className="ptz-action-row">
                <button
                  type="button"
                  className="ptz-btn"
                  onClick={() => rotate(ROTATE_STEP)}
                  title="Xoay trái (Q)"
                >
                  ↺
                </button>
                <button
                  type="button"
                  className="ptz-btn"
                  onClick={() => rotate(-ROTATE_STEP)}
                  title="Xoay phải (E)"
                >
                  ↻
                </button>
              </div>

              <div className="ptz-action-row">
                <button
                  type="button"
                  className="ptz-btn"
                  onClick={() => tilt(-TILT_STEP)}
                  title="Nghiêng lên (R)"
                >
                  ⤒
                </button>
                <button
                  type="button"
                  className="ptz-btn"
                  onClick={() => tilt(TILT_STEP)}
                  title="Nghiêng xuống (F)"
                >
                  ⤓
                </button>
              </div>

              <div className="ptz-action-row">
                <button
                  type="button"
                  className="ptz-btn"
                  onClick={() => zoom(-ZOOM_STEP)}
                  title="Phóng to (+)"
                >
                  +
                </button>
                <button
                  type="button"
                  className="ptz-btn"
                  onClick={() => zoom(ZOOM_STEP)}
                  title="Thu nhỏ (-)"
                >
                  −
                </button>
              </div>
            </div>
          </div>

          <p className="ptz-hints">
            Kéo chuột phải: Pan · Cuộn: Zoom · Kéo chuột trái: Xoay
            <br />
            Phím tắt: WASD/Mũi tên, Q/E, R/F, +/-, Space
          </p>
        </div>
      )}
    </aside>
  );
}
