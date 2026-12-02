import { useState } from 'react';
import { ChevronDown, ChevronRight, ListFilter, ArrowDownAZ, Wrench, Pin, X } from 'lucide-react';
import type { SolutionNode } from '../../shared/types';
import { UiDivider, UiIcon } from './StealthPrimitives';

/**
 * @file src/components/PropertiesWindow.tsx
 * @brief Visual Studio 2026 Properties tool window with object selector, category grid, and description pane.
 */

export interface PropertiesWindowProps {
  /** Currently selected SolutionNode from Solution Explorer. */
  selectedNode: SolutionNode | null;
}

/**
 * @brief Renders the classic Visual Studio Properties tool window.
 * @param props Component properties.
 * @return Properties window section element.
 */
export function PropertiesWindow({ selectedNode }: PropertiesWindowProps) {
  const [categoryOpen, setCategoryOpen] = useState(true);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const entries = selectedNode ? Object.entries(selectedNode.properties) : [];
  const activeKey = selectedKey && selectedNode?.properties[selectedKey] ? selectedKey : entries[0]?.[0] ?? null;

  return (
    <section className="flex h-60 flex-col border-t border-base-300 bg-base-200">
      {/* Tool Window Header */}
      <div className="flex h-6 items-center justify-between border-b border-base-300 bg-base-200 px-2 text-[11px]">
        <span className="font-semibold">Properties</span>
        <div className="flex items-center gap-0.5 opacity-70">
          <button className="btn btn-ghost btn-xs h-4 w-4 p-0" title="Auto Hide">
            <UiIcon icon={Pin} ascii="[*]" className="h-2.5 w-2.5" />
          </button>
          <button className="btn btn-ghost btn-xs h-4 w-4 p-0" title="Close">
            <UiIcon icon={X} ascii="[x]" className="h-2.5 w-2.5" />
          </button>
        </div>
      </div>

      {/* Object Selector Combo */}
      <div className="border-b border-base-300 bg-base-200/70 px-1.5 py-1">
        <div className="flex h-5 items-center justify-between rounded-sm border border-base-300 bg-base-100 px-1.5 text-[11px]">
          <span className="truncate font-medium">
            {selectedNode ? `${selectedNode.name}  ${selectedNode.kind} Properties` : 'No selection'}
          </span>
          <UiIcon icon={ChevronDown} ascii="v" className="h-3 w-3 opacity-60 shrink-0" />
        </div>
      </div>

      {/* Categorized / Alphabetical Toolbar */}
      <div className="flex h-6 items-center gap-1 border-b border-base-300 bg-base-200/50 px-1.5">
        <button className="btn btn-ghost btn-xs h-5 w-5 p-0 bg-base-300/60 rounded-sm" title="Categorized">
          <UiIcon icon={ListFilter} ascii="[=]" className="h-3 w-3 text-primary" />
        </button>
        <button className="btn btn-ghost btn-xs h-5 w-5 p-0 rounded-sm" title="Alphabetical">
          <UiIcon icon={ArrowDownAZ} ascii="[AZ]" className="h-3 w-3 opacity-75" />
        </button>
        <UiDivider orientation="vertical" className="h-3.5 w-px bg-base-300 mx-0.5" />
        <button className="btn btn-ghost btn-xs h-5 w-5 p-0 rounded-sm" title="Property Pages">
          <UiIcon icon={Wrench} ascii="[*]" className="h-3 w-3 opacity-75" />
        </button>
      </div>

      {/* Property Grid */}
      <div className="flex-1 overflow-y-auto bg-base-100 text-[11px]">
        {entries.length === 0 ? (
          <div className="p-3 opacity-60">Select an item in Solution Explorer to inspect properties.</div>
        ) : (
          <div>
            <button
              type="button"
              onClick={() => setCategoryOpen((v) => !v)}
              className="flex w-full items-center gap-1 border-b border-base-300/60 bg-base-200/70 px-1.5 py-0.5 text-left font-semibold"
            >
              {categoryOpen ? (
                <UiIcon icon={ChevronDown} ascii="v" className="h-3 w-3" />
              ) : (
                <UiIcon icon={ChevronRight} ascii=">" className="h-3 w-3" />
              )}
              <span>Misc</span>
            </button>
            {categoryOpen && (
              <table className="w-full border-collapse">
                <tbody>
                  {entries.map(([key, value]) => {
                    const isRowSelected = key === activeKey;
                    return (
                      <tr
                        key={key}
                        onClick={() => setSelectedKey(key)}
                        className={`cursor-pointer border-b border-base-300/50 ${
                          isRowSelected ? 'bg-primary/20' : 'hover:bg-base-200/60'
                        }`}
                      >
                        <td className="w-2/5 border-r border-base-300/60 px-2 py-0.5 font-medium text-base-content/85">
                          {key}
                        </td>
                        <td className="px-2 py-0.5 font-mono text-[10px] text-base-content/90 break-all">
                          {value}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Bottom Description Box */}
      <div className="h-11 border-t border-base-300 bg-base-200/70 px-2 py-1 text-[10px] leading-3.5 text-base-content/75">
        <div className="font-semibold text-base-content">{activeKey ?? 'Property'}</div>
        <div className="truncate">
          {activeKey && selectedNode
            ? `Configured value for ${activeKey} on ${selectedNode.name}.`
            : 'Displays metadata for the currently selected item.'}
        </div>
      </div>
    </section>
  );
}
