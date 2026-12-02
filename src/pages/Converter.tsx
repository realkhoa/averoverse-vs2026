/**
 * @file src/pages/Converter.tsx
 * @brief 100% client-side accelerated media converter using Native Canvas, WebCodecs GPU (mediabunny), and Multi-Thread ffmpeg.wasm.
 * @details Executes entirely in browser memory with zero Worker uploads. Prioritizes native Canvas (images) and
 * hardware-accelerated WebCodecs (video/audio/remux), transparently falling back to MT/ST ffmpeg.wasm for exotic formats.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import {
  CloudUpload,
  Copy,
  Cpu,
  Download,
  Eye,
  FileAudio,
  FileImage,
  FileVideo,
  FolderPlus,
  Loader2,
  Play,
  RotateCw,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Terminal,
  Trash2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { AuthUser } from '../../shared/types';
import { uploadDropboxFile } from '../services/workerApi';
import { StealthMediaGate, UiIcon, UiProgressBar } from '../components/StealthPrimitives';
import { StealthText, useStealthFormatter } from '../utils/stealthText';
import { tryFastCanvasImageConvert, tryFastWebCodecsConvert } from '../converter/fastEngine';
import {
  OUTPUT_FORMATS,
  buildFfmpegArgs,
  buildOutputFileName,
  defaultTargetForInput,
  detectMediaKind,
  getFileExt,
  getOutputFormatSpec,
  type MediaKind,
  type ScalePreset,
} from '../converter/mediaFormats';

const CORE_VERSION = '0.12.10';
const MT_CDN_MIRRORS = [
  `https://cdn.jsdelivr.net/npm/@ffmpeg/core-mt@${CORE_VERSION}/dist/esm`,
  `https://unpkg.com/@ffmpeg/core-mt@${CORE_VERSION}/dist/esm`,
] as const;
const ST_CDN_MIRRORS = [
  `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VERSION}/dist/esm`,
  `https://unpkg.com/@ffmpeg/core@${CORE_VERSION}/dist/esm`,
] as const;

type EngineState = 'idle' | 'loading' | 'ready' | 'error';
type JobStatus = 'pending' | 'processing' | 'done' | 'error';
type AccelerationMode = 'turbo' | 'copy' | 'ffmpeg-balanced';

/** @brief Props accepted by the pure-client Media Converter workspace. */
export interface ConverterProps {
  /** Signed-in user if authenticated (enables 1-click Save to 1h R2 Dropbox). */
  readonly currentUser?: AuthUser | null;
  /** Callback opening IDE Auth Modal if guest clicks Save to Dropbox. */
  readonly onOpenAuthModal?: () => void;
}

/** @brief Represents a single file item queued for client-side transcoding. */
interface QueueItem {
  readonly id: string;
  readonly file: File;
  readonly inputKind: MediaKind;
  readonly targetExt: string;
  readonly status: JobStatus;
  readonly progressPct: number;
  readonly errorMsg?: string;
  readonly outputUrl?: string;
  readonly outputName?: string;
  readonly outputSize?: number;
  readonly outputKind?: 'image' | 'video' | 'audio';
  readonly durationMs?: number;
  readonly engineTag?: string;
  readonly dropboxUrl?: string;
  readonly dropboxUploading?: boolean;
  readonly dropboxCopied?: boolean;
  readonly dropboxError?: string;
}

/**
 * @brief Formats raw byte size into compact B, KB, or MB representation.
 * @param bytes Byte count.
 * @return Human-readable file size string.
 */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * @brief Generates a compact unique job identifier without requiring crypto context assumptions.
 * @return Unique identifier string.
 */
function makeJobId(): string {
  return `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * @brief Triggers a browser file download from an object URL and filename.
 * @param url Object URL pointing to the converted Blob.
 * @param fileName Suggested download filename.
 * @return void
 */
function triggerBrowserDownload(url: string, fileName: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/**
 * @brief Renders the appropriate category icon for an input or output media kind.
 * @param kind Detected media category.
 * @return Lucide icon JSX element.
 */
function MediaKindIcon({ kind }: { readonly kind: MediaKind }) {
  if (kind === 'video') return <UiIcon icon={FileVideo} ascii="[VID]" className="h-4 w-4 text-[#4fc1ff]" />;
  if (kind === 'image') return <UiIcon icon={FileImage} ascii="[IMG]" className="h-4 w-4 text-[#4ec9b0]" />;
  if (kind === 'audio') return <UiIcon icon={FileAudio} ascii="[AUD]" className="h-4 w-4 text-[#dcdcaa]" />;
  return <UiIcon icon={SlidersHorizontal} ascii="[DAT]" className="h-4 w-4 text-[#858585]" />;
}

/**
 * @brief Renders the pure frontend accelerated Media Converter workspace inside EditorWell.
 * @details Routes jobs through Canvas GPU (images), WebCodecs GPU / Remux (videos/audio), and Multi-Thread ffmpeg.wasm fallback.
 * @param props Component properties.
 * @return Converter React JSX element.
 */
export function Converter({ currentUser, onOpenAuthModal }: ConverterProps = {}) {
  const fmtUi = useStealthFormatter();
  const isCrossOriginIsolated = typeof window !== 'undefined' && window.crossOriginIsolated === true;
  const hasWebCodecs = typeof VideoEncoder !== 'undefined';

  const [engineState, setEngineState] = useState<EngineState>('idle');
  const [engineNote, setEngineNote] = useState<string>(
    'Chỉ tải WASM khi gặp format lạ (Ảnh & MP4/WebM chạy GPU ngay lập tức)',
  );
  const [loadedMode, setLoadedMode] = useState<'mt' | 'st' | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Global preset controls
  const [accelMode, setAccelMode] = useState<AccelerationMode>('turbo');
  const [globalTarget, setGlobalTarget] = useState<string>('auto');
  const [quality, setQuality] = useState<number>(82);
  const [scaleWidth, setScaleWidth] = useState<ScalePreset>(0);
  const [fps, setFps] = useState<number>(0);
  const [rotateDeg, setRotateDeg] = useState<0 | 90 | 180 | 270>(0);
  const [muteAudio, setMuteAudio] = useState<boolean>(false);
  const [trimStartSec, setTrimStartSec] = useState<string>('');
  const [trimDurationSec, setTrimDurationSec] = useState<string>('');

  // Preview & log console
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [showLogs, setShowLogs] = useState<boolean>(false);
  const [logs, setLogs] = useState<string[]>([]);

  const ffmpegRef = useRef<FFmpeg | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const cancelRequestedRef = useRef<boolean>(false);
  const activeFastCancelRef = useRef<(() => Promise<void>) | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());

  /** @brief Revokes all created Blob URLs cleanly when Converter unmounts. */
  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
      if (ffmpegRef.current) {
        try {
          ffmpegRef.current.terminate();
        } catch {
          // Ignore termination cleanup errors on unmount
        }
        ffmpegRef.current = null;
      }
    };
  }, []);

  /**
   * @brief Appends a formatted line to the bounded in-page FFmpeg/Accelerator log viewer.
   * @param line Raw log string.
   * @return void
   */
  const pushLog = useCallback((line: string) => {
    const clean = line.trim();
    if (!clean) return;
    setLogs((prev) => {
      const next = [...prev, clean];
      return next.length > 100 ? next.slice(next.length - 100) : next;
    });
  }, []);

  /**
   * @brief Uploads a completed local Blob output directly to the user's 1-hour Cloudflare R2 Dropbox.
   * @param item Completed queue item with Blob URL and output filename.
   */
  const handleSaveToDropbox = useCallback(
    async (item: QueueItem) => {
      if (!currentUser) {
        onOpenAuthModal?.();
        return;
      }
      if (!item.outputUrl || !item.outputName) return;
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id ? { ...q, dropboxUploading: true, dropboxError: undefined } : q,
        ),
      );
      try {
        const res = await fetch(item.outputUrl);
        const blob = await res.blob();
        const file = new File([blob], item.outputName, {
          type: blob.type || 'application/octet-stream',
        });
        const uploaded = await uploadDropboxFile(file);
        const absUrl = `${window.location.origin}${uploaded.downloadUrl}`;
        try {
          await navigator.clipboard.writeText(absUrl);
        } catch {
          // Ignore clipboard write failure in headless environments
        }
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, dropboxUploading: false, dropboxUrl: absUrl, dropboxCopied: true }
              : q,
          ),
        );
      } catch (err) {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  dropboxUploading: false,
                  dropboxError: err instanceof Error ? err.message : 'Upload Dropbox thất bại',
                }
              : q,
          ),
        );
      }
    },
    [currentUser, onOpenAuthModal],
  );

  /**
   * @brief Lazily loads Multi-Thread (`@ffmpeg/core-mt`) when crossOriginIsolated, falling back seamlessly to Single-Thread `@ffmpeg/core`.
   * @return Tuple containing the ready FFmpeg instance and whether multi-threading is active.
   * @throws Error when every CDN mirror fails for both MT and ST cores.
   */
  const ensureEngineReady = useCallback(async (): Promise<{
    ffmpeg: FFmpeg;
    isMultiThread: boolean;
  }> => {
    if (ffmpegRef.current && ffmpegRef.current.loaded) {
      setEngineState('ready');
      return { ffmpeg: ffmpegRef.current, isMultiThread: loadedMode === 'mt' };
    }

    setEngineState('loading');
    const instance = new FFmpeg();
    instance.on('log', ({ message }) => pushLog(message));
    instance.on('progress', ({ progress }) => {
      const jobId = activeJobIdRef.current;
      if (!jobId) return;
      const clamped = Math.min(99, Math.max(1, Math.round(progress * 100)));
      setQueue((prev) =>
        prev.map((item) =>
          item.id === jobId && item.status === 'processing'
            ? { ...item, progressPct: clamped }
            : item,
        ),
      );
    });

    // Prefer Multi-Thread core when SharedArrayBuffer is unlocked via COOP/COEP
    if (typeof window !== 'undefined' && window.crossOriginIsolated) {
      for (const baseURL of MT_CDN_MIRRORS) {
        try {
          setEngineNote(`Đang tải FFmpeg Multi-Thread (${new URL(baseURL).hostname})...`);
          const [coreURL, wasmURL, workerURL] = await Promise.all([
            toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
            toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
            toBlobURL(`${baseURL}/ffmpeg-core.worker.js`, 'text/javascript'),
          ]);
          await instance.load({ coreURL, wasmURL, workerURL });
          ffmpegRef.current = instance;
          setLoadedMode('mt');
          setEngineState('ready');
          setEngineNote('FFmpeg Multi-Thread WASM sẵn sàng');
          pushLog(`[Averoverse] Loaded multi-thread @ffmpeg/core-mt from ${baseURL}`);
          return { ffmpeg: instance, isMultiThread: true };
        } catch (err) {
          pushLog(
            `[Averoverse] MT mirror failed (${baseURL}): ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    let lastErr: unknown = null;
    for (const baseURL of ST_CDN_MIRRORS) {
      try {
        setEngineNote(`Đang tải FFmpeg WASM (${new URL(baseURL).hostname})...`);
        const [coreURL, wasmURL] = await Promise.all([
          toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
          toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
        ]);
        await instance.load({ coreURL, wasmURL });
        ffmpegRef.current = instance;
        setLoadedMode('st');
        setEngineState('ready');
        setEngineNote('FFmpeg WASM sẵn sàng');
        pushLog(`[Averoverse] Loaded single-thread @ffmpeg/core from ${baseURL}`);
        return { ffmpeg: instance, isMultiThread: false };
      } catch (err) {
        lastErr = err;
        pushLog(
          `[Averoverse] ST mirror failed (${baseURL}): ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    setEngineState('error');
    const errText = lastErr instanceof Error ? lastErr.message : 'Không tải được @ffmpeg/core WASM';
    setEngineNote(`Lỗi tải WASM: ${errText}`);
    throw new Error(errText);
  }, [loadedMode, pushLog]);

  /**
   * @brief Enqueues selected or dropped files into the client conversion list.
   * @param fileList FileList or File array from browser input / drag-and-drop.
   * @return void
   */
  const enqueueFiles = useCallback(
    (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList);
      if (incoming.length === 0) return;

      const added: QueueItem[] = incoming.map((file) => {
        const inputKind = detectMediaKind(file.name, file.type);
        const targetExt =
          globalTarget === 'auto'
            ? defaultTargetForInput(file.name, file.type)
            : globalTarget;
        return {
          id: makeJobId(),
          file,
          inputKind,
          targetExt,
          status: 'pending',
          progressPct: 0,
        };
      });

      setQueue((prev) => [...prev, ...added]);
    },
    [globalTarget],
  );

  /**
   * @brief Updates the target extension for a single queued file and clears stale output.
   * @param jobId Target job ID.
   * @param targetExt New target extension.
   * @return void
   */
  const updateJobTarget = useCallback((jobId: string, targetExt: string) => {
    setQueue((prev) =>
      prev.map((item) => {
        if (item.id !== jobId) return item;
        if (item.outputUrl) {
          URL.revokeObjectURL(item.outputUrl);
          objectUrlsRef.current.delete(item.outputUrl);
        }
        return {
          ...item,
          targetExt,
          status: 'pending',
          progressPct: 0,
          errorMsg: undefined,
          outputUrl: undefined,
          outputName: undefined,
          outputSize: undefined,
          outputKind: undefined,
          durationMs: undefined,
          engineTag: undefined,
        };
      }),
    );
  }, []);

  /**
   * @brief Applies the currently chosen global target format to all non-running items in queue.
   * @param nextTarget Selected target format (`'auto'` or format ext).
   * @return void
   */
  const applyTargetToAll = useCallback((nextTarget: string) => {
    setGlobalTarget(nextTarget);
    setQueue((prev) =>
      prev.map((item) => {
        if (item.status === 'processing') return item;
        const resolved =
          nextTarget === 'auto'
            ? defaultTargetForInput(item.file.name, item.file.type)
            : nextTarget;
        if (resolved === item.targetExt) return item;
        if (item.outputUrl) {
          URL.revokeObjectURL(item.outputUrl);
          objectUrlsRef.current.delete(item.outputUrl);
        }
        return {
          ...item,
          targetExt: resolved,
          status: 'pending',
          progressPct: 0,
          errorMsg: undefined,
          outputUrl: undefined,
          outputName: undefined,
          outputSize: undefined,
          outputKind: undefined,
          engineTag: undefined,
        };
      }),
    );
  }, []);

  /**
   * @brief Removes one job from the queue and revokes its output Blob URL if present.
   * @param jobId Job identifier to remove.
   * @return void
   */
  const removeJob = useCallback((jobId: string) => {
    setQueue((prev) => {
      const target = prev.find((j) => j.id === jobId);
      if (target?.outputUrl) {
        URL.revokeObjectURL(target.outputUrl);
        objectUrlsRef.current.delete(target.outputUrl);
      }
      return prev.filter((j) => j.id !== jobId);
    });
    setPreviewId((cur) => (cur === jobId ? null : cur));
  }, []);

  /**
   * @brief Clears all non-processing jobs and frees associated Blob object URLs.
   * @return void
   */
  const clearFinishedAndPending = useCallback(() => {
    setQueue((prev) =>
      prev.filter((item) => {
        if (item.status === 'processing') return true;
        if (item.outputUrl) {
          URL.revokeObjectURL(item.outputUrl);
          objectUrlsRef.current.delete(item.outputUrl);
        }
        return false;
      }),
    );
    setPreviewId(null);
  }, []);

  /**
   * @brief Aborts active WebCodecs or FFmpeg WASM execution cleanly.
   * @return void
   */
  const handleStopQueue = useCallback(() => {
    cancelRequestedRef.current = true;
    activeJobIdRef.current = null;
    if (activeFastCancelRef.current) {
      void activeFastCancelRef.current().catch(() => undefined);
      activeFastCancelRef.current = null;
    }
    if (ffmpegRef.current) {
      try {
        ffmpegRef.current.terminate();
      } catch {
        // Ignore terminate errors
      }
      ffmpegRef.current = null;
      setLoadedMode(null);
      setEngineState('idle');
      setEngineNote('Đã dừng engine');
    }
    setIsRunning(false);
    setQueue((prev) =>
      prev.map((item) =>
        item.status === 'processing'
          ? { ...item, status: 'pending', progressPct: 0, errorMsg: 'Đã hủy bởi người dùng' }
          : item,
      ),
    );
  }, []);

  /**
   * @brief Runs sequential conversions prioritizing Canvas Native (images) -> WebCodecs GPU / Remux -> MT/ST ffmpeg.wasm fallback.
   * @param onlyJobId Optional single job ID to convert immediately.
   * @return Promise resolving once all targeted items finish or are canceled.
   */
  const runConversion = useCallback(
    async (onlyJobId?: string) => {
      if (isRunning) return;
      const targets = queue.filter((item) =>
        onlyJobId ? item.id === onlyJobId : item.status === 'pending' || item.status === 'error',
      );
      if (targets.length === 0) return;

      cancelRequestedRef.current = false;
      setIsRunning(true);

      const useFastPaths = accelMode !== 'ffmpeg-balanced';
      const streamCopy = accelMode === 'copy';
      const speedPreset = accelMode === 'ffmpeg-balanced' ? 'balanced' : 'ultrafast';

      for (const job of targets) {
        if (cancelRequestedRef.current) break;

        activeJobIdRef.current = job.id;
        setQueue((prev) =>
          prev.map((item) =>
            item.id === job.id
              ? { ...item, status: 'processing', progressPct: 3, errorMsg: undefined }
              : item,
          ),
        );

        const startMs = performance.now();
        const spec = getOutputFormatSpec(job.targetExt);
        const downloadName = buildOutputFileName(job.file.name, job.targetExt);

        try {
          let fastResult: { blob: Blob; engineTag: string } | null = null;

          // Tier 1: Native Canvas GPU (~15ms for PNG/JPG/WebP, zero WASM)
          if (useFastPaths && !streamCopy && job.inputKind === 'image') {
            fastResult = await tryFastCanvasImageConvert({
              file: job.file,
              inputKind: job.inputKind,
              targetExt: job.targetExt,
              quality,
              scaleWidth,
              fps,
              rotateDeg,
              muteAudio,
              streamCopy: false,
            });
            if (fastResult) {
              pushLog(`[FastPath] ${job.file.name} -> ${job.targetExt} via ${fastResult.engineTag}`);
            }
          }

          // Tier 2: WebCodecs Hardware GPU / Instant Remux via Mediabunny (zero WASM)
          if (!fastResult && useFastPaths && job.inputKind !== 'image') {
            fastResult = await tryFastWebCodecsConvert({
              file: job.file,
              inputKind: job.inputKind,
              targetExt: job.targetExt,
              quality,
              scaleWidth,
              fps,
              rotateDeg,
              muteAudio,
              streamCopy,
              trimStartSec,
              trimDurationSec,
              onProgress: (ratio) => {
                const pct = Math.min(99, Math.max(3, Math.round(ratio * 100)));
                setQueue((prev) =>
                  prev.map((it) =>
                    it.id === job.id && it.status === 'processing'
                      ? { ...it, progressPct: pct }
                      : it,
                  ),
                );
              },
              onCancelHandle: (fn) => {
                activeFastCancelRef.current = fn;
              },
            });
            if (fastResult) {
              pushLog(`[FastPath] ${job.file.name} -> ${job.targetExt} via ${fastResult.engineTag}`);
            } else {
              pushLog(
                `[FastPath] WebCodecs skipped for ${job.file.name} -> ${job.targetExt}; falling back to FFmpeg WASM`,
              );
            }
          }

          let outBlob: Blob;
          let engineTag: string;

          if (fastResult) {
            outBlob = fastResult.blob;
            engineTag = fastResult.engineTag;
          } else {
            // Tier 3 / 4: FFmpeg Multi-Thread (if COOP/COEP) or Ultrafast Single-Thread WASM fallback
            const { ffmpeg, isMultiThread } = await ensureEngineReady();
            const inExt = getFileExt(job.file.name);
            const safeInName = `in_${job.id}.${inExt}`;
            const safeOutName = `out_${job.id}.${job.targetExt}`;

            try {
              const inputBytes = await fetchFile(job.file);
              await ffmpeg.writeFile(safeInName, inputBytes);

              const args = buildFfmpegArgs({
                inputName: safeInName,
                outputName: safeOutName,
                inputKind: job.inputKind,
                targetExt: job.targetExt,
                quality,
                scaleWidth,
                fps,
                rotateDeg,
                muteAudio,
                trimStartSec,
                trimDurationSec,
                speedPreset,
                streamCopy,
              });
              pushLog(`[FFmpeg ${isMultiThread ? 'MT' : 'ST'}] ffmpeg ${args.join(' ')}`);

              const exitCode = await ffmpeg.exec(args);
              if (exitCode !== 0) {
                throw new Error(
                  `FFmpeg thoát với mã lỗi ${exitCode} (mở Console Log để kiểm tra chi tiết)`,
                );
              }

              const rawData = await ffmpeg.readFile(safeOutName);
              const bytes =
                typeof rawData === 'string'
                  ? new TextEncoder().encode(rawData)
                  : new Uint8Array(rawData);

              outBlob = new Blob([bytes], {
                type: spec?.mimeType ?? 'application/octet-stream',
              });
              engineTag = fmtUi(
                streamCopy
                  ? '⚡ FFmpeg Remux Copy'
                  : isMultiThread
                    ? '🧵 FFmpeg Multi-Thread'
                    : `⚙️ FFmpeg (${speedPreset})`,
              );
            } finally {
              try {
                await ffmpeg.deleteFile(safeInName);
              } catch {
                // Ignore MEMFS cleanup failures
              }
              try {
                await ffmpeg.deleteFile(safeOutName);
              } catch {
                // Ignore MEMFS cleanup failures
              }
            }
          }

          if (cancelRequestedRef.current) break;

          const outUrl = URL.createObjectURL(outBlob);
          objectUrlsRef.current.add(outUrl);
          if (job.outputUrl) {
            URL.revokeObjectURL(job.outputUrl);
            objectUrlsRef.current.delete(job.outputUrl);
          }

          const durationMs = Math.round(performance.now() - startMs);
          setQueue((prev) =>
            prev.map((item) =>
              item.id === job.id
                ? {
                    ...item,
                    status: 'done',
                    progressPct: 100,
                    outputUrl: outUrl,
                    outputName: downloadName,
                    outputSize: outBlob.size,
                    outputKind: spec?.kind ?? 'video',
                    durationMs,
                    engineTag,
                  }
                : item,
            ),
          );
          setPreviewId((cur) => cur ?? job.id);
        } catch (err) {
          if (cancelRequestedRef.current) break;
          const msg = err instanceof Error ? err.message : String(err);
          pushLog(`[Error] ${job.file.name}: ${msg}`);
          setQueue((prev) =>
            prev.map((item) =>
              item.id === job.id
                ? { ...item, status: 'error', progressPct: 0, errorMsg: msg }
                : item,
            ),
          );
        } finally {
          activeJobIdRef.current = null;
          activeFastCancelRef.current = null;
        }
      }

      setIsRunning(false);
    },
    [
      accelMode,
      ensureEngineReady,
      fps,
      isRunning,
      muteAudio,
      pushLog,
      quality,
      queue,
      rotateDeg,
      scaleWidth,
      trimDurationSec,
      trimStartSec,
    ],
  );

  const doneJobs = useMemo(
    () => queue.filter((j) => j.status === 'done' && j.outputUrl && j.outputName),
    [queue],
  );
  const pendingCount = useMemo(
    () => queue.filter((j) => j.status === 'pending' || j.status === 'error').length,
    [queue],
  );
  const previewJob = useMemo(
    () => queue.find((j) => j.id === previewId && j.status === 'done' && j.outputUrl) ?? null,
    [previewId, queue],
  );

  const videoFormats = useMemo(() => OUTPUT_FORMATS.filter((f) => f.kind === 'video'), []);
  const imageFormats = useMemo(() => OUTPUT_FORMATS.filter((f) => f.kind === 'image'), []);
  const audioFormats = useMemo(() => OUTPUT_FORMATS.filter((f) => f.kind === 'audio'), []);

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto bg-[#1e1e1e] text-[#cccccc] select-text">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2d2d30] bg-[#252526] px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded bg-[#0e639c]/25 text-[#4fc1ff]">
            <UiIcon icon={Zap} ascii="[CNV]" className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm font-semibold text-white">Media Converter Turbo</h1>
              <span className="inline-flex items-center gap-1 rounded border border-[#4ec9b0]/40 bg-[#4ec9b0]/10 px-2 py-0.5 text-[10px] font-medium text-[#4ec9b0]">
                <UiIcon icon={ShieldCheck} ascii="[LOC]" className="h-3 w-3" />
                <StealthText text="100% Pure Frontend · Không upload Worker" />
              </span>
              {hasWebCodecs && (
                <span className="inline-flex items-center gap-1 rounded border border-[#4fc1ff]/40 bg-[#4fc1ff]/10 px-2 py-0.5 text-[10px] font-medium text-[#4fc1ff]">
                  <StealthText text="🚀 WebCodecs GPU" />
                </span>
              )}
              {isCrossOriginIsolated && (
                <span className="inline-flex items-center gap-1 rounded border border-[#dcdcaa]/40 bg-[#dcdcaa]/10 px-2 py-0.5 text-[10px] font-medium text-[#dcdcaa]">
                  <StealthText text="🧵 Multi-Thread WASM" />
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-[#858585]">
              <StealthText text="Ảnh dùng Canvas Native (~20ms) · Video/Audio ưu tiên GPU WebCodecs · Fallback FFmpeg Multi-Thread cho format hiếm." />
            </p>
          </div>
        </div>

        {/* Engine Status & Manual Preload */}
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] ${
              engineState === 'ready'
                ? 'border-[#4ec9b0]/40 bg-[#4ec9b0]/10 text-[#4ec9b0]'
                : engineState === 'loading'
                  ? 'border-[#4fc1ff]/40 bg-[#4fc1ff]/10 text-[#4fc1ff]'
                  : engineState === 'error'
                    ? 'border-[#f14c4c]/40 bg-[#f14c4c]/10 text-[#f14c4c]'
                    : 'border-[#3e3e42] bg-[#1e1e1e] text-[#9cdcfe]'
            }`}
            title={engineNote}
          >
            {engineState === 'loading' && <UiIcon icon={Loader2} ascii="[...]" className="h-3.5 w-3.5 animate-spin" />}
            <span>{fmtUi(engineNote)}</span>
          </span>
          {engineState !== 'ready' && (
            <button
              type="button"
              disabled={engineState === 'loading'}
              onClick={() => void ensureEngineReady()}
              className="rounded border border-[#3e3e42] bg-[#1e1e1e] px-2.5 py-1 text-[11px] text-[#cccccc] hover:border-[#0e639c] hover:text-white disabled:opacity-50"
              title="Chỉ cần nếu bạn convert GIF động, AVI, FLV, TGA, TIFF, ICO hoặc MP3"
            >
              {engineState === 'loading' ? 'Đang tải...' : 'Tải sẵn WASM'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowLogs((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
              showLogs
                ? 'border-[#0e639c] bg-[#0e639c]/20 text-white'
                : 'border-[#3e3e42] bg-[#1e1e1e] text-[#aaaaaa] hover:text-white'
            }`}
          >
            <UiIcon icon={Terminal} ascii="[>]" className="h-3.5 w-3.5" />
            Log ({logs.length})
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 p-4 sm:p-6">
        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files.length > 0) {
              enqueueFiles(e.dataTransfer.files);
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed px-6 py-7 text-center transition-colors ${
            dragOver
              ? 'border-[#4fc1ff] bg-[#0e639c]/15'
              : 'border-[#3e3e42] bg-[#252526]/60 hover:border-[#0e639c] hover:bg-[#252526]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,video/*,audio/*,.mkv,.flv,.avi,.mov,.webm,.tga,.bmp,.tiff,.tif,.ico,.heic,.avif,.flac,.ogg"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) {
                enqueueFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <UiIcon icon={FolderPlus} ascii="[+ FILES]" className="mb-2 h-8 w-8 text-[#4fc1ff]" />
          <p className="text-sm font-medium text-white">
            Kéo thả hoặc nhấn chọn Video / Ảnh / Audio (nhiều file cùng lúc)
          </p>
          <p className="mt-1 text-[11px] text-[#858585]">
            <StealthText text="PNG/JPG/WebP chạy ~20ms · MP4/MOV/WebM/MKV chạy GPU WebCodecs · AVI/FLV/GIF/MP3 tự động dùng FFmpeg Multi-Thread" />
          </p>
        </div>

        {/* Settings Panel */}
        <div className="rounded-md border border-[#2d2d30] bg-[#252526] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#9cdcfe]">
              <UiIcon icon={Cpu} ascii="[CFG]" className="h-3.5 w-3.5" />
              Cấu hình tăng tốc &amp; xuất file
            </div>
            <span className="text-[11px] text-[#858585]">
              Mẹo: Dùng <strong className="text-[#4ec9b0]">Remux Copy (-c copy)</strong> để đổi đuôi MP4/MOV/MKV hoặc cắt đoạn trong &lt;1 giây!
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* Speed Mode */}
            <label className="flex flex-col gap-1 text-[11px]">
              <span className="text-[#aaaaaa]">Chế độ tốc độ</span>
              <select
                value={accelMode}
                onChange={(e) => setAccelMode(e.target.value as AccelerationMode)}
                className="rounded border border-[#3e3e42] bg-[#1e1e1e] px-2.5 py-1.5 text-xs text-white focus:border-[#0e639c] focus:outline-none"
              >
                <option value="turbo">{fmtUi('⚡ Siêu tốc (GPU WebCodecs + Canvas + Ultrafast)')}</option>
                <option value="copy">{fmtUi('🚄 Remux / Stream Copy (-c copy, <1s)')}</option>
                <option value="ffmpeg-balanced">{fmtUi('🎯 FFmpeg Nén kỹ (Ưu tiên dung lượng nhỏ)')}</option>
              </select>
            </label>

            {/* Global Target Format */}
            <label className="flex flex-col gap-1 text-[11px]">
              <span className="text-[#aaaaaa]">Định dạng đích (Áp dụng hàng loạt)</span>
              <select
                value={globalTarget}
                onChange={(e) => applyTargetToAll(e.target.value)}
                className="rounded border border-[#3e3e42] bg-[#1e1e1e] px-2.5 py-1.5 text-xs text-white focus:border-[#0e639c] focus:outline-none"
              >
                <option value="auto">Tự động thông minh (Theo từng file)</option>
                <optgroup label={fmtUi('🎬 Video')}>
                  {videoFormats.map((fmt) => (
                    <option key={fmt.ext} value={fmt.ext}>
                      {fmt.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={fmtUi('🖼️ Hình ảnh & GIF')}>
                  {imageFormats.map((fmt) => (
                    <option key={fmt.ext} value={fmt.ext}>
                      {fmt.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={fmtUi('🎵 Tách Audio')}>
                  {audioFormats.map((fmt) => (
                    <option key={fmt.ext} value={fmt.ext}>
                      {fmt.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>

            {/* Quality Slider */}
            <label className="flex flex-col gap-1 text-[11px]">
              <span className="flex items-center justify-between text-[#aaaaaa]">
                <span>Chất lượng nén</span>
                <strong className="text-[#4fc1ff]">{quality}%</strong>
              </span>
              <input
                type="range"
                min={10}
                max={100}
                step={2}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="mt-1.5 accent-[#0e639c]"
              />
            </label>

            {/* Scale Width */}
            <label className="flex flex-col gap-1 text-[11px]">
              <span className="text-[#aaaaaa]">Độ phân giải ngang (Width)</span>
              <select
                value={scaleWidth}
                onChange={(e) => setScaleWidth(Number(e.target.value) as ScalePreset)}
                className="rounded border border-[#3e3e42] bg-[#1e1e1e] px-2.5 py-1.5 text-xs text-white focus:border-[#0e639c] focus:outline-none"
              >
                <option value={0}>Giữ nguyên kích thước gốc</option>
                <option value={1920}>1920px (Full HD)</option>
                <option value={1280}>1280px (HD 720p)</option>
                <option value={720}>720px (Gọn nhẹ / Web)</option>
                <option value={512}>512px (GIF / Sticker)</option>
                <option value={256}>256px (Icon / Avatar)</option>
              </select>
            </label>

            {/* FPS */}
            <label className="flex flex-col gap-1 text-[11px]">
              <span className="text-[#aaaaaa]">Tốc độ khung hình (FPS)</span>
              <select
                value={fps}
                onChange={(e) => setFps(Number(e.target.value))}
                className="rounded border border-[#3e3e42] bg-[#1e1e1e] px-2.5 py-1.5 text-xs text-white focus:border-[#0e639c] focus:outline-none"
              >
                <option value={0}>Giữ nguyên FPS gốc</option>
                <option value={60}>60 FPS</option>
                <option value={30}>30 FPS</option>
                <option value={24}>24 FPS (Điện ảnh)</option>
                <option value={15}>15 FPS (GIF mượt)</option>
                <option value={12}>12 FPS (GIF nhẹ)</option>
                <option value={10}>10 FPS (Siêu gọn)</option>
              </select>
            </label>

            {/* Rotate */}
            <div className="flex flex-col gap-1 text-[11px]">
              <span className="text-[#aaaaaa]">Xoay khung hình</span>
              <button
                type="button"
                onClick={() => setRotateDeg((d) => (((d + 90) % 360) as 0 | 90 | 180 | 270))}
                className="inline-flex items-center justify-center gap-1.5 rounded border border-[#3e3e42] bg-[#1e1e1e] px-2.5 py-1.5 text-xs text-white hover:border-[#0e639c]"
              >
                <UiIcon icon={RotateCw} ascii="[ROT]" className="h-3.5 w-3.5 text-[#4fc1ff]" />
                <span><StealthText text={`${rotateDeg}°`} /></span>
              </button>
            </div>

            {/* Trim Start */}
            <label className="flex flex-col gap-1 text-[11px]">
              <span className="text-[#aaaaaa]">Cắt từ giây (-ss)</span>
              <input
                type="text"
                inputMode="decimal"
                placeholder="VD: 2.5"
                value={trimStartSec}
                onChange={(e) => setTrimStartSec(e.target.value)}
                className="rounded border border-[#3e3e42] bg-[#1e1e1e] px-2.5 py-1.5 text-xs text-white placeholder-[#5a5a5a] focus:border-[#0e639c] focus:outline-none"
              />
            </label>

            {/* Trim Duration & Mute */}
            <div className="flex items-end gap-2 text-[11px]">
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-[#aaaaaa]">Thời lượng (-t giây)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="VD: 10"
                  value={trimDurationSec}
                  onChange={(e) => setTrimDurationSec(e.target.value)}
                  className="w-full rounded border border-[#3e3e42] bg-[#1e1e1e] px-2.5 py-1.5 text-xs text-white placeholder-[#5a5a5a] focus:border-[#0e639c] focus:outline-none"
                />
              </label>
              <button
                type="button"
                onClick={() => setMuteAudio((m) => !m)}
                title={muteAudio ? 'Đang tắt âm thanh (-an)' : 'Nhấn để tắt âm thanh'}
                className={`inline-flex h-[30px] items-center justify-center gap-1 rounded border px-2.5 text-xs transition-colors ${
                  muteAudio
                    ? 'border-[#dcdcaa]/60 bg-[#dcdcaa]/15 text-[#dcdcaa]'
                    : 'border-[#3e3e42] bg-[#1e1e1e] text-[#aaaaaa] hover:text-white'
                }`}
              >
                <UiIcon icon={VolumeX} ascii="[M]" className="h-3.5 w-3.5" />
                <span>{muteAudio ? 'Mute' : 'Audio'}</span>
              </button>
            </div>
          </div>

          {/* Action Bar */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#2d2d30] pt-3">
            <div className="flex flex-wrap items-center gap-2">
              {!isRunning ? (
                <button
                  type="button"
                  disabled={pendingCount === 0}
                  onClick={() => void runConversion()}
                  className="inline-flex items-center gap-1.5 rounded bg-[#0e639c] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1177bb] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <UiIcon icon={Play} ascii="[>]" className="h-3.5 w-3.5" />
                  Chuyển đổi tất cả ({pendingCount})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStopQueue}
                  className="inline-flex items-center gap-1.5 rounded bg-[#a1260d] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#c53214]"
                >
                  <UiIcon icon={Square} ascii="[[]]" className="h-3.5 w-3.5" />
                  Dừng xử lý
                </button>
              )}

              {doneJobs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    doneJobs.forEach((job) => {
                      if (job.outputUrl && job.outputName) {
                        triggerBrowserDownload(job.outputUrl, job.outputName);
                      }
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded border border-[#4ec9b0]/50 bg-[#4ec9b0]/15 px-3 py-1.5 text-xs font-medium text-[#4ec9b0] hover:bg-[#4ec9b0]/25"
                >
                  <UiIcon icon={Download} ascii="[DL]" className="h-3.5 w-3.5" />
                  Tải tất cả ({doneJobs.length})
                </button>
              )}
            </div>

            {queue.length > 0 && (
              <button
                type="button"
                onClick={clearFinishedAndPending}
                className="inline-flex items-center gap-1 rounded border border-[#3e3e42] px-2.5 py-1.5 text-[11px] text-[#aaaaaa] hover:border-[#f14c4c]/60 hover:text-[#f14c4c]"
              >
                <UiIcon icon={Trash2} ascii="[DEL]" className="h-3.5 w-3.5" />
                Xóa danh sách
              </button>
            )}
          </div>
        </div>

        {/* Queue List */}
        {queue.length > 0 && (
          <div className="rounded-md border border-[#2d2d30] bg-[#252526]">
            <div className="border-b border-[#2d2d30] px-4 py-2 text-xs font-semibold text-[#9cdcfe]">
              Hàng đợi Media ({queue.length} file)
            </div>
            <div className="divide-y divide-[#2d2d30]">
              {queue.map((item) => {
                const deltaPct =
                  typeof item.outputSize === 'number' && item.file.size > 0
                    ? Math.round(((item.outputSize - item.file.size) / item.file.size) * 100)
                    : null;

                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <MediaKindIcon kind={item.inputKind} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-medium text-white">{item.file.name}</span>
                          {item.engineTag && (
                            <span className="rounded border border-[#3e3e42] bg-[#1e1e1e] px-1.5 py-0.5 text-[10px] text-[#9cdcfe]">
                              {item.engineTag}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#858585]">
                          <span>Gốc: {formatBytes(item.file.size)}</span>
                          {item.status === 'done' && typeof item.outputSize === 'number' && (
                            <>
                              <span>-&gt;</span>
                              <span className="text-[#4ec9b0]">
                                Sau: {formatBytes(item.outputSize)}
                                {deltaPct !== null &&
                                  ` (${deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`})`}
                              </span>
                              {item.durationMs !== undefined && (
                                <span>
                                  · {item.durationMs < 1000 ? `${item.durationMs}ms` : `${(item.durationMs / 1000).toFixed(2)}s`}
                                </span>
                              )}
                            </>
                          )}
                          {item.status === 'processing' && (
                            <span className="inline-flex items-center gap-1 text-[#4fc1ff]">
                              <UiIcon icon={Loader2} ascii="[...]" className="h-3 w-3 animate-spin" />
                              Đang convert {item.progressPct}%
                            </span>
                          )}
                          {item.status === 'error' && (
                            <span className="text-[#f14c4c]">{item.errorMsg ?? 'Lỗi chuyển đổi'}</span>
                          )}
                        </div>
                        {item.status === 'processing' && (
                          <div className="mt-1.5 w-full max-w-xs">
                            <UiProgressBar
                              tone="info"
                              className="h-1.5 w-full"
                              value={item.progressPct}
                              max={100}
                              width={20}
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        disabled={item.status === 'processing'}
                        value={item.targetExt}
                        onChange={(e) => updateJobTarget(item.id, e.target.value)}
                        className="rounded border border-[#3e3e42] bg-[#1e1e1e] px-2 py-1 text-[11px] text-white focus:border-[#0e639c] focus:outline-none disabled:opacity-50"
                      >
                        {OUTPUT_FORMATS.map((fmt) => (
                          <option key={fmt.ext} value={fmt.ext}>
                            .{fmt.ext.toUpperCase()} ({fmt.kind})
                          </option>
                        ))}
                      </select>

                      {item.status === 'done' && item.outputUrl && item.outputName ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setPreviewId((cur) => (cur === item.id ? null : item.id))}
                            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] ${
                              previewId === item.id
                                ? 'border-[#4fc1ff] bg-[#4fc1ff]/15 text-[#4fc1ff]'
                                : 'border-[#3e3e42] bg-[#1e1e1e] text-[#cccccc] hover:text-white'
                            }`}
                          >
                            <UiIcon icon={Eye} ascii="[VEW]" className="h-3.5 w-3.5" />
                            Xem
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerBrowserDownload(item.outputUrl!, item.outputName!)}
                            className="inline-flex items-center gap-1 rounded bg-[#0e639c] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1177bb]"
                          >
                            <UiIcon icon={Download} ascii="[DL]" className="h-3.5 w-3.5" />
                            Tải về
                          </button>
                          {item.dropboxUrl ? (
                            <a
                              href={item.dropboxUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-[#4ec9b0]/60 bg-[#4ec9b0]/15 px-2.5 py-1 text-[11px] font-medium text-[#4ec9b0] hover:bg-[#4ec9b0]/25"
                              title="Link Cloudflare R2 đã copy (tự hủy sau 1h)"
                            >
                              <UiIcon icon={Copy} ascii="[CPY]" className="h-3.5 w-3.5" />
                              Link 1h
                            </a>
                          ) : (
                            <button
                              type="button"
                              disabled={item.dropboxUploading}
                              onClick={() => void handleSaveToDropbox(item)}
                              className="inline-flex items-center gap-1 rounded border border-[#c586c0]/50 bg-[#c586c0]/15 px-2.5 py-1 text-[11px] font-medium text-[#c586c0] hover:bg-[#c586c0]/25 disabled:opacity-45"
                              title={
                                item.dropboxError ||
                                'Upload kết quả lên Cloudflare R2 Dropbox (hết hạn sau 1h)'
                              }
                            >
                              {item.dropboxUploading ? (
                                <UiIcon icon={Loader2} ascii="[...]" className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <UiIcon icon={CloudUpload} ascii="[UP]" className="h-3.5 w-3.5" />
                              )}
                              {item.dropboxUploading ? 'Đang lưu...' : 'Lưu Dropbox 1h'}
                            </button>
                          )}
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={isRunning}
                          onClick={() => void runConversion(item.id)}
                          className="inline-flex items-center gap-1 rounded border border-[#0e639c] bg-[#0e639c]/20 px-2.5 py-1 text-[11px] text-[#4fc1ff] hover:bg-[#0e639c]/35 disabled:opacity-40"
                        >
                          <UiIcon icon={Play} ascii="[>]" className="h-3 w-3" />
                          Convert
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={item.status === 'processing'}
                        onClick={() => removeJob(item.id)}
                        className="rounded p-1 text-[#858585] hover:bg-[#3e3e42] hover:text-[#f14c4c] disabled:opacity-40"
                        title="Xóa file khỏi hàng đợi"
                      >
                        <UiIcon icon={Trash2} ascii="[DEL]" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Instant Preview Panel */}
        {previewJob && previewJob.outputUrl && (
          <div className="rounded-md border border-[#2d2d30] bg-[#252526] p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-xs font-semibold text-white">
                Xem trước kết quả: {previewJob.outputName}
              </div>
              <button
                type="button"
                onClick={() => setPreviewId(null)}
                className="text-[11px] text-[#858585] hover:text-white"
              >
                Đóng xem trước
              </button>
            </div>
            <div className="flex items-center justify-center rounded border border-[#2d2d30] bg-[#141414] p-3">
              {previewJob.outputKind === 'image' && (
                <StealthMediaGate label={`Output image preview: ${previewJob.outputName ?? 'image'}`}>
                  <img
                    src={previewJob.outputUrl}
                    alt={previewJob.outputName}
                    className="max-h-96 max-w-full rounded object-contain"
                  />
                </StealthMediaGate>
              )}
              {previewJob.outputKind === 'video' && (
                <StealthMediaGate label={`Output video preview: ${previewJob.outputName ?? 'video'}`}>
                  <video
                    src={previewJob.outputUrl}
                    controls
                    className="max-h-96 w-full max-w-3xl rounded"
                  />
                </StealthMediaGate>
              )}
              {previewJob.outputKind === 'audio' && (
                <audio src={previewJob.outputUrl} controls className="w-full max-w-md" />
              )}
            </div>
          </div>
        )}

        {/* Console Log Drawer */}
        {showLogs && (
          <div className="rounded-md border border-[#2d2d30] bg-[#141414] p-3">
            <div className="mb-2 flex items-center justify-between text-[11px] text-[#858585]">
              <span>Converter Engine Console Logs</span>
              <button
                type="button"
                onClick={() => setLogs([])}
                className="hover:text-white"
              >
                Xóa log
              </button>
            </div>
            <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-[#b5cea8]">
              {logs.length > 0 ? logs.join('\n') : '(Chưa có log nào)'}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
