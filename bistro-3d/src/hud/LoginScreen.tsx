import { ChevronDown, ChevronUp, Lock, Server, ShieldCheck, UtensilsCrossed } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { DEFAULT_API_BASE_URL, getRememberedAccount } from '../sdk/config';
import { useBistroStore } from '../store/useBistroStore';

/**
 * @file bistro-3d/src/hud/LoginScreen.tsx
 * @brief Tactile Bistro Signboard authentication gate (no guest startup, remember-account enabled).
 */

export function LoginScreen() {
  const apiBaseUrl = useBistroStore((s) => s.apiBaseUrl);
  const uiTheme = useBistroStore((s) => s.uiTheme);
  const signIn = useBistroStore((s) => s.signIn);
  const register = useBistroStore((s) => s.register);
  const updateApiBaseUrl = useBistroStore((s) => s.updateApiBaseUrl);

  const initialRemembered = getRememberedAccount();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState(initialRemembered.identifier);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(initialRemembered.remember);

  const [showServerSettings, setShowServerSettings] = useState(false);
  const [serverInput, setServerInput] = useState(apiBaseUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverNotice, setServerNotice] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await signIn({ identifier: identifier.trim(), password }, remember);
      } else {
        await register(
          {
            username: username.trim(),
            email: email.trim(),
            displayName: displayName.trim() || username.trim(),
            password,
          },
          remember,
        );
      }
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyServer = async (targetUrl: string) => {
    setBusy(true);
    setError(null);
    setServerNotice(null);
    try {
      await updateApiBaseUrl(targetUrl);
      setServerInput(useBistroStore.getState().apiBaseUrl);
      setServerNotice(`Đã chuyển Source of Truth sang ${useBistroStore.getState().apiBaseUrl}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật URL máy chủ.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main
      className={`theme-${uiTheme} relative flex min-h-dvh w-screen items-center justify-center overflow-y-auto p-4 hud-scroll`}
      style={{ background: 'var(--scene-backdrop)' }}
    >
      <div className="folio-shell w-full max-w-md rounded-3xl p-2">
        <div className="folio-page rounded-2xl p-5 sm:p-6 space-y-4">
          {/* Header Crest */}
          <div className="flex flex-col items-center text-center space-y-2">
            <div
              className="flex h-14 w-14 items-center justify-center rounded-2xl border-2 shadow-lg"
              style={{
                background: 'var(--gold)',
                color: 'var(--gold-text)',
                borderColor: 'var(--wood-border)',
                boxShadow: '0 4px 0 var(--gold-deep)',
              }}
            >
              <UtensilsCrossed className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-xl font-extrabold">AveroVerse Bistro 3D</h1>
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                Đăng nhập tài khoản AveroVerse để mở cửa quán 3D
              </p>
            </div>
            <div
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-num text-[10px] font-bold"
              style={{
                background: 'var(--herb-soft)',
                color: 'var(--herb)',
                borderColor: 'var(--herb)',
              }}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Source of Truth: {apiBaseUrl}</span>
            </div>
          </div>

          {/* Mode Tabs */}
          <div
            className="grid grid-cols-2 gap-1.5 rounded-xl p-1 text-xs"
            style={{ background: 'var(--paper-card)', border: '1.5px solid var(--paper-line)' }}
          >
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`rounded-lg py-1.5 font-display font-bold ${mode === 'login' ? 'game-btn' : ''}`}
              style={
                mode === 'login'
                  ? { background: 'var(--gold)', color: 'var(--gold-text)' }
                  : { color: 'var(--ink-muted)' }
              }
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`rounded-lg py-1.5 font-display font-bold ${mode === 'register' ? 'game-btn' : ''}`}
              style={
                mode === 'register'
                  ? { background: 'var(--gold)', color: 'var(--gold-text)' }
                  : { color: 'var(--ink-muted)' }
              }
            >
              Đăng ký tài khoản
            </button>
          </div>

          {/* Form */}
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
            {mode === 'login' ? (
              <div className="space-y-1">
                <label className="block text-[11px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                  Username hoặc Email
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  placeholder="Nhập username hoặc email..."
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full rounded-xl border-2 bg-white px-3 py-2 text-xs font-semibold text-[#261811] focus:outline-none"
                  style={{ borderColor: 'var(--paper-line)' }}
                />
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                    Username
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    placeholder="3-24 ký tự (chữ, số, _, -)"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full rounded-xl border-2 bg-white px-3 py-2 text-xs font-semibold text-[#261811] focus:outline-none"
                    style={{ borderColor: 'var(--paper-line)' }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border-2 bg-white px-3 py-2 text-xs font-semibold text-[#261811] focus:outline-none"
                    style={{ borderColor: 'var(--paper-line)' }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                    Tên hiển thị (tùy chọn)
                  </label>
                  <input
                    type="text"
                    placeholder="VD: Chef Khoa"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full rounded-xl border-2 bg-white px-3 py-2 text-xs font-semibold text-[#261811] focus:outline-none"
                    style={{ borderColor: 'var(--paper-line)' }}
                  />
                </div>
              </>
            )}

            <div className="space-y-1">
              <label className="block text-[11px] font-bold" style={{ color: 'var(--ink-muted)' }}>
                Mật khẩu
              </label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder="Ít nhất 6 ký tự"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border-2 bg-white px-3 py-2 text-xs font-semibold text-[#261811] focus:outline-none"
                style={{ borderColor: 'var(--paper-line)' }}
              />
            </div>

            <label
              className="paper-card flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2"
            >
              <span className="flex items-center gap-2 text-[11px] font-bold">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-4 w-4 rounded accent-amber-600"
                />
                <span>Ghi nhớ tài khoản</span>
              </span>
              <span className="text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                {remember ? 'Tự đăng nhập lần sau' : 'Chỉ lưu phiên hiện tại'}
              </span>
            </label>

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

            <button
              type="submit"
              disabled={busy}
              className="game-btn flex w-full items-center justify-center gap-1.5 rounded-xl border-2 py-2.5 font-display text-sm font-extrabold disabled:opacity-50"
              style={{
                background: 'var(--gold)',
                color: 'var(--gold-text)',
                borderColor: 'var(--wood-border)',
              }}
            >
              <Lock className="h-3.5 w-3.5" />
              <span>
                {busy
                  ? 'Đang xác thực...'
                  : mode === 'login'
                    ? 'Đăng nhập & Vào Nhà hàng 3D'
                    : 'Tạo tài khoản & Bắt đầu'}
              </span>
            </button>
          </form>

          {/* Collapsible Server Settings */}
          <div className="border-t pt-3" style={{ borderColor: 'var(--paper-line)' }}>
            <button
              type="button"
              onClick={() => setShowServerSettings((v) => !v)}
              className="flex w-full items-center justify-between text-[11px] font-bold"
              style={{ color: 'var(--ink-muted)' }}
            >
              <span className="flex items-center gap-1.5">
                <Server className="h-3.5 w-3.5" style={{ color: 'var(--gold-deep)' }} />
                <span>Cài đặt máy chủ</span>
              </span>
              {showServerSettings ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            {showServerSettings && (
              <div className="mt-2.5 space-y-2">
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={serverInput}
                    onChange={(e) => setServerInput(e.target.value)}
                    placeholder={DEFAULT_API_BASE_URL}
                    className="flex-1 rounded-xl border-2 bg-white px-2.5 py-1.5 font-num text-[11px] text-[#261811] focus:outline-none"
                    style={{ borderColor: 'var(--paper-line)' }}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApplyServer(serverInput)}
                    className="game-btn rounded-xl border-2 px-3 py-1.5 text-[11px] font-extrabold"
                    style={{
                      background: 'var(--gold)',
                      color: 'var(--gold-text)',
                      borderColor: 'var(--wood-border)',
                    }}
                  >
                    Lưu
                  </button>
                </div>
                {apiBaseUrl !== DEFAULT_API_BASE_URL && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApplyServer(DEFAULT_API_BASE_URL)}
                    className="text-[10px] font-bold underline"
                    style={{ color: 'var(--ceramic)' }}
                  >
                    Khôi phục mặc định ({DEFAULT_API_BASE_URL})
                  </button>
                )}
                {serverNotice && (
                  <div className="text-[10px] font-bold" style={{ color: 'var(--herb)' }}>
                    {serverNotice}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
