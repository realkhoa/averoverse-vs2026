/**
 * @file src/converter/mediaFormats.ts
 * @brief Pure media format catalog and FFmpeg CLI argument generator for client-side ffmpeg.wasm conversion.
 * @details All logic is framework-agnostic and strictly executed on the client browser without Worker traffic.
 */

/** @brief High-level media category detected from MIME type or filename extension. */
export type MediaKind = 'image' | 'video' | 'audio' | 'unknown';

/** @brief Output format definition supported by ffmpeg.wasm conversion presets. */
export interface OutputFormatSpec {
  /** @brief Lowercase target extension without leading dot. */
  readonly ext: string;
  /** @brief Human-readable format badge label. */
  readonly label: string;
  /** @brief Resulting media category produced by this format. */
  readonly kind: 'image' | 'video' | 'audio';
  /** @brief Browser Blob MIME type assigned to the converted output. */
  readonly mimeType: string;
  /** @brief Short Vietnamese capability description shown in selector hints. */
  readonly hintVi: string;
}

/** @brief Supported output formats across image, video, and audio targets. */
export const OUTPUT_FORMATS: readonly OutputFormatSpec[] = [
  // Video containers
  { ext: 'mp4', label: 'MP4 (H.264 + AAC)', kind: 'video', mimeType: 'video/mp4', hintVi: 'Phổ biến nhất, tương thích mọi thiết bị' },
  { ext: 'webm', label: 'WebM (VP8 + Opus)', kind: 'video', mimeType: 'video/webm', hintVi: 'Chuẩn web nhẹ, nén nhanh trên trình duyệt' },
  { ext: 'mov', label: 'MOV (QuickTime)', kind: 'video', mimeType: 'video/quicktime', hintVi: 'Tối ưu Apple macOS / iOS' },
  { ext: 'mkv', label: 'MKV (Matroska)', kind: 'video', mimeType: 'video/x-matroska', hintVi: 'Container đa luồng giữ chất lượng cao' },
  { ext: 'avi', label: 'AVI (MPEG-4 + MP3)', kind: 'video', mimeType: 'video/x-msvideo', hintVi: 'Tương thích Windows & phần mềm cũ' },
  { ext: 'flv', label: 'FLV (Flash Video)', kind: 'video', mimeType: 'video/x-flv', hintVi: 'Luồng stream nhẹ cổ điển' },
  { ext: 'gif', label: 'GIF (Ảnh động)', kind: 'image', mimeType: 'image/gif', hintVi: 'Biến video thành ảnh GIF động mượt' },

  // Image formats
  { ext: 'png', label: 'PNG (Lossless)', kind: 'image', mimeType: 'image/png', hintVi: 'Ảnh không mất nét, hỗ trợ nền trong suốt' },
  { ext: 'jpg', label: 'JPG / JPEG', kind: 'image', mimeType: 'image/jpeg', hintVi: 'Dung lượng nhỏ gọn cho web & chia sẻ' },
  { ext: 'webp', label: 'WebP (Hiện đại)', kind: 'image', mimeType: 'image/webp', hintVi: 'Nén siêu nhẹ, giữ nét tốt hơn JPG' },
  { ext: 'bmp', label: 'BMP (Bitmap)', kind: 'image', mimeType: 'image/bmp', hintVi: 'Ảnh thô không nén cho công cụ đồ họa' },
  { ext: 'tiff', label: 'TIFF (In ấn)', kind: 'image', mimeType: 'image/tiff', hintVi: 'Chất lượng cao cho xuất bản & in ấn' },
  { ext: 'tga', label: 'TGA (Targa)', kind: 'image', mimeType: 'image/x-tga', hintVi: 'Định dạng texture đồ họa 3D / Game' },
  { ext: 'ico', label: 'ICO (Icon <=256px)', kind: 'image', mimeType: 'image/x-icon', hintVi: 'Tự thu <=256px làm favicon / icon Windows' },

  // Audio extraction formats
  { ext: 'mp3', label: 'MP3 (LAME)', kind: 'audio', mimeType: 'audio/mpeg', hintVi: 'Tách nhạc MP3 từ video hoặc đổi định dạng' },
  { ext: 'wav', label: 'WAV (PCM Lossless)', kind: 'audio', mimeType: 'audio/wav', hintVi: 'Âm thanh thô chuẩn phòng thu' },
  { ext: 'ogg', label: 'OGG (Vorbis)', kind: 'audio', mimeType: 'audio/ogg', hintVi: 'Nhạc nền mã nguồn mở nhẹ cho game' },
  { ext: 'aac', label: 'AAC / M4A', kind: 'audio', mimeType: 'audio/aac', hintVi: 'Chất lượng cao dung lượng thấp' },
  { ext: 'flac', label: 'FLAC (Lossless)', kind: 'audio', mimeType: 'audio/flac', hintVi: 'Nén âm thanh lossless không mất chi tiết' },
];

/** @brief Preset width resolutions in pixels; `0` preserves original source dimensions. */
export type ScalePreset = 0 | 1920 | 1280 | 720 | 512 | 256;

/** @brief Conversion parameters supplied to {@link buildFfmpegArgs}. */
export interface ConvertOptions {
  /** @brief Virtual input filename inside ffmpeg.wasm MEMFS (e.g. `in_0.mov`). */
  readonly inputName: string;
  /** @brief Virtual output filename inside ffmpeg.wasm MEMFS (e.g. `out_0.mp4`). */
  readonly outputName: string;
  /** @brief Detected source media category. */
  readonly inputKind: MediaKind;
  /** @brief Target extension matching an entry in {@link OUTPUT_FORMATS}. */
  readonly targetExt: string;
  /** @brief Quality slider from `1` (smallest file) to `100` (highest quality). */
  readonly quality: number;
  /** @brief Optional target width in pixels (`0` keeps original dimensions). */
  readonly scaleWidth: ScalePreset;
  /** @brief Optional target FPS (`0` keeps original FPS; used when converting video/GIF). */
  readonly fps: number;
  /** @brief Rotation in degrees clockwise (`0 | 90 | 180 | 270`). */
  readonly rotateDeg: 0 | 90 | 180 | 270;
  /** @brief Strips audio tracks when true. */
  readonly muteAudio: boolean;
  /** @brief Optional trim start offset in seconds. */
  readonly trimStartSec?: string;
  /** @brief Optional trim duration limit in seconds. */
  readonly trimDurationSec?: string;
  /** @brief Speed preset controlling FFmpeg encoder effort; defaults to `'ultrafast'`. */
  readonly speedPreset?: 'ultrafast' | 'balanced';
  /** @brief When true, copies compatible streams directly (`-c copy`) without re-encoding. */
  readonly streamCopy?: boolean;
}

const IMAGE_EXTS = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'bmp',
  'tiff',
  'tif',
  'gif',
  'ico',
  'tga',
  'ppm',
  'pgm',
  'pbm',
  'avif',
  'heic',
  'heif',
]);

const VIDEO_EXTS = new Set([
  'mp4',
  'webm',
  'mov',
  'mkv',
  'avi',
  'flv',
  'wmv',
  'm4v',
  '3gp',
  'ts',
  'mts',
  'm2ts',
  'ogv',
  'mpeg',
  'mpg',
  'vob',
]);

const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'aac', 'm4a', 'flac', 'opus', 'wma', 'aiff']);

/**
 * @brief Extracts sanitized lowercase file extension from a filename.
 * @param fileName Original filename.
 * @return Normalized lowercase extension without dot (defaults to `'bin'`).
 */
export function getFileExt(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0 || dot === fileName.length - 1) return 'bin';
  return fileName.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
}

/**
 * @brief Classifies an uploaded/dropped browser file as image, video, audio, or unknown.
 * @param fileName Original file name.
 * @param mimeType Browser-reported MIME type string.
 * @return Classified {@link MediaKind}.
 */
export function detectMediaKind(fileName: string, mimeType = ''): MediaKind {
  const ext = getFileExt(fileName);
  const mime = mimeType.toLowerCase();
  if (ext === 'gif') return mime.startsWith('video/') ? 'video' : 'image';
  if (mime.startsWith('video/') || VIDEO_EXTS.has(ext)) return 'video';
  if (mime.startsWith('image/') || IMAGE_EXTS.has(ext)) return 'image';
  if (mime.startsWith('audio/') || AUDIO_EXTS.has(ext)) return 'audio';
  return 'unknown';
}

/**
 * @brief Picks a sensible default target extension based on the source file format.
 * @param fileName Source file name.
 * @param mimeType Source MIME type.
 * @return Recommended output extension from {@link OUTPUT_FORMATS}.
 */
export function defaultTargetForInput(fileName: string, mimeType = ''): string {
  const ext = getFileExt(fileName);
  const kind = detectMediaKind(fileName, mimeType);
  if (kind === 'image') {
    if (ext === 'webp') return 'png';
    if (ext === 'png') return 'webp';
    return 'png';
  }
  if (kind === 'audio') {
    return ext === 'mp3' ? 'wav' : 'mp3';
  }
  if (ext === 'mp4') return 'webm';
  return 'mp4';
}

/**
 * @brief Looks up an {@link OutputFormatSpec} by target extension.
 * @param ext Target extension without leading dot.
 * @return Matching OutputFormatSpec or undefined.
 */
export function getOutputFormatSpec(ext: string): OutputFormatSpec | undefined {
  return OUTPUT_FORMATS.find((spec) => spec.ext === ext.toLowerCase());
}

/**
 * @brief Computes a clean converted filename replacing the original extension.
 * @param originalName Source filename.
 * @param targetExt Target extension.
 * @return Output download filename.
 */
export function buildOutputFileName(originalName: string, targetExt: string): string {
  const dot = originalName.lastIndexOf('.');
  const stem = dot > 0 ? originalName.slice(0, dot) : originalName;
  const cleanStem = stem.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'converted';
  return `${cleanStem}.${targetExt}`;
}

/**
 * @brief Maps 1..100 user quality slider onto H.264 CRF (`18..36`) where lower CRF means sharper video.
 */
function qualityToCrf(quality: number): string {
  const q = Math.max(1, Math.min(100, quality));
  const crf = Math.round(36 - (q / 100) * 18);
  return String(crf);
}

/**
 * @brief Maps 1..100 quality slider onto MJPEG qscale (`2..20`) where lower `-q:v` is sharper.
 */
function qualityToJpgQ(quality: number): string {
  const q = Math.max(1, Math.min(100, quality));
  const qScale = Math.round(20 - (q / 100) * 18);
  return String(qScale);
}

/**
 * @brief Builds exact FFmpeg CLI argument arrays for all supported image, video, GIF, and audio targets.
 * @param opts Conversion parameters.
 * @return Argument vector passed directly to `ffmpeg.exec(args)`.
 */
export function buildFfmpegArgs(opts: ConvertOptions): string[] {
  const args: string[] = [];
  const trimStart = opts.trimStartSec?.trim();
  const trimDur = opts.trimDurationSec?.trim();

  if (trimStart && /^\d+(\.\d+)?$/.test(trimStart) && Number(trimStart) > 0) {
    args.push('-ss', trimStart);
  }
  args.push('-i', opts.inputName);
  if (trimDur && /^\d+(\.\d+)?$/.test(trimDur) && Number(trimDur) > 0) {
    args.push('-t', trimDur);
  }

  const target = getOutputFormatSpec(opts.targetExt);
  const targetKind = target?.kind ?? 'video';
  const filters: string[] = [];

  // Orientation filter
  if (opts.rotateDeg === 90) filters.push('transpose=1');
  else if (opts.rotateDeg === 180) filters.push('transpose=1,transpose=1');
  else if (opts.rotateDeg === 270) filters.push('transpose=2');

  // Even pixel alignment (-2 height) satisfies YUV420p H.264 constraints automatically
  if (opts.targetExt === 'ico') {
    const cap = opts.scaleWidth > 0 ? Math.min(256, opts.scaleWidth) : 256;
    filters.push(`scale='min(${cap},iw)':'min(${cap},ih)':force_original_aspect_ratio=decrease`);
  } else if (opts.scaleWidth > 0 && targetKind !== 'audio') {
    filters.push(`scale=${opts.scaleWidth}:${targetKind === 'video' ? -2 : -1}`);
  }

  // Animated GIF conversion from video or image sequence
  if (opts.targetExt === 'gif') {
    const fps = opts.fps > 0 ? opts.fps : 12;
    const widthExpr = opts.scaleWidth > 0 ? String(opts.scaleWidth) : 'min(640,iw)';
    const rotatePart = filters.filter((f) => f.startsWith('transpose'));
    const chain = [
      ...rotatePart,
      `fps=${fps}`,
      `scale=${widthExpr}:-1:flags=lanczos`,
    ].join(',');
    args.push('-vf', `${chain},split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`);
    args.push('-loop', '0', opts.outputName);
    return args;
  }

  // Still image targets
  if (targetKind === 'image') {
    if (filters.length > 0) args.push('-vf', filters.join(','));
    if (opts.inputKind === 'video') {
      args.push('-frames:v', '1');
    }
    if (opts.targetExt === 'jpg') {
      args.push('-q:v', qualityToJpgQ(opts.quality));
    } else if (opts.targetExt === 'webp') {
      args.push('-quality', String(Math.max(10, Math.min(100, opts.quality))));
    }
    args.push(opts.outputName);
    return args;
  }

  // Audio extraction targets
  if (targetKind === 'audio') {
    args.push('-vn');
    if (opts.streamCopy) {
      args.push('-c:a', 'copy', opts.outputName);
      return args;
    }
    if (opts.targetExt === 'mp3') {
      args.push('-c:a', 'libmp3lame', '-b:a', opts.quality >= 80 ? '320k' : '192k');
    } else if (opts.targetExt === 'wav') {
      args.push('-c:a', 'pcm_s16le');
    } else if (opts.targetExt === 'ogg') {
      args.push('-c:a', 'libvorbis', '-q:a', '5');
    } else if (opts.targetExt === 'aac') {
      args.push('-c:a', 'aac', '-b:a', '192k');
    } else if (opts.targetExt === 'flac') {
      args.push('-c:a', 'flac');
    }
    args.push(opts.outputName);
    return args;
  }

  // Zero-reencode stream copy (instant container swap or fast keyframe trim)
  if (opts.streamCopy && targetKind === 'video') {
    if (opts.muteAudio) args.push('-c:v', 'copy', '-an');
    else args.push('-c', 'copy');
    if (opts.targetExt === 'mp4') args.push('-movflags', '+faststart');
    args.push(opts.outputName);
    return args;
  }

  // Video targets
  const videoFilters = [...filters];
  if (opts.fps > 0) {
    videoFilters.push(`fps=${opts.fps}`);
  }
  if (videoFilters.length > 0) {
    args.push('-vf', videoFilters.join(','));
  }

  const x264Preset = opts.speedPreset === 'balanced' ? 'veryfast' : 'ultrafast';
  if (opts.targetExt === 'mp4' || opts.targetExt === 'mov' || opts.targetExt === 'mkv') {
    args.push('-c:v', 'libx264', '-preset', x264Preset, '-crf', qualityToCrf(opts.quality), '-pix_fmt', 'yuv420p');
    if (opts.muteAudio) args.push('-an');
    else args.push('-c:a', 'aac', '-b:a', '128k');
    if (opts.targetExt === 'mp4') args.push('-movflags', '+faststart');
  } else if (opts.targetExt === 'webm') {
    args.push(
      '-c:v',
      'libvpx',
      '-deadline',
      'realtime',
      '-cpu-used',
      opts.speedPreset === 'balanced' ? '4' : '8',
      '-b:v',
      opts.quality >= 75 ? '1800k' : '1000k',
    );
    if (opts.muteAudio) args.push('-an');
    else args.push('-c:a', 'libvorbis');
  } else if (opts.targetExt === 'avi') {
    args.push('-c:v', 'mpeg4', '-q:v', qualityToJpgQ(opts.quality));
    if (opts.muteAudio) args.push('-an');
    else args.push('-c:a', 'libmp3lame', '-b:a', '128k');
  } else if (opts.targetExt === 'flv') {
    args.push('-c:v', 'flv1');
    if (opts.muteAudio) args.push('-an');
    else args.push('-c:a', 'libmp3lame', '-ar', '44100');
  }

  args.push(opts.outputName);
  return args;
}
