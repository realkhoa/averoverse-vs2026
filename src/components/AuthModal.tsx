import { useState } from 'react';
import { X, ShieldCheck, UserPlus, LogIn, AlertCircle } from 'lucide-react';
import type { AuthUser } from '../../shared/types';
import { loginAccount, registerAccount } from '../services/workerApi';
import { useStealthFormatter } from '../utils/stealthText';
import { UiIcon } from './StealthPrimitives';

/**
 * @file src/components/AuthModal.tsx
 * @brief Visual Studio 2026 Fluent dialog for independent Cloudflare D1 account sign-in and registration.
 */

export interface AuthModalProps {
  /** Whether the modal is currently open. */
  isOpen: boolean;
  /** Callback to close the modal. */
  onClose: () => void;
  /** Callback invoked after successful login or registration. */
  onAuthenticated: (user: AuthUser) => void;
}

/**
 * @brief Renders the Sign In / Create Account modal dialog.
 * @param props Component properties.
 * @return Modal JSX element or null when closed.
 */
export function AuthModal({ isOpen, onClose, onAuthenticated }: AuthModalProps) {
  const fmtUi = useStealthFormatter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  /**
   * @brief Submits the active Sign In or Create Account form to the Cloudflare Worker API.
   * @param e Form submit event.
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await loginAccount({ identifier, password });
        if (res.user) {
          onAuthenticated(res.user);
          onClose();
        }
      } else {
        const res = await registerAccount({
          username,
          email,
          displayName: displayName || undefined,
          password,
        });
        if (res.user) {
          onAuthenticated(res.user);
          onClose();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal modal-open z-50">
      <div className="modal-box max-w-md border border-base-300 bg-base-200 p-0 shadow-2xl">
        {/* VS 2026 Dialog Title Bar */}
        <div className="flex h-9 items-center justify-between border-b border-base-300 bg-base-300/40 px-4">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <UiIcon icon={ShieldCheck} ascii="[AUTH]" className="h-4 w-4 text-primary" />
            <span>{fmtUi('AveroVerse Account · Cloudflare D1')}</span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-xs h-6 w-6 p-0"
            onClick={onClose}
            aria-label="Close"
          >
            <UiIcon icon={X} ascii="[x]" className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-4">
          <div role="tablist" className="tabs tabs-boxed bg-base-300/60 p-1">
            <button
              type="button"
              role="tab"
              className={`tab tab-sm flex-1 gap-1.5 ${mode === 'login' ? 'tab-active bg-primary text-primary-content' : ''}`}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
            >
              <UiIcon icon={LogIn} className="h-3.5 w-3.5" decorative />
              <span>Sign In</span>
            </button>
            <button
              type="button"
              role="tab"
              className={`tab tab-sm flex-1 gap-1.5 ${mode === 'register' ? 'tab-active bg-primary text-primary-content' : ''}`}
              onClick={() => {
                setMode('register');
                setError(null);
              }}
            >
              <UiIcon icon={UserPlus} className="h-3.5 w-3.5" decorative />
              <span>Create Account</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          {error && (
            <div role="alert" className="alert alert-error py-2 text-xs">
              <UiIcon icon={AlertCircle} ascii="[ERR]" className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'login' ? (
            <>
              <label className="form-control w-full">
                <div className="label py-1">
                  <span className="label-text text-xs">Username or Email</span>
                </div>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="username or you@example.com"
                  className="input input-sm input-bordered w-full bg-base-100"
                />
              </label>

              <label className="form-control w-full">
                <div className="label py-1">
                  <span className="label-text text-xs">Password</span>
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input input-sm input-bordered w-full bg-base-100"
                />
              </label>
            </>
          ) : (
            <>
              <label className="form-control w-full">
                <div className="label py-1">
                  <span className="label-text text-xs">Username</span>
                </div>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="dev_averoverse"
                  className="input input-sm input-bordered w-full bg-base-100"
                />
              </label>

              <label className="form-control w-full">
                <div className="label py-1">
                  <span className="label-text text-xs">Email</span>
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="input input-sm input-bordered w-full bg-base-100"
                />
              </label>

              <label className="form-control w-full">
                <div className="label py-1">
                  <span className="label-text text-xs">Display Name (optional)</span>
                </div>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your Name"
                  className="input input-sm input-bordered w-full bg-base-100"
                />
              </label>

              <label className="form-control w-full">
                <div className="label py-1">
                  <span className="label-text text-xs">Password (min 6 characters)</span>
                </div>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input input-sm input-bordered w-full bg-base-100"
                />
              </label>
            </>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
              {submitting && <span className="loading loading-spinner loading-xs" />}
              <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
            </button>
          </div>
        </form>
      </div>
      <div className="modal-backdrop" onClick={onClose} />
    </div>
  );
}
