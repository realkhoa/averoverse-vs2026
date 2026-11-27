import { GitBranch, Cloud, CheckCircle2, Radio, Bell, Volume2, VolumeX } from 'lucide-react';
import type { WorkerHealthResponse } from '../../shared/types';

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
  return (
    <footer
      className={`flex h-6 shrink-0 items-center justify-between px-2.5 text-[11px] transition-colors ${
        isDebugging
          ? 'bg-[#ca5100] text-white'
          : 'bg-secondary text-secondary-content'
      }`}
    >
      {/* Left: Ready / Build / Debug state */}
      <div className="flex items-center gap-3 min-w-0">
        <span className="flex items-center gap-1.5 font-medium truncate">
          {isDebugging ? (
            <Radio className="h-3 w-3 animate-pulse" />
          ) : (
            <CheckCircle2 className="h-3 w-3" />
          )}
          <span>{statusText}</span>
        </span>
      </div>

      {/* Right: Git Branch, Cloudflare Edge, Caret Position, Encoding */}
      <div className="flex items-center gap-3 shrink-0">
        <span className="hidden sm:flex items-center gap-1 opacity-90">
          <Cloud className="h-3 w-3" />
          <span>Edge: {workerHealth?.colo ?? '...'}</span>
        </span>
        <span className="hidden md:flex items-center gap-1 opacity-90">
          <GitBranch className="h-3 w-3" />
          <span>main</span>
        </span>
        <span className="font-mono">
          Ln {line} &nbsp;Col {column}
        </span>
        <span className="hidden sm:inline">UTF-8</span>
        <span className="hidden md:inline">CRLF</span>

        <button
          type="button"
          onClick={onToggleSound}
          title={soundEnabled ? 'Mute notification sound' : 'Unmute notification sound'}
          className="flex items-center gap-1 rounded-sm px-1 py-0.5 hover:bg-white/15 transition-colors"
        >
          {soundEnabled ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3 opacity-65" />}
        </button>

        <button
          type="button"
          onClick={onToggleNotifications}
          title="Notifications"
          className="relative flex items-center gap-1 rounded-sm px-1 py-0.5 hover:bg-white/15 transition-colors"
        >
          <Bell className="h-3 w-3" />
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
