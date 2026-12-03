import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FileCode2,
  FileJson,
  Boxes,
  Layers,
  RefreshCw,
  Minimize2,
  Search,
  Home,
  Eye,
  ArrowLeftRight,
  Pin,
  X,
} from 'lucide-react';
import type { SolutionNode } from '../../shared/types';
import { useUiMode } from '../utils/uiMode';
import { UiIcon } from './StealthPrimitives';

/**
 * @file src/components/SolutionExplorer.tsx
 * @brief Visual Studio 2026 Solution Explorer tool window with classic toolbar, search, and tree.
 */

export interface SolutionExplorerProps {
  /** Root solution node returned by the Worker API. */
  root: SolutionNode | null;
  /** Currently selected node ID. */
  selectedNodeId: string | null;
  /** Callback when a node is selected (updates Properties window). */
  onSelectNode: (node: SolutionNode) => void;
  /** Callback when a file node is opened in the Editor Well. */
  onOpenFile: (node: SolutionNode) => void;
  /** Callback to refresh the solution tree from the Worker API. */
  onRefresh: () => void;
  /** Optional callback to auto-hide Solution Explorer. */
  onToggleCollapse?: () => void;
}

/**
 * @brief Chooses the appropriate icon for a SolutionNode based on its kind and language.
 * @param node Solution tree node.
 * @param isExpanded Whether the node is currently expanded.
 * @return Icon JSX element.
 */
function NodeIcon({ node, isExpanded }: { node: SolutionNode; isExpanded: boolean }) {
  if (node.kind === 'solution') {
    return <UiIcon icon={Layers} ascii="[SLN]" className="h-3.5 w-3.5 shrink-0 text-primary" />;
  }
  if (node.kind === 'project') {
    return <UiIcon icon={Boxes} ascii="[PRJ]" className="h-3.5 w-3.5 shrink-0 text-accent" />;
  }
  if (node.kind === 'folder') {
    return isExpanded ? (
      <UiIcon icon={FolderOpen} ascii="[DIR-]" className="h-3.5 w-3.5 shrink-0 text-warning" />
    ) : (
      <UiIcon icon={Folder} ascii="[DIR+]" className="h-3.5 w-3.5 shrink-0 text-warning" />
    );
  }
  if (node.language === 'json') {
    return <UiIcon icon={FileJson} ascii="[JSN]" className="h-3.5 w-3.5 shrink-0 text-warning" />;
  }
  return <UiIcon icon={FileCode2} ascii="[TS]" className="h-3.5 w-3.5 shrink-0 text-info" />;
}

/**
 * @brief Checks if a SolutionNode or any of its descendants match a search filter.
 * @param node Node to test.
 * @param query Lowercase search query.
 * @return True if the node or any descendant matches.
 */
function matchesFilter(node: SolutionNode, query: string): boolean {
  if (!query) return true;
  if (node.name.toLowerCase().includes(query)) return true;
  return (node.children ?? []).some((child) => matchesFilter(child, query));
}

/**
 * @brief Renders the Visual Studio 2026 Solution Explorer pane.
 * @param props Component properties.
 * @return Solution Explorer panel element.
 */
export function SolutionExplorer({
  root,
  selectedNodeId,
  onSelectNode,
  onOpenFile,
  onRefresh,
  onToggleCollapse,
}: SolutionExplorerProps) {
  const { isStealth } = useUiMode();
  const [filter, setFilter] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () =>
      new Set([
        'sln-averoverse',
        'proj-web',
        'proj-worker',
        'proj-tests',
        'folder-events',
        'folder-pages',
        'folder-pokemon',
        'folder-bistro',
        'folder-garden',
        'folder-bida',
        'folder-stock',
        'folder-shell',
      ]),
  );

  /**
   * @brief Toggles expansion state for a container node.
   * @param id Node ID to toggle.
   */
  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  /**
   * @brief Collapses all nodes except the root solution node.
   */
  const collapseAll = () => {
    setExpandedIds(root ? new Set([root.id]) : new Set());
  };

  const normalizedFilter = filter.trim().toLowerCase();

  /**
   * @brief Recursively renders a SolutionNode and its visible children with full-depth ASCII tree connectors in Stealth Mode.
   * @param node Current node to render.
   * @param depth Nesting depth for indentation.
   * @param isLast Whether this node is the last visible sibling at its level.
   * @param ancestorContinues Flags tracking which ancestor levels still have remaining siblings (`|  ` vs `   `).
   * @return JSX element or null if filtered out.
   */
  const renderNode = (
    node: SolutionNode,
    depth: number,
    isLast = true,
    ancestorContinues: boolean[] = [],
  ) => {
    if (!matchesFilter(node, normalizedFilter)) {
      return null;
    }

    const hasChildren = (node.children?.length ?? 0) > 0;
    const isExpanded = normalizedFilter.length > 0 || expandedIds.has(node.id);
    const isSelected = selectedNodeId === node.id;
    const treePrefix =
      depth === 0
        ? ''
        : `${ancestorContinues.map((cont) => (cont ? '|  ' : '   ')).join('')}${isLast ? '`--' : '|--'}`;

    return (
      <div key={node.id}>
        <div
          role="treeitem"
          aria-selected={isSelected}
          style={isStealth ? { paddingLeft: '4px' } : { paddingLeft: `${depth * 13 + 4}px` }}
          className={`flex h-6 cursor-pointer items-center gap-1.5 rounded-sm pr-2 text-[12px] transition-colors ${
            isSelected
              ? 'bg-primary/20 text-base-content font-medium'
              : 'hover:bg-base-300/60 text-base-content/90'
          }`}
          onClick={() => {
            onSelectNode(node);
            if (node.kind === 'file') {
              onOpenFile(node);
            }
          }}
          onDoubleClick={() => {
            if (hasChildren) {
              toggleExpand(node.id);
            } else if (node.kind === 'file') {
              onOpenFile(node);
            }
          }}
        >
          {isStealth && depth > 0 && (
            <span aria-hidden="true" className="font-mono text-[10px] leading-none whitespace-pre text-base-content/45 shrink-0">
              {treePrefix}
            </span>
          )}
          {hasChildren ? (
            <button
              type="button"
              className="flex h-4 w-4 items-center justify-center rounded-sm hover:bg-base-300"
              onClick={(e) => {
                e.stopPropagation();
                toggleExpand(node.id);
              }}
              aria-label={isExpanded ? 'Collapse' : 'Expand'}
            >
              {isExpanded ? (
                <UiIcon icon={ChevronDown} ascii="[-]" className="h-3 w-3 opacity-70" />
              ) : (
                <UiIcon icon={ChevronRight} ascii="[+]" className="h-3 w-3 opacity-70" />
              )}
            </button>
          ) : (
            <span className="w-4 shrink-0" />
          )}
          <NodeIcon node={node} isExpanded={isExpanded} />
          <span className="truncate">{node.name}</span>
        </div>

        {hasChildren && isExpanded && (
          <div>
            {node.children!.map((child, idx, arr) =>
              renderNode(
                child,
                depth + 1,
                idx === arr.length - 1,
                depth === 0 ? ancestorContinues : [...ancestorContinues, !isLast],
              ),
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="flex flex-1 flex-col min-h-0 bg-base-200">
      {/* Tool Window Title Bar */}
      <div className="flex h-6 items-center justify-between border-b border-base-300 bg-primary/15 px-2 text-[11px]">
        <span className="font-semibold">Solution Explorer</span>
        <div className="flex items-center gap-0.5 opacity-75">
          <button
            className="btn btn-ghost btn-xs h-4 w-4 p-0"
            title="Auto Hide"
            onClick={onToggleCollapse}
          >
            <UiIcon icon={Pin} ascii="[*]" className="h-2.5 w-2.5" />
          </button>
          <button
            className="btn btn-ghost btn-xs h-4 w-4 p-0"
            title="Close"
            onClick={onToggleCollapse}
          >
            <UiIcon icon={X} ascii="[x]" className="h-2.5 w-2.5" />
          </button>
        </div>
      </div>

      {/* Classic Solution Explorer Action Toolbar */}
      <div className="flex h-7 items-center gap-0.5 border-b border-base-300 bg-base-200 px-1.5">
        <button
          className="btn btn-ghost btn-xs h-5 w-5 p-0 rounded-sm"
          title="Home"
          onClick={() => root && onSelectNode(root)}
        >
          <UiIcon icon={Home} ascii="[H]" className="h-3 w-3 opacity-80" />
        </button>
        <button
          className="btn btn-ghost btn-xs h-5 w-5 p-0 rounded-sm"
          title="Sync with Active Document"
        >
          <UiIcon icon={ArrowLeftRight} ascii="[<>]" className="h-3 w-3 opacity-80" />
        </button>
        <button
          className="btn btn-ghost btn-xs h-5 w-5 p-0 rounded-sm"
          title="Collapse All"
          onClick={collapseAll}
        >
          <UiIcon icon={Minimize2} ascii="[--]" className="h-3 w-3 opacity-80" />
        </button>
        <button
          className="btn btn-ghost btn-xs h-5 w-5 p-0 rounded-sm"
          title="Show All Files"
        >
          <UiIcon icon={Eye} ascii="[A]" className="h-3 w-3 opacity-80" />
        </button>
        <button
          className="btn btn-ghost btn-xs h-5 w-5 p-0 rounded-sm"
          title="Refresh Solution"
          onClick={onRefresh}
        >
          <UiIcon icon={RefreshCw} ascii="[~]" className="h-3 w-3 opacity-80" />
        </button>
      </div>

      {/* Solution Explorer Search */}
      <div className="border-b border-base-300 p-1.5">
        <label className="input input-xs h-6 w-full items-center gap-1.5 rounded-sm border-base-300 bg-base-100">
          <UiIcon icon={Search} ascii="[?]" className="h-3 w-3 opacity-50" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search Solution Explorer (Ctrl+;)"
            className="grow text-[11px]"
          />
        </label>
      </div>

      {/* Tree */}
      <div className="flex-1 overflow-y-auto p-1" role="tree" aria-label="Solution Explorer">
        {root ? (
          renderNode(root, 0)
        ) : (
          <div className="p-3 text-xs opacity-60">Loading solution from Cloudflare Worker...</div>
        )}
      </div>
    </section>
  );
}
