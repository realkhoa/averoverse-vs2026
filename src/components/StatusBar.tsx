import { GitBranch, Cloud, CheckCircle2, Radio, Bell, Volume2, VolumeX } from 'lucide-react';
import type { WorkerHealthResponse } from '../../shared/types';
import { useUiMode } from '../utils/uiMode';
import { UiIcon } from './StealthPrimitives';

/**
 * @file src/components/StatusBar.tsx
 * @brief Classic Visual Studio 2026 bottom status bar with Ready/Debugging state, Edge badge, Sound, and Notification Bell.
 */

export interface StatusBarProps {
  /** Current IDE status message (e.g. 'Ready', 'Build succeeded'). */
  statusText: string;
  /** Whether a debugging session is active (switches bar to VS Orange). */
  isDebugging: boolean;
  /** Active cursor line number. */
  line: number;
  /** Active cursor column number. */
  column: number;
  /** Live Cloudflare Worker health metadata. */
  workerHealth: WorkerHealthResponse | null;
  /** Number of unread IDE notifications. */
  unreadNotifications?: number;
  /** Callback to toggle the Notifications Drawer. */
  onToggleNotifications?: () => void;
  /** Whether notification sounds are enabled. */
  soundEnabled?: boolean;
  /** Callback to toggle notification sound. */
  onToggleSound?: () => void;
}

/**
 * @brief Renders the Visual Studio 2026 bottom Status Bar.
 * @param props Component properties.
 * @return Footer status bar element.
 */
export function StatusBar({
  statusText,
  isDebugging,
  line,
  column,
  workerHealth,
  unreadNotifications = 0,
  onToggleNotifications,
  soundEnabled = true,
  onToggleSound,
}: StatusBarProps) {
  const { isStealth, toggleUiMode } = useUiMode();
  return (
    <footer
      className={`flex h-6 shrink-0 items-center justify-between px-2.5 text-[11px] transition-colors ${
        isDebugging
          ? isStealth
            ? 'bg-[color-mix(in_oklab,#ca5100_50%,#28282f)] text-white'
            : 'bg-[#ca5100] text-white'
          : 'bg-secondary text-secondary-content'
      }`}
    >
      {/* Left: Ready / Build / Debug state */}
      <div className="flex items-center gap-3 min-w-0">
        <span className="flex items-center gap-1.5 font-medium truncate">
          {isDebugging ? (
            <UiIcon icon={Radio} ascii="[DBG]" className="h-3 w-3 animate-pulse" />
          ) : (
            <UiIcon icon={CheckCircle2} ascii="[OK]" className="h-3 w-3" />
          )}
          <span>{statusText}</span>
        </span>
      </div>

      {/* Right: Git Branch, Cloudflare Edge, Caret Position, Encoding */}
      <div className="flex items-center gap-3 shrink-0">
        <span className="hidden sm:flex items-center gap-1 opacity-90">
          <UiIcon icon={Cloud} ascii="[NET]" className="h-3 w-3" />
          <span>Edge: {workerHealth?.colo ?? '...'}</span>
        </span>
        <span className="hidden md:flex items-center gap-1 opacity-90">
          <UiIcon icon={GitBranch} ascii="[GIT]" className="h-3 w-3" />
          <span>main</span>
        </span>
        <span className="font-mono">
          Ln {line} &nbsp;Col {column}
        </span>
        <span className="hidden sm:inline">UTF-8</span>
        <span className="hidden md:inline">CRLF</span>

        <button
          type="button"
          onClick={toggleUiMode}
          title={isStealth ? 'Switch to Normal Mode (Ctrl+Alt+M)' : 'Switch to Stealth Mode (Ctrl+Alt+M)'}
          className="rounded-sm px-1.5 py-0.5 font-mono text-[10px] hover:bg-white/15 transition-colors"
        >
          {isStealth ? '[STEALTH]' : '[NORMAL]'}
        </button>

        <button
          type="button"
          onClick={onToggleSound}
          title={soundEnabled ? 'Mute notification sound' : 'Unmute notification sound'}
          className="flex items-center gap-1 rounded-sm px-1 py-0.5 hover:bg-white/15 transition-colors"
        >
          {soundEnabled ? (
            <UiIcon icon={Volume2} ascii="[SND]" className="h-3 w-3" />
          ) : (
            <UiIcon icon={VolumeX} ascii="[MUTE]" className="h-3 w-3 opacity-65" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleNotifications}
          title="Notifications"
          className="relative flex items-center gap-1 rounded-sm px-1 py-0.5 hover:bg-white/15 transition-colors"
        >
          <UiIcon icon={Bell} ascii="[MSG]" className="h-3 w-3" />
          {unreadNotifications > 0 && (
            <span className="rounded-full bg-warning px-1 text-[9px] font-bold leading-3 text-warning-content">
              {unreadNotifications > 9 ? '9+' : unreadNotifications}
            </span>
          )}
        </button>
      </div>
    </footer>
  );
}
