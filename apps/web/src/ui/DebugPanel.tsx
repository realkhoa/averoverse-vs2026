import { FEATURE_KEYS } from '@averoverse/config';
import { useConfigStore } from '../state/config';
import { useUiStore } from '../state/ui';

/**
 * Diagnostic panel.
 *
 * Reads `/api/config` and renders exactly what the deployment reports: the
 * resolved feature flags, the cost limits and the protocol version. This is the
 * fastest way for a human to notice that a "full ecosystem" deployment is
 * actually running with half its bindings missing.
 */
export function DebugPanel() {
  const config = useConfigStore((state) => state.config);
  const error = useConfigStore((state) => state.error);
  const quality = useUiStore((state) => state.quality);
  const setQuality = useUiStore((state) => state.setQuality);
  const connection = useUiStore((state) => state.connection);
  const serverProtocol = useUiStore((state) => state.serverProtocol);
  const lastNotice = useUiStore((state) => state.lastNotice);

  return (
    <aside className="hud__panel" aria-label="Chẩn đoán">
      <h2 className="hud__panel-title">Runtime</h2>

      {error ? <p className="hud__panel-error">{error}</p> : null}

      <dl className="hud__kv">
        <dt>environment</dt>
        <dd>{config?.environment ?? '…'}</dd>
        <dt>gameMode</dt>
        <dd>{config?.gameMode ?? '…'}</dd>
        <dt>protocol</dt>
        <dd>v{config?.protocolVersion ?? '—'}</dd>
        <dt>socket</dt>
        <dd>{connection}</dd>
        <dt>server proto</dt>
        <dd>{serverProtocol === null ? '—' : `v${serverProtocol}`}</dd>
        <dt>assets</dt>
        <dd>{config?.assetsBaseUrl ? 'R2' : 'same-origin'}</dd>
      </dl>

      {lastNotice ? (
        <>
          <h2 className="hud__panel-title">Notice cuối</h2>
          <p className="hud__panel-error">{lastNotice}</p>
        </>
      ) : null}

      <h2 className="hud__panel-title">Feature flags</h2>
      <ul className="hud__flags">
        {FEATURE_KEYS.map((key) => {
          const enabled = config?.features[key] === true;
          return (
            <li key={key} className={enabled ? 'is-on' : 'is-off'}>
              <span className="hud__flag-dot" aria-hidden="true" />
              <span className="hud__flag-name">{key}</span>
              <span className="hud__flag-state">{enabled ? 'on' : 'off'}</span>
            </li>
          );
        })}
      </ul>

      <h2 className="hud__panel-title">Chi phí được chặn</h2>
      <dl className="hud__kv">
        <dt>offline cap</dt>
        <dd>{config ? `${Math.round(config.limits.offlineCapMs / 3_600_000)}h` : '—'}</dd>
        <dt>frame</dt>
        <dd>{config ? `${Math.round(config.limits.maxFrameBytes / 1024)} KiB` : '—'}</dd>
        <dt>connections</dt>
        <dd>{config?.limits.maxConnectionsPerRoom ?? '—'}</dd>
      </dl>

      <h2 className="hud__panel-title">Chất lượng render</h2>
      <fieldset className="hud__segmented">
        <legend className="hud__segmented-legend">Chất lượng render</legend>
        <button
          type="button"
          className={quality === 'balanced' ? 'is-active' : ''}
          onClick={() => setQuality('balanced')}
          aria-pressed={quality === 'balanced'}
        >
          Cân bằng
        </button>
        <button
          type="button"
          className={quality === 'high' ? 'is-active' : ''}
          onClick={() => setQuality('high')}
          aria-pressed={quality === 'high'}
        >
          Cao
        </button>
      </fieldset>
    </aside>
  );
}
