/**
 * @file src/stock/WatchlistCollectionsBar.tsx
 * @brief Shared Stock Watchlist Collections ("Bộ sưu tập") management strip with D1 account sync indicator.
 */

import { useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  FolderHeart,
  FolderPlus,
  Loader2,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import type { StockWatchlistCollection } from '../../shared/types';
import { UiIcon } from '../components/StealthPrimitives';
import type { WatchlistSyncStatus } from './useStockCollections';

export interface WatchlistCollectionsBarProps {
  /** All saved watchlist collections. */
  readonly collections: readonly StockWatchlistCollection[];
  /** Currently active collection ID. */
  readonly activeCollectionId: string;
  /** Cloud D1 synchronization state. */
  readonly syncStatus: WatchlistSyncStatus;
  /** Callback selecting a collection tab. */
  readonly onSelectCollection: (id: string) => void;
  /** Callback creating a new collection. */
  readonly onCreateCollection: (name: string) => void;
  /** Callback renaming a collection. */
  readonly onRenameCollection: (id: string, name: string) => void;
  /** Callback deleting a collection. */
  readonly onDeleteCollection: (id: string) => void;
  /** Callback opening AuthModal when guest wants D1 cloud persistence across logins. */
  readonly onOpenAuthModal?: () => void;
}

/**
 * @brief Renders the Watchlist Collections strip shared between QuickAccess and StockWorkspace.
 * @param props Component properties.
 * @return WatchlistCollectionsBar JSX element.
 */
export function WatchlistCollectionsBar({
  collections,
  activeCollectionId,
  syncStatus,
  onSelectCollection,
  onCreateCollection,
  onRenameCollection,
  onDeleteCollection,
  onOpenAuthModal,
}: WatchlistCollectionsBarProps) {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const activeCol = collections.find((c) => c.id === activeCollectionId) ?? collections[0];

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    onCreateCollection(clean);
    setNewName('');
    setCreating(false);
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingId || !renameText.trim()) return;
    onRenameCollection(renamingId, renameText.trim());
    setRenamingId(null);
    setRenameText('');
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-base-300 bg-base-200/50 px-3 py-1 text-[11px]">
      <div className="flex flex-wrap items-center gap-1">
        <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-primary mr-1">
          <UiIcon icon={FolderHeart} ascii="[COL]" className="h-3.5 w-3.5" />
          <span>Bộ sưu tập</span>
        </span>

        {collections.map((col) => {
          const isActive = col.id === activeCollectionId;
          if (renamingId === col.id) {
            return (
              <form key={col.id} onSubmit={handleRenameSubmit} className="flex items-center gap-1">
                <input
                  type="text"
                  autoFocus
                  value={renameText}
                  onChange={(e) => setRenameText(e.target.value)}
                  placeholder="Tên bộ sưu tập..."
                  className="input input-xs h-5 w-28 rounded-sm border-primary bg-base-100 text-[10px]"
                />
                <button type="submit" className="btn btn-primary btn-xs h-5 w-5 p-0" title="Lưu tên">
                  <UiIcon icon={Check} ascii="[OK]" className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setRenamingId(null)}
                  className="btn btn-ghost btn-xs h-5 w-5 p-0"
                  title="Hủy"
                >
                  <UiIcon icon={X} ascii="[x]" className="h-3 w-3" />
                </button>
              </form>
            );
          }

          return (
            <button
              key={col.id}
              type="button"
              onClick={() => onSelectCollection(col.id)}
              className={`flex items-center gap-1 rounded-sm border px-2 py-0.5 text-[11px] transition-colors ${
                isActive
                  ? 'border-primary bg-primary/20 text-primary font-semibold'
                  : 'border-base-300 bg-base-100 hover:bg-base-300/60'
              }`}
            >
              <span>{col.name}</span>
              <span className="opacity-65 text-[10px]">({col.symbols.length})</span>
            </button>
          );
        })}

        {creating ? (
          <form onSubmit={handleCreateSubmit} className="flex items-center gap-1 ml-1">
            <input
              type="text"
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Tên nhóm mới..."
              className="input input-xs h-5 w-28 rounded-sm border-primary bg-base-100 text-[10px]"
            />
            <button type="submit" className="btn btn-primary btn-xs h-5 px-1.5 text-[10px]">
              Tạo
            </button>
            <button
              type="button"
              onClick={() => {
                setCreating(false);
                setNewName('');
              }}
              className="btn btn-ghost btn-xs h-5 w-5 p-0"
            >
              <UiIcon icon={X} ascii="[x]" className="h-3 w-3" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="btn btn-ghost btn-xs h-5 min-h-0 gap-1 px-1.5 text-[10px] border border-dashed border-base-300 hover:border-primary"
            title="Tạo bộ sưu tập mới"
          >
            <UiIcon icon={FolderPlus} ascii="[+]" className="h-3 w-3 text-primary" />
            <span>+ Bộ sưu tập</span>
          </button>
        )}

        {activeCol && renamingId !== activeCol.id && (
          <div className="flex items-center gap-0.5 ml-0.5">
            <button
              type="button"
              onClick={() => {
                setRenamingId(activeCol.id);
                setRenameText(activeCol.name);
              }}
              className="btn btn-ghost btn-xs h-5 w-5 p-0 opacity-65 hover:opacity-100"
              title={`Đổi tên "${activeCol.name}"`}
            >
              <UiIcon icon={Pencil} ascii="[E]" className="h-2.5 w-2.5" />
            </button>
            {collections.length > 1 && (
              <button
                type="button"
                onClick={() => onDeleteCollection(activeCol.id)}
                className="btn btn-ghost btn-xs h-5 w-5 p-0 opacity-65 hover:text-error hover:opacity-100"
                title={`Xóa "${activeCol.name}"`}
              >
                <UiIcon icon={Trash2} ascii="[DEL]" className="h-2.5 w-2.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* D1 Sync Badge */}
      <div className="flex items-center gap-1">
        {syncStatus === 'guest' ? (
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="btn btn-ghost btn-xs h-5 min-h-0 gap-1 px-1.5 text-[10px] text-warning hover:bg-warning/10"
            title="Đăng nhập tài khoản để tự động lưu bộ sưu tập mã trên máy chủ D1"
          >
            <UiIcon icon={CloudOff} ascii="[OFF]" className="h-3 w-3" />
            <span>Đăng nhập để đồng bộ</span>
          </button>
        ) : syncStatus === 'loading' || syncStatus === 'saving' ? (
          <span className="inline-flex items-center gap-1 rounded-sm border border-info/30 px-1.5 py-0.5 text-[10px] text-info">
            <UiIcon icon={Loader2} ascii="[...]" className="h-2.5 w-2.5 animate-spin" />
            <span>{syncStatus === 'loading' ? 'Đang tải D1...' : 'Đang lưu D1...'}</span>
          </span>
        ) : syncStatus === 'error' ? (
          <span className="inline-flex items-center gap-1 rounded-sm border border-error/40 px-1.5 py-0.5 text-[10px] text-error">
            <UiIcon icon={CloudOff} ascii="[ERR]" className="h-2.5 w-2.5" />
            <span>Lỗi lưu D1</span>
          </span>
        ) : (
          <span
            className="inline-flex items-center gap-1 rounded-sm border border-success/30 px-1.5 py-0.5 text-[10px] text-success"
            title="Bộ sưu tập mã đã đồng bộ theo tài khoản trên Cloudflare D1"
          >
            <UiIcon icon={Cloud} ascii="[D1]" className="h-2.5 w-2.5" />
            <span>Đã lưu tài khoản</span>
          </span>
        )}
      </div>
    </div>
  );
}
