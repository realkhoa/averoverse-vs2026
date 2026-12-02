import { LogOut, Server, User, X } from 'lucide-react';
import { useState } from 'react';
import { DEFAULT_API_BASE_URL } from '../sdk/config';
import { useBistroStore } from '../store/useBistroStore';

/**
 * @file bistro-3d/src/hud/AuthModal.tsx
 * @brief Tactile Folio-styled in-game Account & Source-of-Truth Worker URL settings modal.
 */

export function AuthModal() {
  const open = useBistroStore((s) => s.authModalOpen);
  const setOpen = useBistroStore((s) => s.setAuthModalOpen);
  const user = useBistroStore((s) => s.user);
  const apiBaseUrl = useBistroStore((s) => s.apiBaseUrl);
  const signOut = useBistroStore((s) => s.signOut);
  const updateApiBaseUrl = useBistroStore((s) => s.updateApiBaseUrl);

  const [serverInput, setServerInput] = useState(apiBaseUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open || !user) return null;

  const handleSaveServer = async (targetUrl: string) => {
    setBusy(true);
    setError(null);
    try {
      await updateApiBaseUrl(targetUrl);
      setServerInput(useBistroStore.getState().apiBaseUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không kết nối được server.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={() => setOpen(false)}
    >
      <div
        className="folio-shell w-full max-w-md rounded-3xl p-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="folio-page rounded-2xl p-4 text-xs space-y-4">
          <div
            className="flex items-center justify-between border-b pb-2"
            style={{ borderColor: 'var(--paper-line)' }}
          >
            <div className="flex items-center gap-2 font-display text-sm font-extrabold">
              <User className="h-4 w-4" style={{ color: 'var(--gold-deep)' }} />
              <span>Tài khoản AveroVerse (Source of Truth)</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 hover:bg-black/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="paper-card rounded-2xl p-3 space-y-2">
            <div className="font-display text-sm font-extrabold" style={{ color: 'var(--herb)' }}>
              {user.displayName} (@{user.username})
            </div>
            <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              Email: {user.email}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              Dùng chung ví VNĐ, Tủ lạnh, Thị trường & Vườn với bản 2D AveroVerse.
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void signOut()}
              className="game-btn flex w-full items-center justify-center gap-1.5 rounded-xl border-2 py-2 text-xs font-extrabold text-white"
              style={{ background: 'var(--wax)', borderColor: 'var(--wood-border)' }}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Đăng xuất</span>
            </button>
          </div>

          {/* Source of Truth Worker Endpoint */}
          <div className="border-t pt-3 space-y-2" style={{ borderColor: 'var(--paper-line)' }}>
            <div className="flex items-center gap-1.5 text-[11px] font-bold" style={{ color: 'var(--ink-muted)' }}>
              <Server className="h-3.5 w-3.5" style={{ color: 'var(--gold-deep)' }} />
              <span>Backend Worker URL (Source of Truth)</span>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                placeholder={DEFAULT_API_BASE_URL}
                value={serverInput}
                onChange={(e) => setServerInput(e.target.value)}
                className="flex-1 rounded-xl border-2 bg-white px-2.5 py-1.5 font-num text-[11px] text-[#261811] focus:outline-none"
                style={{ borderColor: 'var(--paper-line)' }}
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveServer(serverInput)}
                className="game-btn rounded-xl border-2 px-3 py-1.5 text-[11px] font-extrabold"
                style={{
                  background: 'var(--gold)',
                  color: 'var(--gold-text)',
                  borderColor: 'var(--wood-border)',
                }}
              >
                Áp dụng
              </button>
            </div>
            {apiBaseUrl !== DEFAULT_API_BASE_URL && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveServer(DEFAULT_API_BASE_URL)}
                className="text-[10px] font-bold underline"
                style={{ color: 'var(--ceramic)' }}
              >
                Khôi phục mặc định ({DEFAULT_API_BASE_URL})
              </button>
            )}
            {error && (
              <div
                className="rounded-xl border px-3 py-2 text-[11px] font-semibold"
                style={{
                  background: 'var(--wax-soft)',
                  borderColor: 'var(--wax)',
                  color: 'var(--wax)',
                }}
              >
                {error}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
