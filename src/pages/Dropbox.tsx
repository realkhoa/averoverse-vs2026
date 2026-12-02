import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import {
  Clock,
  Copy,
  Download,
  FileUp,
  HardDrive,
  KeyRound,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { AuthUser, DropboxFileItem } from '../../shared/types';
import { UiIcon, UiProgressBar } from '../components/StealthPrimitives';
import { deleteDropboxFile, fetchDropboxFiles, uploadDropboxFile } from '../services/workerApi';
import { StealthText } from '../utils/stealthText';
import { useUiMode } from '../utils/uiMode';

/**
 * @file src/pages/Dropbox.tsx
 * @brief Authenticated 1-hour temporary file dropbox backed by Cloudflare R2, D1 metadata, optional PIN guard, and QR code sharing.
 * @note Uses `qrcode-generator` (MIT License, Kazuhiko Arase) to generate vector SVG QR codes offline.
 */

export interface DropboxProps {
  /** @brief Currently signed-in user; null when unauthenticated (uploads strictly blocked). */
  readonly currentUser?: AuthUser | null;
  /** @brief Callback opening the IDE login modal for unauthenticated visitors. */
  readonly onOpenAuthModal?: () => void;
}

/**
 * @brief Generates a clean SVG markup string for a QR code encoding the given URL.
 * @param payload Share URL or text payload to encode into the QR matrix.
 * @return SVG string ready for sanitized inline rendering, or empty string on error.
 */
function buildQrSvgMarkup(payload: string): string {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(payload);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  } catch {
    return '';
  }
}

/**
 * @brief Generates a crisp monospace ASCII QR matrix for Stealth Mode without rendering `<svg>`.
 * @param payload Share URL or text payload to encode into the QR matrix.
 * @return Multi-line ASCII string using `##` dark modules and double spaces.
 */
function buildQrAsciiMatrix(payload: string): string {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(payload);
    qr.make();
    const count = qr.getModuleCount();
    const rows: string[] = [];
    for (let r = 0; r < count; r += 1) {
      let line = '';
      for (let c = 0; c < count; c += 1) {
        line += qr.isDark(r, c) ? '##' : '  ';
      }
      rows.push(line);
    }
    return rows.join('\n');
  } catch {
    return '';
  }
}

/**
 * @brief Formats byte sizes cleanly into B, KB, or MB units.
 * @param bytes File size in bytes.
 * @return Formatted size string.
 */
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * @brief Formats remaining time in MM:SS until 1-hour expiration.
 * @param expiresAtMs Expiration epoch milliseconds.
 * @param nowMs Current epoch milliseconds.
 * @return Formatted countdown or "Đã hết hạn".
 */
function formatRemainingTtl(expiresAtMs: number, nowMs: number): string {
  const sec = Math.max(0, Math.floor((expiresAtMs - nowMs) / 1000));
  if (sec <= 0) return 'Đang xóa...';
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/**
 * @brief Validates an optional 4-8 digit numeric share PIN.
 * @param raw Raw PIN input string.
 * @return Sanitized digits only (empty if cleared).
 */
function sanitizePinInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 8);
}

/**
 * @brief Renders the authenticated 1-hour R2 Temporary Dropbox workspace inside EditorWell.
 * @param props Component properties.
 * @return Dropbox React JSX element.
 */
export function Dropbox({ currentUser, onOpenAuthModal }: DropboxProps) {
  const { isStealth } = useUiMode();
  const [files, setFiles] = useState<DropboxFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadPin, setUploadPin] = useState('');
  const [filePins, setFilePins] = useState<Record<string, string>>({});
  const [pinPrompt, setPinPrompt] = useState<{
    file: DropboxFileItem;
    action: 'download' | 'copy' | 'qr';
    value: string;
  } | null>(null);
  const [qrModal, setQrModal] = useState<{
    file: DropboxFileItem;
    url: string;
    includePin: boolean;
  } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  /** @brief Loads active 1-hour R2 objects owned by the authenticated user. */
  const loadFiles = useCallback(async () => {
    if (!currentUser) {
      setFiles([]);
      return;
    }
    setLoading(true);
    try {
      const data = await fetchDropboxFiles();
      setFiles(data.files);
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Không tải được danh sách file.',
      });
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  // Update 1s countdown clock and auto-purge expired items from local UI view
  useEffect(() => {
    if (!currentUser || files.length === 0) return;
    const id = window.setInterval(() => {
      const ts = Date.now();
      setNowMs(ts);
      setFiles((prev) => prev.filter((f) => f.expiresAtMs > ts));
    }, 1000);
    return () => window.clearInterval(id);
  }, [currentUser, files.length]);

  /** @brief Builds an absolute download URL, optionally appending a verified share PIN. */
  const buildAbsoluteUrl = useCallback(
    (file: DropboxFileItem, pin?: string) => {
      const base = `${window.location.origin}${file.downloadUrl}`;
      if (file.hasPin && pin) {
        const sep = base.includes('?') ? '&' : '?';
        return `${base}${sep}pin=${encodeURIComponent(pin)}`;
      }
      return base;
    },
    [],
  );

  /** @brief Uploads a list of selected or dropped files sequentially with optional 4-8 digit PIN guard. */
  const handleUploadFiles = async (selectedList: FileList | null) => {
    if (!currentUser || !selectedList || selectedList.length === 0) return;
    const cleanPin = sanitizePinInput(uploadPin);
    if (cleanPin.length > 0 && cleanPin.length < 4) {
      setNotice({
        kind: 'err',
        text: 'Mã PIN bảo vệ phải dài 4–8 chữ số (hoặc để trống nếu không đặt PIN).',
      });
      return;
    }

    setUploading(true);
    setNotice(null);
    let uploadedCount = 0;
    try {
      for (const file of Array.from(selectedList)) {
        setUploadPct(0);
        const created = await uploadDropboxFile(
          file,
          (pct) => setUploadPct(pct),
          cleanPin || undefined,
        );
        if (cleanPin) {
          setFilePins((prev) => ({ ...prev, [created.id]: cleanPin }));
        }
        setFiles((prev) => [created, ...prev.filter((f) => f.id !== created.id)]);
        uploadedCount += 1;
      }
      setNotice({
        kind: 'ok',
        text: `Đã upload ${uploadedCount} file lên Cloudflare R2${cleanPin ? ' (đã khóa PIN)' : ''}. File tự động xóa sau đúng 1 tiếng.`,
      });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Upload thất bại.',
      });
    } finally {
      setUploading(false);
      setUploadPct(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  /** @brief Permanently removes an uploaded file before its 1-hour TTL expires. */
  const handleDelete = async (file: DropboxFileItem) => {
    try {
      await deleteDropboxFile(file.id);
      setFiles((prev) => prev.filter((item) => item.id !== file.id));
      setNotice({ kind: 'ok', text: `Đã xóa "${file.fileName}" khỏi R2.` });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Không thể xóa file.',
      });
    }
  };

  /** @brief Executes download, clipboard copy, or QR display, prompting for PIN first if required. */
  const handleFileAction = async (
    file: DropboxFileItem,
    action: 'download' | 'copy' | 'qr',
    explicitPin?: string,
  ) => {
    const knownPin = explicitPin ?? filePins[file.id];
    if (file.hasPin && !knownPin && action !== 'qr') {
      setPinPrompt({ file, action, value: '' });
      return;
    }

    const absUrl = buildAbsoluteUrl(file, knownPin);
    if (action === 'download') {
      const a = document.createElement('a');
      a.href = absUrl;
      a.download = file.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }

    if (action === 'qr') {
      setQrModal({
        file,
        url: buildAbsoluteUrl(file, knownPin),
        includePin: Boolean(file.hasPin && knownPin),
      });
      return;
    }

    try {
      await navigator.clipboard.writeText(absUrl);
      setCopiedId(file.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === file.id ? null : prev)), 2000);
    } catch {
      setNotice({ kind: 'ok', text: `Link tải (1h): ${absUrl}` });
    }
  };

  const qrSvg = useMemo(() => {
    if (!qrModal) return '';
    const knownPin = qrModal.includePin ? filePins[qrModal.file.id] : undefined;
    const encodedUrl = buildAbsoluteUrl(qrModal.file, knownPin);
    return buildQrSvgMarkup(encodedUrl);
  }, [qrModal, filePins, buildAbsoluteUrl]);

  const totalUsedBytes = files.reduce((sum, f) => sum + f.sizeBytes, 0);

  return (
    <div className="h-full w-full overflow-auto bg-base-100 text-base-content p-3 sm:p-5">
      <div className="max-w-5xl mx-auto space-y-4">
        {/* Header Banner */}
        <div className="border border-base-300 bg-base-200/70 rounded-sm p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <UiIcon icon={HardDrive} ascii="[R2]" className="h-5 w-5 text-primary" />
              <h1 className="text-base font-bold">AveroVerse Temporary Dropbox (Cloudflare R2)</h1>
              <span className="badge badge-sm badge-warning font-mono gap-1">
                <UiIcon icon={Clock} ascii="[T]" className="h-3 w-3" /> TTL 1 tiếng tự xóa
              </span>
            </div>
            <p className="text-xs text-base-content/75">
              Lưu trữ tạm trên R2 bucket <code className="bg-base-300 px-1 rounded">averoverse-dropbox</code>.
              Hỗ trợ đặt mã PIN 4–8 số bảo vệ link tải và xuất QR Code chia sẻ nhanh qua điện thoại.
            </p>
          </div>

          {currentUser && (
            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="badge badge-outline badge-success gap-1">
                <UiIcon icon={ShieldCheck} ascii="[USR]" className="h-3 w-3" /> @{currentUser.username}
              </span>
              <span className="badge badge-ghost">
                <StealthText text={`${files.length} file · ${formatFileSize(totalUsedBytes)}`} />
              </span>
              <button
                type="button"
                onClick={() => void loadFiles()}
                disabled={loading}
                className="btn btn-xs btn-ghost border border-base-300"
              >
                <UiIcon icon={RefreshCw} ascii="[~]" className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Làm mới
              </button>
            </div>
          )}
        </div>

        {notice && (
          <div
            className={`alert text-xs rounded-sm py-2 ${
              notice.kind === 'ok' ? 'alert-success' : 'alert-error'
            }`}
          >
            <span>{notice.text}</span>
          </div>
        )}

        {/* Strict Auth Gate */}
        {!currentUser ? (
          <div className="border border-warning/50 bg-warning/5 rounded-sm p-8 text-center space-y-3">
            <UiIcon icon={Lock} ascii="[LOCK]" className="h-10 w-10 text-warning mx-auto" />
            <h2 className="text-sm font-bold">Yêu cầu đăng nhập để dùng Dropbox</h2>
            <p className="text-xs text-base-content/75 max-w-md mx-auto">
              Để bảo vệ dung lượng lưu trữ Cloudflare R2 và gắn quyền sở hữu từng file (tối đa 95 MB/file,
              tự xóa sau 1 tiếng), hệ thống chỉ cho phép người dùng đã đăng nhập thực hiện upload và quản lý file.
            </p>
            <button
              type="button"
              onClick={() => onOpenAuthModal?.()}
              className="btn btn-sm btn-primary font-medium"
            >
              Đăng nhập / Đăng ký tài khoản
            </button>
          </div>
        ) : (
          <>
            {/* Drag & Drop Upload Box */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                void handleUploadFiles(e.dataTransfer.files);
              }}
              className={`border-2 border-dashed rounded-sm p-6 text-center transition-colors ${
                dragOver
                  ? 'border-primary bg-primary/10'
                  : 'border-base-300 bg-base-200/30 hover:border-primary/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => void handleUploadFiles(e.target.files)}
              />
              <UiIcon icon={FileUp} ascii="[UPLOAD]" className="h-8 w-8 text-primary mx-auto mb-2" />
              <div className="text-sm font-medium mb-1">
                Kéo thả file vào đây hoặc bấm để chọn từ máy tính
              </div>
              <div className="text-[11px] text-base-content/70 mb-3">
                Giới hạn tối đa <strong>95 MB / file</strong> <StealthText text="·" /> Tự xóa sau <strong>60 phút</strong>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
                <label className="inline-flex items-center gap-1.5 rounded-sm border border-base-300 bg-base-100 px-2.5 py-1 text-[11px]">
                  <UiIcon icon={KeyRound} ascii="[PIN]" className="h-3.5 w-3.5 text-warning" />
                  <span className="opacity-75">Mã PIN (tuỳ chọn 4–8 số):</span>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={uploadPin}
                    onChange={(e) => setUploadPin(sanitizePinInput(e.target.value))}
                    placeholder="Trống = mở"
                    className="w-24 bg-transparent font-mono outline-none"
                  />
                </label>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="btn btn-sm btn-primary"
                >
                  {uploading ? `Đang upload (${uploadPct}%)...` : 'Chọn file để Upload'}
                </button>
              </div>

              {uploading && (
                <div className="max-w-md mx-auto mt-3 space-y-1">
                  <UiProgressBar
                    tone="primary"
                    className="w-full"
                    value={uploadPct}
                    max={100}
                    width={24}
                  />
                  <div className="text-[11px] font-mono text-primary">{uploadPct}%</div>
                </div>
              )}
            </div>

            {/* Active Files List */}
            <div className="border border-base-300 rounded-sm bg-base-200/20 overflow-hidden">
              <div className="px-3 py-2 bg-base-200/60 border-b border-base-300 flex items-center justify-between text-xs font-semibold">
                <span>Danh sách file đang hoạt động (tự hủy sau 1 giờ)</span>
                <span className="font-mono text-[11px] opacity-75">
                  Cron cleanup tự động quét mỗi 5 phút
                </span>
              </div>

              {files.length === 0 ? (
                <div className="p-6 text-center text-xs text-base-content/60">
                  Chưa có file nào còn hạn. Hãy upload file đầu tiên — file sẽ tồn tại 60 phút trên Cloudflare R2.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="table table-xs w-full">
                    <thead>
                      <tr className="bg-base-200/40 text-[11px]">
                        <th>Tên file</th>
                        <th className="text-right">Kích thước</th>
                        <th>Định dạng</th>
                        <th className="text-right">Còn lại</th>
                        <th className="text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {files.map((file) => (
                        <tr key={file.id} className="hover:bg-base-200/40">
                          <td className="font-mono font-medium max-w-xs truncate" title={file.fileName}>
                            <span className="inline-flex items-center gap-1.5">
                              {file.hasPin && (
                                <span
                                  className="badge badge-xs badge-warning badge-outline gap-0.5"
                                  title="Được bảo vệ bằng mã PIN"
                                >
                                  <UiIcon icon={Lock} ascii="[PIN]" className="h-2.5 w-2.5" /> PIN
                                </span>
                              )}
                              <span className="truncate">{file.fileName}</span>
                            </span>
                          </td>
                          <td className="text-right font-mono">{formatFileSize(file.sizeBytes)}</td>
                          <td className="font-mono text-[11px] opacity-75 max-w-[140px] truncate">
                            {file.contentType}
                          </td>
                          <td className="text-right font-mono text-warning font-semibold">
                            {formatRemainingTtl(file.expiresAtMs, nowMs)}
                          </td>
                          <td className="text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleFileAction(file, 'download')}
                                className="btn btn-xs btn-success btn-outline gap-1"
                              >
                                <UiIcon icon={Download} ascii="[DL]" className="h-3 w-3" /> Tải
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleFileAction(file, 'copy')}
                                className="btn btn-xs btn-info btn-outline gap-1"
                              >
                                <UiIcon icon={Copy} ascii="[CPY]" className="h-3 w-3" />
                                {copiedId === file.id ? 'Đã chép!' : 'Link 1h'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleFileAction(file, 'qr')}
                                className="btn btn-xs btn-primary btn-outline gap-1"
                                title="Tạo mã QR chia sẻ nhanh"
                              >
                                <UiIcon icon={QrCode} ascii="[QR]" className="h-3 w-3" /> QR
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(file)}
                                className="btn btn-xs btn-error btn-outline gap-1"
                                title="Xóa ngay"
                              >
                                <UiIcon icon={Trash2} ascii="[DEL]" className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* External API Reference */}
            <div className="border border-base-300 bg-base-200/30 rounded-sm p-3 text-[11px] font-mono space-y-1">
              <div className="font-bold text-primary">CLI / External Client Usage (Bearer Token + Optional PIN):</div>
              <div className="opacity-85 break-all">
                curl -X POST https://averoverse-vs2026.nbk2124-z.workers.dev/api/dropbox/upload -H
                &quot;Authorization: Bearer &lt;TOKEN&gt;&quot; -H &quot;X-File-Name: demo.zip&quot; -H
                &quot;X-Dropbox-Pin: 1234&quot; --data-binary @demo.zip
              </div>
            </div>
          </>
        )}
      </div>

      {/* PIN Prompt Modal */}
      {pinPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-xs rounded-sm border border-base-300 bg-base-100 p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold flex items-center gap-1.5">
                <UiIcon icon={Lock} ascii="[PIN]" className="h-3.5 w-3.5 text-warning" /> Nhập PIN mở khóa file
              </h3>
              <button
                type="button"
                onClick={() => setPinPrompt(null)}
                className="btn btn-ghost btn-xs h-5 w-5 p-0"
              >
                <UiIcon icon={X} ascii="[x]" className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-[11px] opacity-75 truncate">{pinPrompt.file.fileName}</p>
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              autoFocus
              value={pinPrompt.value}
              onChange={(e) =>
                setPinPrompt((prev) =>
                  prev ? { ...prev, value: sanitizePinInput(e.target.value) } : null,
                )
              }
              placeholder="PIN 4–8 số..."
              className="input input-sm input-bordered w-full font-mono text-center"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPinPrompt(null)} className="btn btn-xs btn-ghost">
                Hủy
              </button>
              <button
                type="button"
                disabled={pinPrompt.value.length < 4}
                onClick={() => {
                  const { file, action, value } = pinPrompt;
                  setFilePins((prev) => ({ ...prev, [file.id]: value }));
                  setPinPrompt(null);
                  void handleFileAction(file, action, value);
                }}
                className="btn btn-xs btn-primary"
              >
                Xác nhận
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QR Code Modal */}
      {qrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-sm rounded-sm border border-base-300 bg-base-100 p-4 shadow-xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-base-300 pb-2">
              <span className="font-bold flex items-center gap-1.5">
                <UiIcon icon={QrCode} ascii="[QR]" className="h-4 w-4 text-primary" /> QR Share (Hết hạn sau 1h)
              </span>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="btn btn-ghost btn-xs h-5 w-5 p-0"
              >
                <UiIcon icon={X} ascii="[x]" className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="font-mono text-[11px] font-semibold truncate">{qrModal.file.fileName}</div>
            {isStealth ? (
              (() => {
                const asciiQr = buildQrAsciiMatrix(qrModal.url);
                return asciiQr ? (
                  <pre className="mx-auto max-w-full overflow-auto rounded-sm border border-base-300 bg-white p-2 font-mono text-[7px] leading-[1.0] text-black">
                    {asciiQr}
                  </pre>
                ) : null;
              })()
            ) : (
              qrSvg && (
                <div
                  className="mx-auto w-48 h-48 rounded-sm border border-base-300 bg-white p-2"
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
              )
            )}
            {qrModal.file.hasPin && filePins[qrModal.file.id] && (
              <label className="flex items-center gap-2 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={qrModal.includePin}
                  onChange={(e) =>
                    setQrModal((prev) =>
                      prev ? { ...prev, includePin: e.target.checked } : null,
                    )
                  }
                  className="checkbox checkbox-xs checkbox-warning"
                />
                <span>Nhúng sẵn PIN vào mã QR để quét tải 1 chạm</span>
              </label>
            )}
            <div className="font-mono text-[10px] opacity-70 break-all bg-base-200 p-2 rounded-sm">
              {buildAbsoluteUrl(
                qrModal.file,
                qrModal.includePin ? filePins[qrModal.file.id] : undefined,
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
