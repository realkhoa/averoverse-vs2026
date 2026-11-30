/**
 * @file src/converter/fastEngine.ts
 * @brief High-speed native browser Canvas (images) and WebCodecs GPU (video/audio via mediabunny) conversion fast paths.
 * @note Uses `mediabunny` (Copyright Vanilagy, MPL-2.0 License: https://mozilla.org/MPL/2.0/) purely in browser memory.
 */

import {
  AdtsOutputFormat,
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  FlacOutputFormat,
  Input,
  MkvOutputFormat,
  MovOutputFormat,
  Mp3OutputFormat,
  Mp4OutputFormat,
  OggOutputFormat,
  Output,
  Quality,
  WavOutputFormat,
  WebMOutputFormat,
  type OutputFormat,
} from 'mediabunny';
import { getFileExt, getOutputFormatSpec, type MediaKind, type ScalePreset } from './mediaFormats';

/** @brief Result returned when a native Canvas or WebCodecs fast path handles conversion cleanly. */
export interface FastConvertResult {
  readonly blob: Blob;
  readonly engineTag: string;
}

/** @brief Parameters forwarded to {@link tryFastCanvasImageConvert} and {@link tryFastWebCodecsConvert}. */
export interface FastConvertParams {
  readonly file: File;
  readonly inputKind: MediaKind;
  readonly targetExt: string;
  readonly quality: number;
  readonly scaleWidth: ScalePreset;
  readonly fps: number;
  readonly rotateDeg: 0 | 90 | 180 | 270;
  readonly muteAudio: boolean;
  readonly streamCopy: boolean;
  readonly trimStartSec?: string;
  readonly trimDurationSec?: string;
  readonly onProgress?: (ratio: number) => void;
  readonly onCancelHandle?: (cancelFn: (() => Promise<void>) | null) => void;
}

const FAST_CANVAS_OUTPUTS = new Set(['png', 'jpg', 'webp']);

/**
 * @brief Decodes a still image Blob into pixel dimensions cleanly via `createImageBitmap` with `<img>` fallback.
 * @param file Source browser image File.
 * @return Drawable bitmap/image resource plus cleanup disposer and natural dimensions.
 */
async function decodeImageForCanvas(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below for SVG or unusual headers
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode error'));
      el.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

/**
 * @brief Attempts instant native browser Canvas image transcoding (PNG, JPG, WebP) without loading WASM.
 * @details Preserves animated `.gif` inputs by returning `null` so ffmpeg.wasm handles multi-frame animations.
 * @param params Fast conversion parameters.
 * @return Fast conversion result or `null` if input/target requires ffmpeg.wasm.
 */
export async function tryFastCanvasImageConvert(
  params: FastConvertParams,
): Promise<FastConvertResult | null> {
  if (params.inputKind !== 'image') return null;
  if (!FAST_CANVAS_OUTPUTS.has(params.targetExt)) return null;
  if (getFileExt(params.file.name) === 'gif') return null;

  const decoded = await decodeImageForCanvas(params.file);
  try {
    const rotated = params.rotateDeg === 90 || params.rotateDeg === 270;
    const baseW = rotated ? decoded.height : decoded.width;
    const baseH = rotated ? decoded.width : decoded.height;
    if (baseW <= 0 || baseH <= 0) return null;

    const targetW =
      params.scaleWidth > 0 && params.scaleWidth < baseW ? params.scaleWidth : baseW;
    const targetH = Math.max(1, Math.round((targetW / baseW) * baseH));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.save();
    ctx.translate(targetW / 2, targetH / 2);
    if (params.rotateDeg !== 0) {
      ctx.rotate((params.rotateDeg * Math.PI) / 180);
    }
    const drawW = rotated ? targetH : targetW;
    const drawH = rotated ? targetW : targetH;
    ctx.drawImage(decoded.source, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    const spec = getOutputFormatSpec(params.targetExt);
    const mimeType = spec?.mimeType ?? 'image/png';
    const qualityRatio = Math.max(0.1, Math.min(1, params.quality / 100));

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (result) => resolve(result),
        mimeType,
        params.targetExt === 'png' ? undefined : qualityRatio,
      );
    });

    if (!blob) return null;
    params.onProgress?.(1);
    return {
      blob,
      engineTag: '⚡ Canvas Native GPU',
    };
  } finally {
    decoded.cleanup();
  }
}

/**
 * @brief Creates a Mediabunny {@link OutputFormat} matching a target extension when supported by WebCodecs/muxers.
 * @param targetExt Target extension without dot.
 * @return OutputFormat instance or null when target requires ffmpeg.wasm.
 */
function buildMediabunnyOutputFormat(targetExt: string): OutputFormat | null {
  switch (targetExt) {
    case 'mp4':
      return new Mp4OutputFormat({ fastStart: 'in-memory' });
    case 'mov':
      return new MovOutputFormat({ fastStart: 'in-memory' });
    case 'webm':
      return new WebMOutputFormat();
    case 'mkv':
      return new MkvOutputFormat();
    case 'mp3':
      return new Mp3OutputFormat();
    case 'wav':
      return new WavOutputFormat();
    case 'ogg':
      return new OggOutputFormat();
    case 'aac':
      return new AdtsOutputFormat();
    case 'flac':
      return new FlacOutputFormat();
    default:
      return null;
  }
}

/**
 * @brief Attempts hardware-accelerated WebCodecs / zero-WASM transmux conversion via Mediabunny.
 * @details Automatically validates codec support (`conversion.isValid`); returns `null` on unsupported
 * containers/codecs so the caller seamlessly falls back to ffmpeg.wasm without throwing user-facing errors.
 * @param params Fast conversion parameters.
 * @return Fast conversion result or `null` when unsupported by browser WebCodecs.
 */
export async function tryFastWebCodecsConvert(
  params: FastConvertParams,
): Promise<FastConvertResult | null> {
  if (params.inputKind === 'image') return null;

  const format = buildMediabunnyOutputFormat(params.targetExt);
  if (!format) return null;

  const targetSpec = getOutputFormatSpec(params.targetExt);
  const targetKind = targetSpec?.kind ?? 'video';

  if (targetKind === 'video' && typeof VideoEncoder === 'undefined') {
    return null;
  }
  if (targetKind === 'audio' && params.targetExt !== 'wav' && typeof AudioEncoder === 'undefined') {
    return null;
  }

  const target = new BufferTarget();
  const input = new Input({
    source: new BlobSource(params.file),
    formats: ALL_FORMATS,
  });

  try {
    const output = new Output({
      format,
      target,
    });

    const qNorm = Math.max(0.05, Math.min(1, params.quality / 100));
    const qualityObj = new Quality(qNorm);

    const startParsed = params.trimStartSec ? Number(params.trimStartSec.trim()) : NaN;
    const durParsed = params.trimDurationSec ? Number(params.trimDurationSec.trim()) : NaN;
    const hasStart = Number.isFinite(startParsed) && startParsed > 0;
    const hasDur = Number.isFinite(durParsed) && durParsed > 0;

    const trim =
      hasStart || hasDur
        ? {
            ...(hasStart ? { start: startParsed } : {}),
            ...(hasDur ? { end: (hasStart ? startParsed : 0) + durParsed } : {}),
          }
        : undefined;

    const conversion = await Conversion.init({
      input,
      output,
      showWarnings: false,
      ...(trim ? { trim } : {}),
      ...(params.streamCopy ? { copy: { mode: 'forced' } } : {}),
      video:
        targetKind === 'audio'
          ? { discard: true }
          : {
              ...(params.scaleWidth > 0 ? { width: params.scaleWidth } : {}),
              ...(params.fps > 0 ? { frameRate: params.fps } : {}),
              ...(params.rotateDeg !== 0 ? { rotate: params.rotateDeg } : {}),
              quality: qualityObj,
              hardwareAcceleration: 'prefer-hardware',
            },
      audio:
        params.muteAudio && targetKind !== 'audio'
          ? { discard: true }
          : {
              quality: qualityObj,
            },
    });

    if (!conversion.isValid || conversion.utilizedTracks.length === 0) {
      return null;
    }

    conversion.onProgress = (progress) => {
      params.onProgress?.(progress);
    };
    params.onCancelHandle?.(() => conversion.cancel());

    await conversion.execute();

    const buffer = target.buffer;
    if (!buffer) return null;

    const blob = new Blob([buffer], {
      type: targetSpec?.mimeType ?? format.mimeType,
    });
    return {
      blob,
      engineTag: params.streamCopy ? '⚡ Instant Stream Copy' : '🚀 WebCodecs GPU',
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'ConversionCanceledError') {
      throw err;
    }
    return null;
  } finally {
    params.onCancelHandle?.(null);
    input.dispose();
  }
}
