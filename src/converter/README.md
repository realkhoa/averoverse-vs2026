# Media Converter (`src/converter/`)

## 1. Overview & Purpose
`src/converter/` powers the **100% pure client-side Media Converter (`Converter.tsx`)** inside AveroVerse.Web. It decodes, transforms, scales, extracts audio from, and re-encodes images, videos, GIFs, and audio files directly in browser memory with **zero server or Cloudflare Worker conversion traffic**, prioritizing:
1. **Native Canvas (`fastEngine.ts`)**: Instant browser transcoding for still images (`png`, `jpg`, `webp`).
2. **WebCodecs GPU & Stream Copy (`fastEngine.ts` via `mediabunny`)**: Hardware-accelerated video/audio transcoding and container remuxing (`-c copy`).
3. **FFmpeg WebAssembly (`@ffmpeg/ffmpeg`)**: Multi-threaded (`core-mt`) or single-threaded (`core`) fallback for GIFs, exotic containers, and advanced filters.

## 2. Prerequisites & Dependencies
- **`@ffmpeg/ffmpeg` (MIT License)**, **`@ffmpeg/util` (MIT License)**, and **`mediabunny` (MPL-2.0 License)** installed in `package.json`.
- **Vite configuration** (`vite.config.ts`): excludes `@ffmpeg/ffmpeg`, `@ffmpeg/util`, and `mediabunny` from `optimizeDeps` so browser Web Worker URLs resolve properly, and configures COOP/COEP headers (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: credentialless`, mirrored in `public/_headers`).
- Loads `@ffmpeg/core-mt@0.12.10/dist/esm` (when cross-origin isolated) or `@ffmpeg/core@0.12.10/dist/esm` on demand into Blob URLs (`toBlobURL`) from jsDelivr / unpkg mirrors.

## 3. CLI & Function Reference (`mediaFormats.ts`)
- `detectMediaKind(fileName, mimeType)`: Detects `'image' | 'video' | 'audio' | 'unknown'`.
- `defaultTargetForInput(fileName, mimeType)`: Suggests an optimal initial conversion target.
- `buildFfmpegArgs(options)`: Generates deterministic FFmpeg argument vectors supporting scaling (`1920`, `1280`, `720`, `512`, `256`), clockwise rotation (`90°/180°/270°`), FPS, CRF quality (`1..100`), trim (`-ss`, `-t`), audio muting (`-an`), Lanczos palette GIF generation, and `<=256px` `.ico` normalization.
- `buildOutputFileName(originalName, targetExt)`: Produces sanitized download filenames.

## 4. Usage Examples
```ts
import { buildFfmpegArgs } from './mediaFormats';

const args = buildFfmpegArgs({
  inputName: 'clip.mov',
  outputName: 'clip.mp4',
  inputKind: 'video',
  targetExt: 'mp4',
  quality: 80,
  scaleWidth: 1280,
  fps: 30,
  rotateDeg: 0,
  muteAudio: false,
});
```

## 5. Output Formats & Architecture
- **Video**: `.mp4` (`libx264`/`aac`), `.webm` (`libvpx`/`libvorbis`), `.mov`, `.mkv`, `.avi` (`mpeg4`), `.flv`.
- **Image**: `.png`, `.jpg`, `.webp`, `.bmp`, `.tiff`, `.tga`, `.ico`, `.gif` (with 2-pass `palettegen`/`paletteuse`).
- **Audio extraction**: `.mp3`, `.wav`, `.ogg`, `.aac`, `.flac`.

## 6. Troubleshooting & Edge Cases
- **Large video memory limits**: Browser WASM runs in ~2 GB virtual address space (`MEMFS`); keep individual browser transcodes reasonable (< 500 MB) and rely on automatic `ffmpeg.deleteFile` cleanup performed after every job.
- **CDN unreachable**: Loader automatically falls back from `cdn.jsdelivr.net` to `unpkg.com` if initial WASM download fails.
