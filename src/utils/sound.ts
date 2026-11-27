/**
 * @file src/utils/sound.ts
 * @brief Synthesizes crisp Fluent notification chimes using the browser Web Audio API.
 */

let sharedAudioCtx: AudioContext | null = null;

/**
 * @brief Returns or lazily creates a shared AudioContext instance when supported by the browser.
 * @return Active AudioContext or null in non-browser/unsupported environments.
 */
function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {
      // Ignore autoplay blocks before first user gesture
    });
  }
  return sharedAudioCtx;
}

/**
 * @brief Plays a single sine-wave tone envelope at the specified start offset.
 * @param ctx Web Audio context.
 * @param freq Frequency in Hertz.
 * @param startOffset Delay in seconds from currentTime.
 * @param duration Duration in seconds.
 * @param peakGain Peak volume (0.0 - 1.0).
 */
function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  peakGain: number,
): void {
  const startAt = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peakGain, startAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startAt);
  osc.stop(startAt + duration + 0.01);
}

/**
 * @brief Plays a subtle Visual Studio-style notification chime for incoming messages or mentions.
 * @param kind Notification urgency ('message' for standard, 'mention' for @tag/reply).
 */
export function playNotificationSound(kind: 'message' | 'mention' = 'message'): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (kind === 'mention') {
      // Brighter 3-note chime for @mentions and direct replies
      scheduleTone(ctx, 659.25, 0, 0.11, 0.08);
      scheduleTone(ctx, 880.0, 0.08, 0.12, 0.09);
      scheduleTone(ctx, 1046.5, 0.17, 0.18, 0.08);
    } else {
      // Soft 2-note Fluent chime for standard messages
      scheduleTone(ctx, 587.33, 0, 0.1, 0.06);
      scheduleTone(ctx, 880.0, 0.075, 0.15, 0.06);
    }
  } catch {
    // Ignore audio scheduling errors
  }
}
