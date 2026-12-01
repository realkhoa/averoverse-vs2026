import { Cloud, GitBranch, Package, Server, Wrench, CheckCircle2, X } from 'lucide-react';
import type { WorkerHealthResponse } from '../../shared/types';

/**
 * @file src/components/LeftToolDock.tsx
 * @brief Visual Studio 2026 left dockable tool window (Toolbox, Server Explorer, Git Changes).
 */

export type LeftTab = 'toolbox' | 'server' | 'git';

export interface LeftToolDockProps {
  /** Currently active left tool tab. */
  activeTab: LeftTab;
  /** Callback to switch left tool tab. */
  onChangeTab: (tab: LeftTab) => void;
  /** Live health data from the Cloudflare Worker backend. */
  workerHealth: WorkerHealthResponse | null;
  /** Callback to re-ping the Worker health endpoint. */
  onPingWorker: () => void;
  /** Optional callback to hide/collapse the left tool dock. */
  onClose?: () => void;
}

const TOOLBOX_ITEMS = [
  'DaisyUI Button (Fluent)',
  'DaisyUI Modal Dialog',
  'Cloudflare Worker Route',
  'D1 SQLite Binding',
  'KV Namespace Store',
  'R2 Object Bucket',
];

/**
 * @brief Renders the Visual Studio 2026 left dockable panel with bottom tab strip.
 * @param props Component properties.
 * @return Left tool dock aside element.
 */
export function LeftToolDock({
  activeTab,
  onChangeTab,
  workerHealth,
  onPingWorker,
  onClose,
}: LeftToolDockProps) {
  return (
    <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-base-300 bg-base-200">
      {/* Header */}
      <div className="flex h-7 items-center justify-between border-b border-base-300 px-2.5 text-[11px] font-semibold">
        <span>
          {activeTab === 'toolbox' && 'Toolbox'}
          {activeTab === 'server' && 'Server Explorer'}
          {activeTab === 'git' && 'Git Changes'}
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-xs h-5 w-5 p-0 rounded-sm opacity-70 hover:opacity-100"
            title="Ẩn bảng bên trái (mở lại ở thanh dọc bên trái)"
            aria-label="Hide Left Tool Dock"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-2 text-xs">
        {activeTab === 'toolbox' && (
          <div className="space-y-1">
            <div className="text-[11px] font-semibold opacity-70 px-1 pb-1">
              AveroVerse Components
            </div>
            {TOOLBOX_ITEMS.map((item) => (
              <div
                key={item}
                className="flex items-center gap-2 rounded-sm px-2 py-1 hover:bg-base-300/70 cursor-grab text-[11px]"
              >
                <Wrench className="h-3 w-3 text-primary shrink-0" />
                <span className="truncate">{item}</span>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'server' && (
          <div className="space-y-2.5 text-[11px]">
            <div className="rounded-box border border-base-300 bg-base-100 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold flex items-center gap-1.5">
                  <Cloud className="h-3.5 w-3.5 text-info" />
                  Cloudflare Worker
                </span>
                <span className={`badge badge-xs ${workerHealth?.ok ? 'badge-success' : 'badge-warning'}`}>
                  {workerHealth?.ok ? 'Online' : 'Checking'}
                </span>
              </div>
              <div className="opacity-75">Runtime: {workerHealth?.runtime ?? 'V8 Isolate'}</div>
              <div className="opacity-75">Edge Colo: {workerHealth?.colo ?? '---'}</div>
              <div className="opacity-75">IDE: {workerHealth?.ideVersion ?? 'VS 2026'}</div>
              <button className="btn btn-primary btn-xs w-full mt-1" onClick={onPingWorker}>
                Ping /api/health
              </button>
            </div>
          </div>
        )}

        {activeTab === 'git' && (
          <div className="space-y-2 text-[11px]">
            <div className="flex items-center gap-1.5 font-semibold">
              <GitBranch className="h-3.5 w-3.5 text-primary" />
              <span>main</span>
            </div>
            <div className="rounded-box border border-base-300 bg-base-100 p-2 flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" />
              <span className="opacity-80">Working tree clean</span>
            </div>
          </div>
        )}
      </div>

      {/* Classic VS Bottom Tab Strip */}
      <div className="flex h-7 items-center border-t border-base-300 bg-base-300/40 px-1 gap-0.5 text-[11px]">
        <button
          className={`flex items-center gap-1 rounded-sm px-2 py-0.5 ${
            activeTab === 'toolbox' ? 'bg-base-100 font-semibold text-primary' : 'opacity-75 hover:opacity-100'
          }`}
          onClick={() => onChangeTab('toolbox')}
        >
          <Package className="h-3 w-3" />
          <span>Toolbox</span>
        </button>
        <button
          className={`flex items-center gap-1 rounded-sm px-2 py-0.5 ${
            activeTab === 'server' ? 'bg-base-100 font-semibold text-primary' : 'opacity-75 hover:opacity-100'
          }`}
          onClick={() => onChangeTab('server')}
        >
          <Server className="h-3 w-3" />
          <span>Server</span>
        </button>
        <button
          className={`flex items-center gap-1 rounded-sm px-2 py-0.5 ${
            activeTab === 'git' ? 'bg-base-100 font-semibold text-primary' : 'opacity-75 hover:opacity-100'
          }`}
          onClick={() => onChangeTab('git')}
        >
          <GitBranch className="h-3 w-3" />
          <span>Git</span>
        </button>
      </div>
    </aside>
  );
}
