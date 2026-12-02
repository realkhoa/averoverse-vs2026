import {
  ArrowLeft,
  ArrowRight,
  Save,
  SaveAll,
  Undo2,
  Redo2,
  Play,
  Square,
  Flame,
  Hammer,
  RotateCcw,
  Trash2,
  StepForward,
  CornerDownRight,
  ChevronDown,
  FolderOpen,
  Search,
} from 'lucide-react';
import { UiDivider, UiIcon } from './StealthPrimitives';

/**
 * @file src/components/StandardToolbar.tsx
 * @brief Visual Studio 2026 Standard and Debug Toolbar with Solution Configuration, Platform, and Debug controls.
 */

export interface StandardToolbarProps {
  /** Available build configurations (e.g. ['Debug', 'Release']). */
  configurations: string[];
  /** Currently selected configuration. */
  selectedConfig: string;
  /** Callback when configuration changes. */
  onChangeConfig: (config: string) => void;
  /** Available target platforms (e.g. ['Any CPU', 'x64']). */
  platforms: string[];
  /** Currently selected platform. */
  selectedPlatform: string;
  /** Callback when platform changes. */
  onChangePlatform: (platform: string) => void;
  /** Whether a build is currently running. */
  isBuilding: boolean;
  /** Whether debugging is currently active. */
  isDebugging: boolean;
  /** Callback to start or stop debugging. */
  onToggleDebug: () => void;
  /** Callback to trigger Build / Rebuild / Clean. */
  onBuildAction: (action: 'Build' | 'Rebuild' | 'Clean') => void;
  /** Callback to save the active file. */
  onSaveActive: () => void;
  /** Whether the active file has unsaved changes. */
  hasDirtyFile: boolean;
}

/**
 * @brief Renders the Visual Studio 2026 Standard & Debug Toolbar below the menu bar.
 * @param props Component properties.
 * @return Toolbar container element.
 */
export function StandardToolbar({
  configurations,
  selectedConfig,
  onChangeConfig,
  platforms,
  selectedPlatform,
  onChangePlatform,
  isBuilding,
  isDebugging,
  onToggleDebug,
  onBuildAction,
  onSaveActive,
  hasDirtyFile,
}: StandardToolbarProps) {
  return (
    <div className="flex h-8 items-center gap-1 border-b border-base-300 bg-base-200 px-2 text-xs overflow-x-auto">
      {/* Navigation & File Actions */}
      <div className="flex items-center gap-0.5">
        <button className="btn btn-ghost btn-xs h-6 w-6 p-0 rounded-sm" title="Navigate Backward (Ctrl+-)">
          <UiIcon icon={ArrowLeft} ascii="[<-]" className="h-3.5 w-3.5 opacity-70" />
        </button>
        <button className="btn btn-ghost btn-xs h-6 w-6 p-0 rounded-sm" title="Navigate Forward (Ctrl+Shift+-)">
          <UiIcon icon={ArrowRight} ascii="[->]" className="h-3.5 w-3.5 opacity-70" />
        </button>
        <button className="btn btn-ghost btn-xs h-6 w-6 p-0 rounded-sm hidden sm:inline-flex" title="Open File (Ctrl+O)">
          <UiIcon icon={FolderOpen} ascii="[O]" className="h-3.5 w-3.5 text-warning/90" />
        </button>
        <button
          className={`btn btn-ghost btn-xs h-6 w-6 p-0 rounded-sm ${hasDirtyFile ? 'text-primary' : ''}`}
          title="Save (Ctrl+S)"
          onClick={onSaveActive}
        >
          <UiIcon icon={Save} ascii="[S]" className="h-3.5 w-3.5" />
        </button>
        <button
          className="btn btn-ghost btn-xs h-6 w-6 p-0 rounded-sm hidden sm:inline-flex"
          title="Save All (Ctrl+Shift+S)"
          onClick={onSaveActive}
        >
          <UiIcon icon={SaveAll} ascii="[SA]" className="h-3.5 w-3.5 opacity-80" />
        </button>
      </div>

      <UiDivider orientation="vertical" className="h-4 w-px bg-base-300 mx-0.5 hidden md:block" />

      {/* Undo / Redo / Find */}
      <div className="hidden md:flex items-center gap-0.5">
        <button className="btn btn-ghost btn-xs h-6 w-6 p-0 rounded-sm" title="Undo (Ctrl+Z)">
          <UiIcon icon={Undo2} ascii="[U]" className="h-3.5 w-3.5 opacity-70" />
        </button>
        <button className="btn btn-ghost btn-xs h-6 w-6 p-0 rounded-sm" title="Redo (Ctrl+Y)">
          <UiIcon icon={Redo2} ascii="[R]" className="h-3.5 w-3.5 opacity-70" />
        </button>
        <button className="btn btn-ghost btn-xs h-6 w-6 p-0 rounded-sm" title="Find in Files (Ctrl+Shift+F)">
          <UiIcon icon={Search} ascii="[F]" className="h-3.5 w-3.5 opacity-70" />
        </button>
      </div>

      <UiDivider orientation="vertical" />

      {/* Solution Configuration & Platform Dropdowns */}
      <div className="flex items-center gap-1">
        <select
          aria-label="Solution Configuration"
          className="select select-xs h-6 min-h-0 rounded-sm border-base-300 bg-base-100 text-[11px] pr-6"
          value={selectedConfig}
          onChange={(e) => onChangeConfig(e.target.value)}
        >
          {configurations.map((cfg) => (
            <option key={cfg} value={cfg}>
              {cfg}
            </option>
          ))}
        </select>

        <select
          aria-label="Solution Platform"
          className="select select-xs h-6 min-h-0 rounded-sm border-base-300 bg-base-100 text-[11px] pr-6"
          value={selectedPlatform}
          onChange={(e) => onChangePlatform(e.target.value)}
        >
          {platforms.map((plat) => (
            <option key={plat} value={plat}>
              {plat}
            </option>
          ))}
        </select>
      </div>

      {/* Start Debugging Split Button */}
      <div className="flex items-center gap-0.5">
        <button
          className={`btn btn-xs h-6 gap-1.5 rounded-sm font-normal px-2 ${
            isDebugging ? 'btn-error text-error-content' : 'btn-ghost hover:bg-base-300'
          }`}
          onClick={onToggleDebug}
          title={isDebugging ? 'Stop Debugging (Shift+F5)' : 'Start Debugging (F5)'}
        >
          {isDebugging ? (
            <>
              <UiIcon icon={Square} ascii="[#]" className="h-3 w-3 fill-current" />
              <span className="text-[11px]">Stop</span>
            </>
          ) : (
            <>
              <UiIcon icon={Play} ascii="[>]" className="h-3 w-3 fill-success text-success" />
              <span className="text-[11px]">AveroVerse.Worker</span>
              <UiIcon icon={ChevronDown} className="h-2.5 w-2.5 opacity-60" decorative />
            </>
          )}
        </button>

        <button
          className="btn btn-ghost btn-xs h-6 w-6 p-0 rounded-sm"
          title="Start Without Debugging (Ctrl+F5)"
          onClick={() => onBuildAction('Build')}
        >
          <UiIcon icon={Play} ascii="[>]" className="h-3 w-3 text-success" />
        </button>

        <button
          className="btn btn-ghost btn-xs h-6 w-6 p-0 rounded-sm text-warning"
          title="Hot Reload (Alt+F10)"
          onClick={() => onBuildAction('Build')}
        >
          <UiIcon icon={Flame} ascii="[HR]" className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Step Controls (highlighted when Debugging) */}
      <div className="hidden lg:flex items-center gap-0.5">
        <button
          className="btn btn-ghost btn-xs h-6 w-6 p-0 rounded-sm"
          disabled={!isDebugging}
          title="Step Into (F11)"
        >
          <UiIcon icon={CornerDownRight} ascii="[v]" className="h-3.5 w-3.5 text-info" />
        </button>
        <button
          className="btn btn-ghost btn-xs h-6 w-6 p-0 rounded-sm"
          disabled={!isDebugging}
          title="Step Over (F10)"
        >
          <UiIcon icon={StepForward} ascii="[>>]" className="h-3.5 w-3.5 text-info" />
        </button>
      </div>

      <UiDivider orientation="vertical" />

      {/* Build Actions */}
      <div className="flex items-center gap-0.5">
        <button
          className="btn btn-ghost btn-xs h-6 gap-1 px-2 rounded-sm"
          disabled={isBuilding}
          onClick={() => onBuildAction('Build')}
          title="Build Solution (Ctrl+Shift+B)"
        >
          <UiIcon icon={Hammer} ascii="[BLD]" className={`h-3 w-3 ${isBuilding ? 'animate-spin text-primary' : 'text-info'}`} />
          <span className="hidden md:inline text-[11px] font-normal">
            {isBuilding ? 'Building...' : 'Build'}
          </span>
        </button>
        <button
          className="btn btn-ghost btn-xs h-6 gap-1 px-1.5 rounded-sm"
          disabled={isBuilding}
          onClick={() => onBuildAction('Rebuild')}
          title="Rebuild Solution"
        >
          <UiIcon icon={RotateCcw} ascii="[RB]" className="h-3 w-3 opacity-80" />
        </button>
        <button
          className="btn btn-ghost btn-xs h-6 gap-1 px-1.5 rounded-sm"
          disabled={isBuilding}
          onClick={() => onBuildAction('Clean')}
          title="Clean Solution"
        >
          <UiIcon icon={Trash2} ascii="[CLN]" className="h-3 w-3 opacity-80" />
        </button>
      </div>
    </div>
  );
}
