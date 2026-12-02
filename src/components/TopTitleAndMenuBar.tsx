import {
  Search,
  Sparkles,
  Palette,
  ChevronDown,
  Share2,
  MessageSquarePlus,
  Minus,
  Square,
  X,
  LogOut,
  UserCircle2,
  Check,
  Eye,
  EyeOff,
} from 'lucide-react';
import type { AuthUser } from '../../shared/types';
import { useUiMode } from '../utils/uiMode';
import { UiIcon } from './StealthPrimitives';

/**
 * @file src/components/TopTitleAndMenuBar.tsx
 * @brief Visual Studio 2026 Fluent top title bar, classic menu bar, global search, and Windows caption controls.
 */

export type VsTheme = 'vs2026-dark' | 'vs2026-tinted' | 'vs2026-light';

export interface TopTitleAndMenuBarProps {
  /** Active solution display name. */
  solutionName: string;
  /** Current DaisyUI Visual Studio 2026 theme. */
  theme: VsTheme;
  /** Callback to switch the active theme. */
  onChangeTheme: (theme: VsTheme) => void;
  /** Callback to trigger a build action from the Build menu. */
  onBuildAction: (action: 'Build' | 'Rebuild' | 'Clean') => void;
  /** Callback to focus or toggle a specific tool window. */
  onFocusToolWindow: (
    target: 'solution' | 'output' | 'errors' | 'console' | 'toolbox' | 'toggle-bottom' | 'quick-open',
  ) => void;
  /** Whether the bottom tool dock (Output / Error List / Console) is currently visible. */
  bottomDockOpen?: boolean;
  /** Active tab inside the bottom tool dock when visible. */
  activeBottomTab?: 'errors' | 'output' | 'console';
  /** Global search query string. */
  searchQuery: string;
  /** Callback when the user types in Global Search (Ctrl+Q). */
  onSearchChange: (value: string) => void;
  /** Whether a debugging session is active. */
  isDebugging: boolean;
  /** Currently authenticated user, or null when signed out. */
  currentUser: AuthUser | null;
  /** Callback to open the Sign In / Create Account modal. */
  onOpenAuthModal: () => void;
  /** Callback to sign out the current user. */
  onLogout: () => void;
}

/**
 * @brief Renders the Visual Studio 2026 infinity emblem SVG icon (or ASCII `[VS]` in Stealth Mode).
 * @return SVG JSX element in Normal Mode or monospace `[VS]` badge in Stealth Mode.
 */
function VisualStudioLogo() {
  const { isStealth } = useUiMode();
  if (isStealth) {
    return (
      <span aria-hidden="true" className="font-mono text-[11px] font-bold tracking-tighter text-primary">
        [VS]
      </span>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="currentColor"
        className="text-primary"
        d="M17.5 2L8.8 10.1 4.4 6.7 2 7.9v8.2l2.4 1.2 4.4-3.4L17.5 22l4.5-2.1V4.1L17.5 2zm0 5.4v9.2l-5.7-4.6 5.7-4.6zM4.4 14.2V9.8l2.8 2.2-2.8 2.2z"
      />
    </svg>
  );
}

/**
 * @brief Renders the Visual Studio 2026 unified Title Bar, Menu Bar, Search, and Window Caption buttons.
 * @param props Component properties.
 * @return Header element.
 */
export function TopTitleAndMenuBar({
  solutionName,
  theme,
  onChangeTheme,
  onBuildAction,
  onFocusToolWindow,
  bottomDockOpen = false,
  activeBottomTab = 'output',
  searchQuery,
  onSearchChange,
  isDebugging,
  currentUser,
  onOpenAuthModal,
  onLogout,
}: TopTitleAndMenuBarProps) {
  const { uiMode, isStealth, setUiMode, toggleUiMode } = useUiMode();
  const closeDropdown = () => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  };

  const initials = currentUser
    ? currentUser.displayName
        .split(/\s+/)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('')
        .slice(0, 2) || 'U'
    : '';
  return (
    <header className="flex h-9 items-center justify-between border-b border-base-300 bg-base-200 pl-2.5 text-[12px]">
      {/* Left: VS2026 Logo + Classic Menu Bar */}
      <div className="flex items-center gap-1 min-w-0">
        <div className="flex items-center pr-1.5">
          <VisualStudioLogo />
        </div>

        <nav className="flex items-center" aria-label="Visual Studio Menu">
          <div className="dropdown">
            <button tabIndex={0} className="btn btn-ghost btn-xs h-6 px-1.5 font-normal rounded-sm">
              File
            </button>
            <ul tabIndex={0} className="dropdown-content menu z-50 w-52 rounded-box border border-base-300 bg-base-200 p-1 shadow-xl">
              <li>
                <a onClick={() => { onFocusToolWindow('solution'); closeDropdown(); }}>
                  Open Project/Solution...
                </a>
              </li>
              <li>
                <a onClick={() => { onBuildAction('Build'); closeDropdown(); }}>
                  Save All (Ctrl+Shift+S)
                </a>
              </li>
            </ul>
          </div>

          <button className="btn btn-ghost btn-xs h-6 px-1.5 font-normal rounded-sm hidden sm:inline-flex">Edit</button>

          <div className="dropdown">
            <button tabIndex={0} className="btn btn-ghost btn-xs h-6 px-1.5 font-normal rounded-sm">
              View
            </button>
            <ul tabIndex={0} className="dropdown-content menu z-50 w-64 rounded-box border border-base-300 bg-base-200 p-1 shadow-xl">
              <li>
                <a onClick={() => { onFocusToolWindow('quick-open'); closeDropdown(); }}>
                  Quick Open / Jump (Ctrl+P)
                </a>
              </li>
              <li>
                <a onClick={() => { onFocusToolWindow('solution'); closeDropdown(); }}>
                  Solution Explorer (Ctrl+Alt+L)
                </a>
              </li>
              <li>
                <a onClick={() => { onFocusToolWindow('toolbox'); closeDropdown(); }}>
                  Toolbox (Ctrl+Alt+X)
                </a>
              </li>
              <li className="my-0.5 border-t border-base-300" />
              <li>
                <a
                  className="flex items-center justify-between"
                  onClick={() => { onFocusToolWindow('errors'); closeDropdown(); }}
                >
                  <span>Error List (Ctrl+\, E)</span>
                  {bottomDockOpen && activeBottomTab === 'errors' && <UiIcon icon={Check} ascii="[v]" className="h-3.5 w-3.5 text-primary" />}
                </a>
              </li>
              <li>
                <a
                  className="flex items-center justify-between"
                  onClick={() => { onFocusToolWindow('output'); closeDropdown(); }}
                >
                  <span>Output (Ctrl+Alt+O)</span>
                  {bottomDockOpen && activeBottomTab === 'output' && <UiIcon icon={Check} ascii="[v]" className="h-3.5 w-3.5 text-primary" />}
                </a>
              </li>
              <li>
                <a
                  className="flex items-center justify-between"
                  onClick={() => { onFocusToolWindow('console'); closeDropdown(); }}
                >
                  <span>Package Manager Console</span>
                  {bottomDockOpen && activeBottomTab === 'console' && <UiIcon icon={Check} ascii="[v]" className="h-3.5 w-3.5 text-primary" />}
                </a>
              </li>
              <li className="my-0.5 border-t border-base-300" />
              <li>
                <a onClick={() => { onFocusToolWindow('toggle-bottom'); closeDropdown(); }}>
                  {bottomDockOpen ? 'Hide Output / Bottom Panel' : 'Show Output Panel'}
                </a>
              </li>
            </ul>
          </div>

          <button className="btn btn-ghost btn-xs h-6 px-1.5 font-normal rounded-sm hidden md:inline-flex">Git</button>
          <button className="btn btn-ghost btn-xs h-6 px-1.5 font-normal rounded-sm hidden md:inline-flex">Project</button>

          <div className="dropdown">
            <button tabIndex={0} className="btn btn-ghost btn-xs h-6 px-1.5 font-normal rounded-sm">
              Build
            </button>
            <ul tabIndex={0} className="dropdown-content menu z-50 w-52 rounded-box border border-base-300 bg-base-200 p-1 shadow-xl">
              <li><a onClick={() => onBuildAction('Build')}>Build Solution (Ctrl+Shift+B)</a></li>
              <li><a onClick={() => onBuildAction('Rebuild')}>Rebuild Solution</a></li>
              <li><a onClick={() => onBuildAction('Clean')}>Clean Solution</a></li>
            </ul>
          </div>

          <button className="btn btn-ghost btn-xs h-6 px-1.5 font-normal rounded-sm hidden lg:inline-flex">Debug</button>
          <button className="btn btn-ghost btn-xs h-6 px-1.5 font-normal rounded-sm hidden lg:inline-flex">Test</button>
          <button className="btn btn-ghost btn-xs h-6 px-1.5 font-normal rounded-sm hidden xl:inline-flex">Analyze</button>

          <div className="dropdown">
            <button tabIndex={0} className="btn btn-ghost btn-xs h-6 px-1.5 font-normal rounded-sm">
              Tools
            </button>
            <ul tabIndex={0} className="dropdown-content menu z-50 w-56 rounded-box border border-base-300 bg-base-200 p-1 shadow-xl">
              <li className="menu-title text-[11px]">Theme (VS 2026 Fluent)</li>
              <li>
                <a className={theme === 'vs2026-dark' ? 'active' : ''} onClick={() => onChangeTheme('vs2026-dark')}>
                  Dark (Fluent)
                </a>
              </li>
              <li>
                <a className={theme === 'vs2026-tinted' ? 'active' : ''} onClick={() => onChangeTheme('vs2026-tinted')}>
                  Cool Breeze Purple
                </a>
              </li>
              <li>
                <a className={theme === 'vs2026-light' ? 'active' : ''} onClick={() => onChangeTheme('vs2026-light')}>
                  Light (Fluent)
                </a>
              </li>
              <li className="my-0.5 border-t border-base-300" />
              <li className="menu-title text-[11px]">UI Mode (Ctrl+Alt+M)</li>
              <li>
                <a className={uiMode === 'normal' ? 'active' : ''} onClick={() => { setUiMode('normal'); closeDropdown(); }}>
                  Normal Mode (Rich UI)
                </a>
              </li>
              <li>
                <a className={uiMode === 'stealth' ? 'active' : ''} onClick={() => { setUiMode('stealth'); closeDropdown(); }}>
                  Stealth Mode (ASCII -50% Sat)
                </a>
              </li>
            </ul>
          </div>

          <button className="btn btn-ghost btn-xs h-6 px-1.5 font-normal rounded-sm hidden xl:inline-flex">Extensions</button>
          <button className="btn btn-ghost btn-xs h-6 px-1.5 font-normal rounded-sm hidden xl:inline-flex">Window</button>
          <button className="btn btn-ghost btn-xs h-6 px-1.5 font-normal rounded-sm hidden 2xl:inline-flex">Help</button>
        </nav>

        {/* Global Search (Ctrl+Q) + Solution Pill (VS 2026 Style) */}
        <div className="hidden md:flex items-center gap-2 ml-2">
          <label className="input input-xs h-6 w-64 items-center gap-1.5 rounded-md border-base-300 bg-base-100/90 focus-within:border-primary">
            <UiIcon icon={Search} ascii="[?]" className="h-3 w-3 opacity-60" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search (Ctrl+Q)"
              className="grow text-[11px]"
            />
          </label>

          <div className="flex items-center gap-1.5 rounded-md bg-base-300/70 px-2 py-0.5 text-[11px] font-medium">
            {isStealth ? (
              <span className="font-mono text-[10px] text-primary">[*]</span>
            ) : (
              <span className={`h-1.5 w-1.5 rounded-full ${isDebugging ? 'bg-warning animate-pulse' : 'bg-primary'}`} />
            )}
            <span>{solutionName}</span>
            {isDebugging && <span className="text-warning">(Running)</span>}
          </div>
        </div>
      </div>

      {/* Right: Copilot, Live Share, Stealth Mode, Theme, Account, Windows Caption Buttons */}
      <div className="flex items-center h-full">
        <div className="flex items-center gap-1 pr-2">
          <button
            type="button"
            onClick={toggleUiMode}
            title={
              isStealth
                ? 'Switch to Normal Mode (Ctrl+Alt+M)'
                : 'Switch to Stealth Mode — ASCII & 50% Desaturated (Ctrl+Alt+M)'
            }
            aria-pressed={isStealth}
            className={`btn btn-xs h-6 gap-1 rounded-sm px-2 font-mono text-[10px] ${
              isStealth
                ? 'border border-primary/60 bg-primary/15 text-primary font-semibold'
                : 'btn-ghost text-base-content/80 hover:bg-base-300/70'
            }`}
          >
            <UiIcon icon={isStealth ? Eye : EyeOff} className="h-3 w-3" decorative />
            <span>{isStealth ? '[UI: STEALTH]' : 'Stealth'}</span>
          </button>

          <button
            className="btn btn-ghost btn-xs h-6 gap-1 rounded-sm text-primary px-1.5"
            title="GitHub Copilot"
            onClick={() => onFocusToolWindow('console')}
          >
            <UiIcon icon={Sparkles} ascii="[AI]" className="h-3.5 w-3.5" />
          </button>

          <button
            className="btn btn-ghost btn-xs h-6 gap-1 rounded-sm px-1.5 hidden sm:inline-flex"
            title="Live Share"
          >
            <UiIcon icon={Share2} className="h-3 w-3 opacity-75" decorative />
            <span className="text-[11px] font-normal">Live Share</span>
          </button>

          <button
            className="btn btn-ghost btn-xs h-6 w-6 p-0 rounded-sm hidden lg:inline-flex"
            title="Send Feedback"
          >
            <UiIcon icon={MessageSquarePlus} ascii="[+]" className="h-3.5 w-3.5 opacity-75" />
          </button>

          <div className="dropdown dropdown-end">
            <button tabIndex={0} className="btn btn-ghost btn-xs h-6 gap-0.5 rounded-sm px-1.5" title="Switch VS 2026 Theme">
              <UiIcon icon={Palette} ascii="[THM]" className="h-3.5 w-3.5 opacity-80" />
              <UiIcon icon={ChevronDown} className="h-2.5 w-2.5 opacity-60" decorative />
            </button>
            <ul tabIndex={0} className="dropdown-content menu z-50 w-44 rounded-box border border-base-300 bg-base-200 p-1 shadow-xl">
              <li><a onClick={() => onChangeTheme('vs2026-dark')}>Dark (Fluent)</a></li>
              <li><a onClick={() => onChangeTheme('vs2026-tinted')}>Cool Breeze Purple</a></li>
              <li><a onClick={() => onChangeTheme('vs2026-light')}>Light (Fluent)</a></li>
            </ul>
          </div>

          {currentUser ? (
            <div className="dropdown dropdown-end">
              <button
                tabIndex={0}
                className="btn btn-ghost btn-xs h-6 gap-1.5 rounded-sm px-1.5"
                title={`Signed in as ${currentUser.displayName} (@${currentUser.username})`}
              >
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-content">
                  {initials}
                </span>
                <span className="hidden lg:inline text-[11px] font-normal max-w-24 truncate">
                  {currentUser.displayName}
                </span>
              </button>
              <ul
                tabIndex={0}
                className="dropdown-content menu z-50 w-56 rounded-box border border-base-300 bg-base-200 p-1.5 shadow-xl"
              >
                <li className="menu-title text-[11px] px-2 py-1">
                  <div className="font-semibold text-base-content">{currentUser.displayName}</div>
                  <div className="text-[10px] font-normal opacity-70">{currentUser.email}</div>
                </li>
                <li>
                  <a onClick={onLogout} className="text-error gap-2">
                    <UiIcon icon={LogOut} ascii="[OUT]" className="h-3.5 w-3.5" />
                    <span>Sign out</span>
                  </a>
                </li>
              </ul>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="btn btn-ghost btn-xs h-6 gap-1 rounded-sm px-2 text-primary font-medium"
              title="Sign in or create an independent AveroVerse account"
            >
              <UiIcon icon={UserCircle2} className="h-3.5 w-3.5" decorative />
              <span className="text-[11px]">{isStealth ? '[Sign in]' : 'Sign in'}</span>
            </button>
          )}
        </div>

        {/* Windows 11 Fluent Caption Buttons */}
        <div className="hidden sm:flex h-full items-center border-l border-base-300/60">
          <button
            className="flex h-full w-9 items-center justify-center hover:bg-base-300/70 transition-colors"
            title="Minimize"
            aria-label="Minimize"
          >
            <UiIcon icon={Minus} ascii="_" className="h-3 w-3 opacity-75" />
          </button>
          <button
            className="flex h-full w-9 items-center justify-center hover:bg-base-300/70 transition-colors"
            title="Restore Down"
            aria-label="Restore Down"
          >
            <UiIcon icon={Square} ascii="[]" className="h-2.5 w-2.5 opacity-75" />
          </button>
          <button
            className="flex h-full w-9 items-center justify-center hover:bg-error hover:text-error-content transition-colors"
            title="Close"
            aria-label="Close"
          >
            <UiIcon icon={X} ascii="x" className="h-3.5 w-3.5 opacity-75" />
          </button>
        </div>
      </div>
    </header>
  );
}
