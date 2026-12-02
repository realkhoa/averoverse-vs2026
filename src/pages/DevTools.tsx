/**
 * @file src/pages/DevTools.tsx
 * @brief Pure client-side Visual Studio Developer Toolbox (JSON formatter, JWT inspector, Base64/SHA-256/Color, Regex tester).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Braces, Check, Copy, Hash, KeyRound, Palette, Regex, RefreshCw, Wrench } from 'lucide-react';
import { UiIcon } from '../components/StealthPrimitives';
import { fetchSystemStatus, type SystemStatusResponse } from '../services/workerApi';
import { useStealthFormatter } from '../utils/stealthText';

type DevToolTab = 'json' | 'jwt' | 'encode' | 'regex' | 'system';

/**
 * @brief Decodes a Base64Url segment cleanly into UTF-8 text.
 * @param segment Raw Base64Url string without padding.
 * @return Decoded UTF-8 string.
 * @throws Error when input is malformed Base64Url.
 */
function decodeBase64Url(segment: string): string {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((segment.length + 3) % 4);
  const bin = atob(padded);
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/**
 * @brief Encodes UTF-8 plain text into standard Base64.
 * @param text Plain text input.
 * @return Base64-encoded string.
 */
function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) {
    bin += String.fromCharCode(b);
  }
  return btoa(bin);
}

/**
 * @brief Decodes standard Base64 into a UTF-8 string.
 * @param b64 Base64 input string.
 * @return Decoded UTF-8 string.
 */
function decodeUtf8Base64(b64: string): string {
  const clean = b64.trim();
  const bin = atob(clean);
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/**
 * @brief Recursively sorts object keys alphabetically for deterministic JSON comparison.
 * @param value Parsed JSON value.
 * @return Value with sorted object keys.
 */
function sortJsonKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortJsonKeys);
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = sortJsonKeys((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

/**
 * @brief Renders the offline IDE Developer Toolbox workspace.
 * @return DevTools JSX element.
 */
export function DevTools() {
  const fmtUi = useStealthFormatter();
  const [tab, setTab] = useState<DevToolTab>('json');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // JSON Formatter & Diff
  const [jsonInput, setJsonInput] = useState('{\n  "ide": "AveroVerse",\n  "features": ["stock", "chat", "dropbox"],\n  "version": 2026\n}');
  const [jsonOutput, setJsonOutput] = useState('');
  const [jsonErr, setJsonErr] = useState<string | null>(null);

  // JWT Inspector
  const [jwtInput, setJwtInput] = useState('');

  // Encoder / SHA-256 / Color
  const [plainInput, setPlainInput] = useState('hello world');
  const [b64Output, setB64Output] = useState('');
  const [sha256Hex, setSha256Hex] = useState('');
  const [encodeErr, setEncodeErr] = useState<string | null>(null);
  const [colorHex, setColorHex] = useState('#4ec97b');

  // Regex Tester
  const [regexPattern, setRegexPattern] = useState('\\b[A-Z0-9]{3,4}\\b');
  const [regexFlags, setRegexFlags] = useState('g');
  const [regexSample, setRegexSample] = useState('Track VN30 stocks: FPT, VCB, HPG, MWG and SSI today.');

  // Live Worker & D1 System Monitor
  const [sysStatus, setSysStatus] = useState<SystemStatusResponse | null>(null);
  const [sysLoading, setSysLoading] = useState(false);
  const [sysErr, setSysErr] = useState<string | null>(null);

  /** @brief Refreshes live Worker & D1 telemetry from GET /api/system/status. */
  const loadSystemStatus = useCallback(async () => {
    setSysLoading(true);
    setSysErr(null);
    try {
      const data = await fetchSystemStatus();
      setSysStatus(data);
    } catch (err) {
      setSysErr(err instanceof Error ? err.message : 'Failed to load system status');
    } finally {
      setSysLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'system' && !sysStatus) {
      void loadSystemStatus();
    }
  }, [tab, sysStatus, loadSystemStatus]);

  /**
   * @brief Copies text to clipboard and flashes brief feedback badge.
   * @param key Feedback key identifier.
   * @param value Text to copy.
   */
  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failure in non-HTTPS contexts
    }
  };

  /**
   * @brief Formats, minifies, or key-sorts JSON input.
   * @param mode Transformation mode.
   */
  const handleJsonTransform = (mode: 'pretty' | 'minify' | 'sort') => {
    setJsonErr(null);
    try {
      const parsed = JSON.parse(jsonInput);
      if (mode === 'minify') {
        setJsonOutput(JSON.stringify(parsed));
      } else if (mode === 'sort') {
        setJsonOutput(JSON.stringify(sortJsonKeys(parsed), null, 2));
      } else {
        setJsonOutput(JSON.stringify(parsed, null, 2));
      }
    } catch (err) {
      setJsonErr(err instanceof Error ? err.message : 'Invalid JSON');
    }
  };

  /**
   * @brief Inspects Header and Payload JSON of a JWT bearer token without secret verification.
   */
  const jwtDecoded = useMemo(() => {
    const trimmed = jwtInput.trim();
    if (!trimmed) return null;
    const parts = trimmed.split('.');
    if (parts.length < 2) {
      return { error: 'JWT phải gồm tối thiểu 2 phần cách nhau bằng dấu chấm (header.payload[.signature])' };
    }
    try {
      const headerObj = JSON.parse(decodeBase64Url(parts[0])) as Record<string, unknown>;
      const payloadObj = JSON.parse(decodeBase64Url(parts[1])) as Record<string, unknown>;
      const exp = typeof payloadObj.exp === 'number' ? payloadObj.exp * 1000 : null;
      return {
        header: JSON.stringify(headerObj, null, 2),
        payload: JSON.stringify(payloadObj, null, 2),
        signature: parts[2] ?? '',
        expIso: exp ? new Date(exp).toLocaleString('vi-VN') : null,
        expired: exp ? Date.now() > exp : false,
      };
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Không decode được JWT' };
    }
  }, [jwtInput]);

  /**
   * @brief Computes SHA-256 hex digest using Web Crypto SubtleCrypto API.
   * @param text Plain string to hash.
   */
  const computeSha256 = async (text: string) => {
    setEncodeErr(null);
    try {
      const bytes = new TextEncoder().encode(text);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      setSha256Hex(hex);
    } catch (err) {
      setEncodeErr(err instanceof Error ? err.message : 'WebCrypto SHA-256 failed');
    }
  };

  /**
   * @brief Evaluates live RegExp matches against the sample input string.
   */
  const regexEval = useMemo(() => {
    if (!regexPattern) return { matches: [] as Array<{ text: string; index: number }>, error: null as string | null };
    try {
      const re = new RegExp(regexPattern, regexFlags);
      const matches: Array<{ text: string; index: number }> = [];
      if (regexFlags.includes('g')) {
        for (const m of regexSample.matchAll(re)) {
          matches.push({ text: m[0], index: m.index ?? 0 });
          if (matches.length >= 100) break;
        }
      } else {
        const m = re.exec(regexSample);
        if (m) matches.push({ text: m[0], index: m.index });
      }
      return { matches, error: null as string | null };
    } catch (err) {
      return {
        matches: [] as Array<{ text: string; index: number }>,
        error: err instanceof Error ? err.message : 'Invalid RegExp',
      };
    }
  }, [regexPattern, regexFlags, regexSample]);

  const parsedRgb = useMemo(() => {
    const clean = colorHex.replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return 'rgb(78, 201, 123)';
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgb(${r}, ${g}, ${b})`;
  }, [colorHex]);

  return (
    <div className="h-full w-full overflow-auto bg-base-100 text-base-content p-3 sm:p-4 text-xs">
      <div className="max-w-5xl mx-auto space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border border-base-300 bg-base-200/70 px-3 py-2 rounded-sm">
          <div className="flex items-center gap-2">
            <UiIcon icon={Wrench} ascii="[DEV]" className="h-4 w-4 text-primary" />
            <span className="text-sm font-bold">DevTools Toolbox</span>
            <span className="badge badge-xs badge-ghost font-mono">{fmtUi('100% Local · Zero Server')}</span>
          </div>

          <div className="join">
            <button
              type="button"
              onClick={() => setTab('json')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 ${tab === 'json' ? 'btn-primary' : 'btn-ghost'}`}
            >
              <UiIcon icon={Braces} ascii="{}" className="h-3 w-3" /> JSON
            </button>
            <button
              type="button"
              onClick={() => setTab('jwt')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 ${tab === 'jwt' ? 'btn-primary' : 'btn-ghost'}`}
            >
              <UiIcon icon={KeyRound} ascii="[KEY]" className="h-3 w-3" /> JWT
            </button>
            <button
              type="button"
              onClick={() => setTab('encode')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 ${tab === 'encode' ? 'btn-primary' : 'btn-ghost'}`}
            >
              <UiIcon icon={Hash} ascii="[#]" className="h-3 w-3" /> Base64 / SHA-256
            </button>
            <button
              type="button"
              onClick={() => setTab('regex')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 ${tab === 'regex' ? 'btn-primary' : 'btn-ghost'}`}
            >
              <UiIcon icon={Regex} ascii=".*" className="h-3 w-3" /> Regex
            </button>
            <button
              type="button"
              onClick={() => setTab('system')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 ${tab === 'system' ? 'btn-primary' : 'btn-ghost'}`}
            >
              <UiIcon icon={Activity} ascii="[SYS]" className="h-3 w-3" /> Worker / D1
            </button>
          </div>
        </div>

        {tab === 'json' && (
          <div className="space-y-2 border border-base-300 bg-base-200/30 p-3 rounded-sm">
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => handleJsonTransform('pretty')} className="btn btn-primary btn-xs">
                Format (2 spaces)
              </button>
              <button type="button" onClick={() => handleJsonTransform('minify')} className="btn btn-secondary btn-xs">
                Minify
              </button>
              <button type="button" onClick={() => handleJsonTransform('sort')} className="btn btn-accent btn-xs">
                Sort Keys A–Z
              </button>
              {jsonOutput && (
                <button
                  type="button"
                  onClick={() => void copyText('json', jsonOutput)}
                  className="btn btn-ghost btn-xs ml-auto gap-1"
                >
                  {copiedKey === 'json' ? (
                    <UiIcon icon={Check} ascii="[OK]" className="h-3 w-3 text-success" />
                  ) : (
                    <UiIcon icon={Copy} ascii="[CPY]" className="h-3 w-3" />
                  )}
                  {copiedKey === 'json' ? 'Copied' : 'Copy Output'}
                </button>
              )}
            </div>
            {jsonErr && <div className="alert alert-error py-1.5 text-[11px] rounded-sm">{jsonErr}</div>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <textarea
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                rows={14}
                placeholder="Paste raw JSON here..."
                className="textarea textarea-bordered w-full font-mono text-[11px] rounded-sm bg-base-100"
              />
              <textarea
                value={jsonOutput}
                readOnly
                rows={14}
                placeholder="Formatted JSON output..."
                className="textarea textarea-bordered w-full font-mono text-[11px] rounded-sm bg-base-100"
              />
            </div>
          </div>
        )}

        {tab === 'jwt' && (
          <div className="space-y-3 border border-base-300 bg-base-200/30 p-3 rounded-sm">
            <textarea
              value={jwtInput}
              onChange={(e) => setJwtInput(e.target.value)}
              rows={3}
              placeholder="Paste JWT token (eyJhbGciOi...) để soi Header & Payload cục bộ trên trình duyệt..."
              className="textarea textarea-bordered w-full font-mono text-[11px] rounded-sm bg-base-100"
            />
            {jwtDecoded && 'error' in jwtDecoded && jwtDecoded.error ? (
              <div className="alert alert-warning py-1.5 text-[11px] rounded-sm">{jwtDecoded.error}</div>
            ) : jwtDecoded && 'header' in jwtDecoded ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="font-semibold text-[11px] text-primary">HEADER</div>
                  <pre className="p-2.5 border border-base-300 bg-base-100 rounded-sm font-mono text-[11px] overflow-auto">
                    {jwtDecoded.header}
                  </pre>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-secondary">PAYLOAD</span>
                    {jwtDecoded.expIso && (
                      <span className={`badge badge-xs ${jwtDecoded.expired ? 'badge-error' : 'badge-success'}`}>
                        {jwtDecoded.expired ? 'Expired' : 'Active'} · {jwtDecoded.expIso}
                      </span>
                    )}
                  </div>
                  <pre className="p-2.5 border border-base-300 bg-base-100 rounded-sm font-mono text-[11px] overflow-auto">
                    {jwtDecoded.payload}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="text-[11px] opacity-65">Dữ liệu JWT được giải mã hoàn toàn offline trong bộ nhớ trình duyệt.</div>
            )}
          </div>
        )}

        {tab === 'encode' && (
          <div className="space-y-3 border border-base-300 bg-base-200/30 p-3 rounded-sm">
            <div className="space-y-1.5">
              <label className="font-semibold text-[11px]">Plain Text / UTF-8 Input</label>
              <textarea
                value={plainInput}
                onChange={(e) => setPlainInput(e.target.value)}
                rows={3}
                className="textarea textarea-bordered w-full font-mono text-[11px] rounded-sm bg-base-100"
              />
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEncodeErr(null);
                    setB64Output(encodeUtf8Base64(plainInput));
                  }}
                  className="btn btn-primary btn-xs"
                >
                  Encode Base64
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEncodeErr(null);
                    try {
                      setB64Output(decodeUtf8Base64(plainInput));
                    } catch {
                      setEncodeErr('Input không phải Base64 hợp lệ');
                    }
                  }}
                  className="btn btn-secondary btn-xs"
                >
                  Decode Base64
                </button>
                <button
                  type="button"
                  onClick={() => void computeSha256(plainInput)}
                  className="btn btn-accent btn-xs"
                >
                  Hash SHA-256
                </button>
              </div>
              {encodeErr && <div className="text-error text-[11px]">{encodeErr}</div>}
              {b64Output && (
                <div className="border border-base-300 bg-base-100 p-2 rounded-sm font-mono text-[11px] break-all flex items-start justify-between gap-2">
                  <span>{b64Output}</span>
                  <button type="button" onClick={() => void copyText('b64', b64Output)} className="btn btn-ghost btn-xs shrink-0">
                    {copiedKey === 'b64' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
              {sha256Hex && (
                <div className="border border-base-300 bg-base-100 p-2 rounded-sm font-mono text-[11px] break-all flex items-center justify-between gap-2">
                  <span>SHA-256: {sha256Hex}</span>
                  <button type="button" onClick={() => void copyText('sha', sha256Hex)} className="btn btn-ghost btn-xs shrink-0">
                    {copiedKey === 'sha' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
            </div>

            <div className="border-t border-base-300 pt-2.5 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1 font-semibold">
                <UiIcon icon={Palette} ascii="[CLR]" className="h-3.5 w-3.5 text-primary" /> Color Inspector:
              </span>
              <input
                type="color"
                value={colorHex}
                onChange={(e) => setColorHex(e.target.value)}
                className="h-6 w-10 cursor-pointer rounded-sm border border-base-300 bg-transparent"
              />
              <code className="bg-base-100 px-2 py-0.5 border border-base-300 rounded-sm">{colorHex}</code>
              <code className="bg-base-100 px-2 py-0.5 border border-base-300 rounded-sm">{parsedRgb}</code>
            </div>
          </div>
        )}

        {tab === 'regex' && (
          <div className="space-y-2.5 border border-base-300 bg-base-200/30 p-3 rounded-sm">
            <div className="flex flex-wrap items-center gap-2">
              <label className="font-mono text-[11px] flex-1 min-w-[200px]">
                <span className="opacity-70 mr-1">Pattern /</span>
                <input
                  type="text"
                  value={regexPattern}
                  onChange={(e) => setRegexPattern(e.target.value)}
                  className="input input-xs w-full font-mono rounded-sm border-base-300 bg-base-100"
                />
              </label>
              <label className="font-mono text-[11px] w-24">
                <span className="opacity-70 mr-1">Flags</span>
                <input
                  type="text"
                  value={regexFlags}
                  onChange={(e) => setRegexFlags(e.target.value)}
                  className="input input-xs w-full font-mono rounded-sm border-base-300 bg-base-100"
                />
              </label>
            </div>
            {regexEval.error && <div className="text-error text-[11px]">{regexEval.error}</div>}
            <textarea
              value={regexSample}
              onChange={(e) => setRegexSample(e.target.value)}
              rows={4}
              className="textarea textarea-bordered w-full font-mono text-[11px] rounded-sm bg-base-100"
            />
            <div className="border border-base-300 bg-base-100 p-2 rounded-sm">
              <div className="font-semibold text-[11px] mb-1">
                Matches ({regexEval.matches.length})
              </div>
              <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                {regexEval.matches.map((m, i) => (
                  <span key={`${m.index}-${i}`} className="badge badge-sm badge-primary badge-outline">
                    &quot;{m.text}&quot; @{m.index}
                  </span>
                ))}
                {regexEval.matches.length === 0 && <span className="opacity-60">No matches</span>}
              </div>
            </div>
          </div>
        )}

        {tab === 'system' && (
          <div className="space-y-3 border border-base-300 bg-base-200/30 p-3 rounded-sm font-mono">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-xs flex items-center gap-2">
                <UiIcon icon={Activity} ascii="[SYS]" className="h-4 w-4 text-success" />
                <span>Cloudflare Worker &amp; D1 Monitor</span>
                {sysStatus?.ok && <span className="badge badge-xs badge-success">ONLINE</span>}
              </div>
              <button
                type="button"
                disabled={sysLoading}
                onClick={() => void loadSystemStatus()}
                className="btn btn-xs btn-primary gap-1"
              >
                <UiIcon icon={RefreshCw} ascii="[~]" className={`h-3 w-3 ${sysLoading ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>

            {sysErr && <div className="text-error text-[11px]">{sysErr}</div>}

            {sysStatus && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                <div className="border border-base-300 bg-base-100 p-2.5 space-y-1 rounded-sm">
                  <div className="font-bold text-primary">Runtime Metadata</div>
                  <div>Service: <span className="text-info">{sysStatus.service}</span></div>
                  <div>Host: <span className="text-success">{sysStatus.host}</span></div>
                  <div>Colo: <span className="text-warning">{sysStatus.colo}</span> · Env: {sysStatus.environment}</div>
                  <div>Cron: <code>{sysStatus.cronSchedule}</code></div>
                  <div>Server Time: {new Date(sysStatus.serverTimeMs).toISOString()}</div>
                </div>
                <div className="border border-base-300 bg-base-100 p-2.5 space-y-1 rounded-sm">
                  <div className="font-bold text-secondary">D1 Database Counts</div>
                  <div>Registered Users: <span className="font-bold">{sysStatus.dbCounts.users}</span></div>
                  <div>Mutant Gardens: <span className="font-bold">{sysStatus.dbCounts.mutantGardens}</span></div>
                  <div>Open P2P Seed Listings: <span className="font-bold text-secondary">{sysStatus.dbCounts.openMutantListings}</span></div>
                  <div>Server Logs: <span className="font-bold">{sysStatus.dbCounts.serverLogs}</span></div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
