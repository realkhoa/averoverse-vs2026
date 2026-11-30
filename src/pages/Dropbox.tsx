import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  Copy,
  Download,
  FileUp,
  HardDrive,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { AuthUser, DropboxFileItem } from '../../shared/types';
import { deleteDropboxFile, fetchDropboxFiles, uploadDropboxFile } from '../services/workerApi';

/**
 * @file src/pages/Dropbox.tsx
 * @brief Authenticated 1-hour temporary file dropbox backed by Cloudflare R2 and D1 metadata.
 */

export interface DropboxProps {
  /** @brief Currently signed-in user; null when unauthenticated (uploads strictly blocked). */
  readonly currentUser?: AuthUser | null;
  /** @brief Callback opening the IDE login modal for unauthenticated visitors. */
  readonly onOpenAuthModal?: () => void;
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
 * @brief Renders the authenticated 1-hour R2 Temporary Dropbox workspace inside EditorWell.
 * @param props Component properties.
 * @return Dropbox React JSX element.
 */
export function Dropbox({ currentUser, onOpenAuthModal }: DropboxProps) {
  const [files, setFiles] = useState<DropboxFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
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

  /** @brief Uploads a list of selected or dropped files sequentially with live progress tracking. */
  const handleUploadFiles = async (selectedList: FileList | null) => {
    if (!currentUser || !selectedList || selectedList.length === 0) return;
    setUploading(true);
    setNotice(null);
    let uploadedCount = 0;
    try {
      for (const file of Array.from(selectedList)) {
        setUploadPct(0);
        const created = await uploadDropboxFile(file, (pct) => setUploadPct(pct));
        setFiles((prev) => [created, ...prev.filter((f) => f.id !== created.id)]);
        uploadedCount += 1;
      }
      setNotice({
        kind: 'ok',
        text: `Đã upload ${uploadedCount} file lên Cloudflare R2. File sẽ tự động bị xóa sau đúng 1 tiếng.`,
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

  /** @brief Copies the full signed 1-hour expiring share URL to clipboard. */
  const handleCopyLink = async (file: DropboxFileItem) => {
    const absUrl = `${window.location.origin}${file.downloadUrl}`;
    try {
      await navigator.clipboard.writeText(absUrl);
      setCopiedId(file.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === file.id ? null : prev)), 2000);
    } catch {
      setNotice({ kind: 'ok', text: `Link tải (1h): ${absUrl}` });
    }
  };

  const totalUsedBytes = files.reduce((sum, f) => sum + f.sizeBytes, 0);

  return (
    <div className="h-full w-full overflow-auto bg-base-100 text-base-content p-3 sm:p-5">
      <div className="max-w-5xl mx-auto space-y-4">
        {/* Header Banner */}
        <div className="border border-base-300 bg-base-200/70 rounded-sm p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <HardDrive className="h-5 w-5 text-primary" />
              <h1 className="text-base font-bold">AveroVerse Temporary Dropbox (Cloudflare R2)</h1>
              <span className="badge badge-sm badge-warning font-mono gap-1">
                <Clock className="h-3 w-3" /> TTL 1 tiếng tự xóa
              </span>
            </div>
            <p className="text-xs text-base-content/75">
              Lưu trữ tạm trên R2 bucket <code className="bg-base-300 px-1 rounded">averoverse-dropbox</code>.
              Chỉ tài khoản đã đăng nhập mới được phép upload; link chia sẻ và file tự hủy hoàn toàn sau 60 phút.
            </p>
          </div>

          {currentUser && (
            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="badge badge-outline badge-success gap-1">
                <ShieldCheck className="h-3 w-3" /> @{currentUser.username}
              </span>
              <span className="badge badge-ghost">
                {files.length} file · {formatFileSize(totalUsedBytes)}
              </span>
              <button
                type="button"
                onClick={() => void loadFiles()}
                disabled={loading}
                className="btn btn-xs btn-ghost border border-base-300"
              >
                <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Làm mới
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
            <Lock className="h-10 w-10 text-warning mx-auto" />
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
              <FileUp className="h-8 w-8 text-primary mx-auto mb-2" />
              <div className="text-sm font-medium mb-1">
                Kéo thả file vào đây hoặc bấm để chọn từ máy tính
              </div>
              <div className="text-[11px] text-base-content/70 mb-3">
                Giới hạn tối đa <strong>95 MB / file</strong> (Cloudflare Worker edge 100 MB cap) · Tự xóa sau <strong>60 phút</strong>
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="btn btn-sm btn-primary"
              >
                {uploading ? `Đang upload (${uploadPct}%)...` : 'Chọn file để Upload'}
              </button>

              {uploading && (
                <div className="max-w-md mx-auto mt-3 space-y-1">
                  <progress
                    className="progress progress-primary w-full"
                    value={uploadPct}
                    max={100}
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
                            {file.fileName}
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
                              <a
                                href={file.downloadUrl}
                                download={file.fileName}
                                className="btn btn-xs btn-success btn-outline gap-1"
                              >
                                <Download className="h-3 w-3" /> Tải
                              </a>
                              <button
                                type="button"
                                onClick={() => void handleCopyLink(file)}
                                className="btn btn-xs btn-info btn-outline gap-1"
                              >
                                <Copy className="h-3 w-3" />
                                {copiedId === file.id ? 'Đã chép!' : 'Link 1h'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(file)}
                                className="btn btn-xs btn-error btn-outline gap-1"
                                title="Xóa ngay"
                              >
                                <Trash2 className="h-3 w-3" />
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
              <div className="font-bold text-primary">CLI / External Client Usage (Bearer Token):</div>
              <div className="opacity-85 break-all">
                curl -X POST https://averoverse-vs2026.nbk2124-z.workers.dev/api/dropbox/upload -H
                &quot;Authorization: Bearer &lt;TOKEN&gt;&quot; -H &quot;X-File-Name: demo.zip&quot; --data-binary
                @demo.zip
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
