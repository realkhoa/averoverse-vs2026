import { useState } from 'react';
import { AlertCircle, AlertTriangle, Info, Terminal, FileText, RefreshCw, X } from 'lucide-react';
import type { DiagnosticItem, ServerLogItem } from '../../shared/types';
import { useStealthFormatter } from '../utils/stealthText';
import { UiIcon } from './StealthPrimitives';

/**
 * @file src/components/BottomToolDock.tsx
 * @brief Visual Studio 2026 bottom tool dock hosting Error List, Output (Global Server Logs & Build), and Package Manager Console.
 */

export type BottomTab = 'errors' | 'output' | 'console';

export interface BottomToolDockProps {
  /** Active bottom tool window tab. */
  activeTab: BottomTab;
  /** Callback to switch active bottom tab. */
  onChangeTab: (tab: BottomTab) => void;
  /** Diagnostic entries shown in Error List. */
  diagnostics: DiagnosticItem[];
  /** Local Build/IDE log lines shown in the Output window. */
  outputLines: string[];
  /** Global server-wide activity logs fetched from Cloudflare D1. */
  serverLogs?: ServerLogItem[];
  /** Callback to manually refresh global server logs. */
  onRefreshServerLogs?: () => void;
  /** Buffer lines shown in Package Manager Console. */
  consoleLines: string[];
  /** Callback to execute a Package Manager Console command. */
  onRunConsoleCommand: (command: string) => Promise<void>;
  /** Optional callback to hide/collapse the bottom tool dock. */
  onClose?: () => void;
}

/**
 * @brief Renders the Visual Studio 2026 bottom tool windows (Error List, Output, Package Manager Console).
 * @param props Component properties.
 * @return Bottom dock section element.
 */
export function BottomToolDock({
  activeTab,
  onChangeTab,
  diagnostics,
  outputLines,
  serverLogs = [],
  onRefreshServerLogs,
  consoleLines,
  onRunConsoleCommand,
  onClose,
}: BottomToolDockProps) {
  const fmtUi = useStealthFormatter();
  const [commandInput, setCommandInput] = useState('');
  const [isRunningCmd, setIsRunningCmd] = useState(false);
  const [outputSource, setOutputSource] = useState<'server' | 'build'>('server');

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;
  const messageCount = diagnostics.filter((d) => d.severity === 'message').length;

  /**
   * @brief Submits the console command form to the Worker backend.
   * @param e Form submit event.
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commandInput.trim();
    if (!trimmed || isRunningCmd) return;
    setIsRunningCmd(true);
    setCommandInput('');
    try {
      await onRunConsoleCommand(trimmed);
    } finally {
      setIsRunningCmd(false);
    }
  };

  return (
    <section className="flex h-48 shrink-0 flex-col border-t border-base-300 bg-base-200">
      {/* Header & Tabs */}
      <div className="flex h-7 items-center justify-between border-b border-base-300 px-2 text-[11px]">
        <div className="flex items-center gap-1">
          <button
            className={`flex items-center gap-1.5 rounded-sm px-2 py-0.5 ${
              activeTab === 'errors' ? 'bg-base-100 font-semibold text-primary' : 'opacity-75 hover:opacity-100'
            }`}
            onClick={() => onChangeTab('errors')}
          >
            <UiIcon icon={AlertCircle} ascii="[ERR]" className="h-3 w-3 text-error" />
            <span>Error List</span>
            <span className="badge badge-xs badge-ghost">{diagnostics.length}</span>
          </button>

          <button
            className={`flex items-center gap-1.5 rounded-sm px-2 py-0.5 ${
              activeTab === 'output' ? 'bg-base-100 font-semibold text-primary' : 'opacity-75 hover:opacity-100'
            }`}
            onClick={() => onChangeTab('output')}
          >
            <UiIcon icon={FileText} className="h-3 w-3" decorative />
            <span>Output</span>
          </button>

          <button
            className={`flex items-center gap-1.5 rounded-sm px-2 py-0.5 ${
              activeTab === 'console' ? 'bg-base-100 font-semibold text-primary' : 'opacity-75 hover:opacity-100'
            }`}
            onClick={() => onChangeTab('console')}
          >
            <UiIcon icon={Terminal} ascii=">" className="h-3 w-3 text-accent" />
            <span>Package Manager Console</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'output' && (
            <div className="flex items-center gap-1.5 text-[10px]">
              <span className="opacity-65 hidden sm:inline">Show output from:</span>
              <select
                aria-label="Show output from"
                value={outputSource}
                onChange={(e) => setOutputSource(e.target.value as 'server' | 'build')}
                className="select select-xs h-5 min-h-0 rounded-sm border-base-300 bg-base-100 text-[10px] pr-5"
              >
                <option value="server">Server Activity (All Users)</option>
                <option value="build">Build &amp; Local IDE</option>
              </select>
              {outputSource === 'server' && onRefreshServerLogs && (
                <button
                  type="button"
                  onClick={onRefreshServerLogs}
                  className="btn btn-ghost btn-xs h-5 w-5 p-0 rounded-sm"
                  title="Refresh global server logs"
                >
                  <UiIcon icon={RefreshCw} ascii="[~]" className="h-3 w-3 opacity-75" />
                </button>
              )}
            </div>
          )}

          {activeTab === 'errors' && (
            <div className="hidden sm:flex items-center gap-2 text-[10px]">
              <span className="flex items-center gap-1 text-error">
                <UiIcon icon={AlertCircle} ascii="[E]" className="h-3 w-3" /> {errorCount} Errors
              </span>
              <span className="flex items-center gap-1 text-warning">
                <UiIcon icon={AlertTriangle} ascii="[W]" className="h-3 w-3" /> {warningCount} Warnings
              </span>
              <span className="flex items-center gap-1 text-info">
                <UiIcon icon={Info} ascii="[I]" className="h-3 w-3" /> {messageCount} Messages
              </span>
            </div>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="btn btn-ghost btn-xs h-5 w-5 p-0 rounded-sm opacity-70 hover:opacity-100"
              title="Hide Output / Bottom Panel (View -> Output)"
              aria-label="Hide Output panel"
            >
              <UiIcon icon={X} ascii="[x]" className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto bg-base-100 text-xs">
        {activeTab === 'errors' && (
          <table className="table table-xs w-full">
            <thead className="bg-base-200/70 text-[11px]">
              <tr>
                <th className="w-8"></th>
                <th className="w-20">Code</th>
                <th>Description</th>
                <th className="w-36">Project</th>
                <th className="w-44">File</th>
                <th className="w-14">Line</th>
              </tr>
            </thead>
            <tbody>
              {diagnostics.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center opacity-60 py-4">
                    No errors, warnings, or messages.
                  </td>
                </tr>
              ) : (
                diagnostics.map((item) => (
                  <tr key={item.id} className="hover:bg-base-200/50 text-[11px]">
                    <td>
                      {item.severity === 'error' && <UiIcon icon={AlertCircle} ascii="[ERR]" className="h-3.5 w-3.5 text-error" />}
                      {item.severity === 'warning' && <UiIcon icon={AlertTriangle} ascii="[WRN]" className="h-3.5 w-3.5 text-warning" />}
                      {item.severity === 'message' && <UiIcon icon={Info} ascii="[INF]" className="h-3.5 w-3.5 text-info" />}
                    </td>
                    <td className="font-mono">{item.code}</td>
                    <td>{fmtUi(item.description)}</td>
                    <td className="opacity-80">{item.project}</td>
                    <td className="font-mono opacity-80">{item.file}</td>
                    <td className="font-mono">{item.line}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {activeTab === 'output' && (
          outputSource === 'server' ? (
            <div className="p-2 font-mono text-[11px] leading-5 select-text space-y-0.5">
              {serverLogs.length === 0 ? (
                <div className="opacity-60">Waiting for global server activity logs...</div>
              ) : (
                serverLogs.map((log) => (
                  <div key={log.id} className="flex flex-wrap items-baseline gap-1.5 hover:bg-base-200/50 px-1 rounded-sm">
                    <span className="opacity-45 shrink-0">
                      [
                      {new Date(log.createdAt).toLocaleTimeString('en-US', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                        hour12: false,
                      })}
                      ]
                    </span>
                    <span className="opacity-55 shrink-0">[{log.colo}]</span>
                    <span className="text-primary font-semibold shrink-0">{log.actor}</span>
                    <span
                      className={`shrink-0 uppercase text-[10px] font-semibold ${
                        log.category === 'auth'
                          ? 'text-warning'
                          : log.category === 'chat'
                            ? 'text-info'
                            : log.category === 'garden'
                              ? 'text-success'
                              : 'text-accent'
                      }`}
                    >
                      [{log.category}:{log.action}]
                    </span>
                    <span className="text-base-content/90 break-words">{fmtUi(log.detail)}</span>
                  </div>
                ))
              )}
            </div>
          ) : (
            <pre className="p-2.5 font-mono text-[11px] leading-5 text-base-content/90 whitespace-pre-wrap select-text">
              {fmtUi(outputLines.join('\n'))}
            </pre>
          )
        )}

        {activeTab === 'console' && (
          <div className="flex h-full flex-col justify-between p-2.5 font-mono text-[11px]">
            <div className="flex-1 overflow-y-auto whitespace-pre-wrap leading-5 text-base-content/90 select-text">
              {fmtUi(consoleLines.join('\n'))}
            </div>
            <form onSubmit={handleSubmit} className="mt-1.5 flex items-center gap-1.5 border-t border-base-300 pt-1.5">
              <span className="font-bold text-primary">PM&gt;</span>
              <input
                type="text"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                placeholder="Type Get-WorkerHealth, Get-Projects, Get-Routes, or Help..."
                className="flex-1 bg-transparent outline-none text-base-content"
                disabled={isRunningCmd}
              />
            </form>
          </div>
        )}
      </div>
    </section>
  );
}
