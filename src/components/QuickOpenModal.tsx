/**
 * @file src/components/QuickOpenModal.tsx
 * @brief Visual Studio 2026 Quick Open command palette (`Ctrl+P`) for files, stock tickers, and IDE commands.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Command, FileCode2, Search, TrendingUp, X } from 'lucide-react';
import type { SolutionNode } from '../../shared/types';
import { DEFAULT_BOARD_SYMBOLS } from '../../shared/vpsParser';
import { useStealthFormatter } from '../utils/stealthText';
import { UiIcon } from './StealthPrimitives';

export interface QuickOpenCommand {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly run: () => void;
}

export interface QuickOpenModalProps {
  /** Controls modal visibility. */
  readonly isOpen: boolean;
  /** Closes modal cleanly. */
  readonly onClose: () => void;
  /** Solution Explorer tree root used to index all openable workspace files. */
  readonly root: SolutionNode | null;
  /** Callback opening a selected file node. */
  readonly onOpenFile: (node: SolutionNode) => void;
  /** Callback jumping directly to a stock symbol inside Stock or QuickAccess. */
  readonly onJumpStock: (symbol: string) => void;
  /** Optional list of built-in IDE shell commands (theme, bottom dock, etc.). */
  readonly commands?: readonly QuickOpenCommand[];
}

/**
 * @brief Flattens all file nodes from a SolutionNode tree cleanly.
 * @param node Current root node.
 * @return Flat array of file SolutionNodes.
 */
export function collectFileNodes(node: SolutionNode | null): SolutionNode[] {
  if (!node) return [];
  if (node.kind === 'file') return [node];
  const out: SolutionNode[] = [];
  for (const child of node.children ?? []) {
    out.push(...collectFileNodes(child));
  }
  return out;
}

/**
 * @brief Renders a VS-style Quick Open palette supporting files, stock symbols, and IDE actions.
 * @param props Component properties.
 * @return Modal JSX element or null when closed.
 */
export function QuickOpenModal({
  isOpen,
  onClose,
  root,
  onOpenFile,
  onJumpStock,
  commands = [],
}: QuickOpenModalProps) {
  const fmtUi = useStealthFormatter();
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const files = useMemo(() => collectFileNodes(root), [root]);

  const results = useMemo(() => {
    const q = query.trim();
    const lower = q.toLowerCase();
    const isCommandMode = q.startsWith('>');
    const items: Array<{
      key: string;
      kind: 'file' | 'stock' | 'cmd';
      title: string;
      subtitle: string;
      action: () => void;
    }> = [];

    if (!isCommandMode) {
      for (const file of files) {
        if (!lower || file.name.toLowerCase().includes(lower) || file.path.toLowerCase().includes(lower)) {
          items.push({
            key: `file:${file.id}`,
            kind: 'file',
            title: file.name,
            subtitle: file.path,
            action: () => {
              onOpenFile(file);
              onClose();
            },
          });
        }
      }

      const upper = q.toUpperCase().replace(/[^A-Z0-9]/g, '');
      const stockCandidates =
        upper.length >= 2 && upper.length <= 5
          ? Array.from(new Set([upper, ...DEFAULT_BOARD_SYMBOLS.filter((s) => s.includes(upper))]))
          : DEFAULT_BOARD_SYMBOLS.slice(0, 6);

      if (q.length === 0 || upper.length >= 2) {
        for (const sym of stockCandidates.slice(0, 5)) {
          items.push({
            key: `stock:${sym}`,
            kind: 'stock',
            title: `Soi mã chứng khoán ${sym}`,
            subtitle: `Mở StockRealtime -> ${sym}`,
            action: () => {
              onJumpStock(sym);
              onClose();
            },
          });
        }
      }
    }

    const cmdFilter = isCommandMode ? lower.slice(1).trim() : lower;
    for (const cmd of commands) {
      if (!cmdFilter || cmd.label.toLowerCase().includes(cmdFilter) || cmd.detail.toLowerCase().includes(cmdFilter)) {
        items.push({
          key: `cmd:${cmd.id}`,
          kind: 'cmd',
          title: cmd.label,
          subtitle: cmd.detail,
          action: () => {
            cmd.run();
            onClose();
          },
        });
      }
    }

    return items.slice(0, 14);
  }, [commands, files, onClose, onJumpStock, onOpenFile, query]);

  useEffect(() => {
    setSelectedIdx((idx) => (results.length === 0 ? 0 : Math.min(idx, results.length - 1)));
  }, [results.length]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-16 px-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-md border border-base-300 bg-base-200 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-base-300 bg-base-100 px-3 py-2">
          <UiIcon icon={Search} ascii="[?]" className="h-4 w-4 text-primary shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIdx((i) => (results.length ? (i + 1) % results.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIdx((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
              } else if (e.key === 'Enter' && results[selectedIdx]) {
                e.preventDefault();
                results[selectedIdx].action();
              }
            }}
            placeholder="Tìm file (Converter.tsx), nhập mã CK (FPT, VIC...) hoặc > lệnh IDE..."
            className="w-full bg-transparent text-xs text-base-content outline-none placeholder:opacity-50"
          />
          <button type="button" onClick={onClose} className="btn btn-ghost btn-xs h-5 w-5 p-0">
            <UiIcon icon={X} ascii="[x]" className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-base-300/40">
          {results.length === 0 ? (
            <div className="p-4 text-center text-xs opacity-60">Không tìm thấy kết quả phù hợp.</div>
          ) : (
            results.map((item, idx) => (
              <button
                key={item.key}
                type="button"
                onClick={item.action}
                onMouseEnter={() => setSelectedIdx(idx)}
                className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                  idx === selectedIdx ? 'bg-primary/20 text-base-content' : 'hover:bg-base-300/40'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {item.kind === 'file' && <UiIcon icon={FileCode2} ascii="[TS]" className="h-3.5 w-3.5 text-info shrink-0" />}
                  {item.kind === 'stock' && <UiIcon icon={TrendingUp} ascii="[STK]" className="h-3.5 w-3.5 text-success shrink-0" />}
                  {item.kind === 'cmd' && <UiIcon icon={Command} ascii="[CMD]" className="h-3.5 w-3.5 text-warning shrink-0" />}
                  <span className="font-medium truncate">{item.title}</span>
                </div>
                <span className="font-mono text-[10px] opacity-60 truncate">{item.subtitle}</span>
              </button>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-base-300 bg-base-200 px-3 py-1 text-[10px] opacity-60">
          <span>{fmtUi('↑↓ Di chuyển · Enter để mở · Esc để đóng')}</span>
          <span>Ctrl+P Quick Open</span>
        </div>
      </div>
    </div>
  );
}
