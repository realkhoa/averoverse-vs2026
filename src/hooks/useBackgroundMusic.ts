import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * @file src/hooks/useBackgroundMusic.ts
 * @brief Reusable React hook for low-volume looping background music with smooth fade/crossfade transitions,
 *        autoplay-policy recovery, and localStorage persistence.
 */

export const DEFAULT_BGM_VOLUME = 0.12;
const FADE_IN_MS = 550;
const FADE_OUT_MS = 420;
const VOLUME_RAMP_MS = 180;

export interface UseBackgroundMusicOptions {
  /** Resolved audio asset URL to play. */
  trackUrl: string;
  /** Prefix used to persist mute and volume preferences in localStorage. */
  storagePrefix: string;
  /** Default volume in [0, 1] when no saved preference exists. */
  defaultVolume?: number;
}

export interface UseBackgroundMusicResult {
  /** Whether background music is currently muted. */
  muted: boolean;
  /** Updates mute state. */
  setMuted: (muted: boolean) => void;
  /** Toggles mute state. */
  toggleMuted: () => void;
  /** Current volume level in [0, 1]. */
  volume: number;
  /** Updates volume level in [0, 1]. */
  setVolume: (volume: number) => void;
}

/**
 * @brief Smoothly ramps an HTMLAudioElement's volume to a target level over durationMs.
 * @param audio Target HTMLAudioElement.
 * @param targetVolume Destination volume in [0, 1].
 * @param durationMs Transition duration in milliseconds.
 * @param onComplete Optional callback invoked when the fade finishes.
 * @return Cancellation function to stop the fade early.
 */
function rampAudioVolume(
  audio: HTMLAudioElement,
  targetVolume: number,
  durationMs: number,
  onComplete?: () => void,
): () => void {
  const clampedTarget = Math.max(0, Math.min(1, targetVolume));
  const startVolume = Math.max(0, Math.min(1, audio.volume));
  if (durationMs <= 0 || Math.abs(clampedTarget - startVolume) < 0.002) {
    audio.volume = clampedTarget;
    onComplete?.();
    return () => {};
  }

  const startedAt = Date.now();
  const timer = window.setInterval(() => {
    const progress = Math.min(1, (Date.now() - startedAt) / durationMs);
    // Smoothstep easing for natural audio fade
    const eased = progress * progress * (3 - 2 * progress);
    audio.volume = Math.max(0, Math.min(1, startVolume + (clampedTarget - startVolume) * eased));
    if (progress >= 1) {
      window.clearInterval(timer);
      audio.volume = clampedTarget;
      onComplete?.();
    }
  }, 20);

  return () => window.clearInterval(timer);
}

/**
 * @brief Fades an HTMLAudioElement smoothly to 0 and disposes its playback resources.
 * @param audio Audio element to fade out and release.
 * @param durationMs Fade-out duration in milliseconds.
 */
function fadeOutAndDispose(audio: HTMLAudioElement, durationMs = FADE_OUT_MS): void {
  if (audio.paused || audio.volume <= 0.002) {
    audio.pause();
    audio.src = '';
    return;
  }
  rampAudioVolume(audio, 0, durationMs, () => {
    audio.pause();
    audio.src = '';
  });
}

/**
 * @brief Manages looping background audio playback with smooth fade-in, crossfade on track/tab switches,
 *        browser autoplay fallback, and volume persistence.
 * @param options Configuration specifying the active track URL, storage key prefix, and default volume.
 * @return Controls for mute state and volume adjustment.
 */
export function useBackgroundMusic({
  trackUrl,
  storagePrefix,
  defaultVolume = DEFAULT_BGM_VOLUME,
}: UseBackgroundMusicOptions): UseBackgroundMusicResult {
  const mutedKey = `${storagePrefix}_muted`;
  const volumeKey = `${storagePrefix}_volume`;

  const [muted, setMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(mutedKey) === 'true';
    } catch {
      return false;
    }
  });

  const [volume, setVolumeState] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(volumeKey);
      if (raw !== null) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return defaultVolume;
  });

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeCancelRef = useRef<(() => void) | null>(null);

  const setVolume = useCallback((nextVolume: number) => {
    const clamped = Math.max(0, Math.min(1, nextVolume));
    setVolumeState(clamped);
  }, []);

  const toggleMuted = useCallback(() => {
    setMuted((prev) => !prev);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(mutedKey, String(muted));
    } catch {
      // Ignore storage error
    }
  }, [muted, mutedKey]);

  useEffect(() => {
    try {
      localStorage.setItem(volumeKey, String(volume));
    } catch {
      // Ignore storage error
    }
  }, [volume, volumeKey]);

  useEffect(() => {
    if (fadeCancelRef.current) {
      fadeCancelRef.current();
      fadeCancelRef.current = null;
    }

    const previousAudio = audioRef.current;
    if (previousAudio && previousAudio.dataset.track !== trackUrl) {
      fadeOutAndDispose(previousAudio, FADE_OUT_MS);
      audioRef.current = null;
    }

    if (!audioRef.current) {
      const fresh = new Audio(trackUrl);
      fresh.loop = true;
      fresh.volume = 0;
      fresh.dataset.track = trackUrl;
      audioRef.current = fresh;
    }

    const audio = audioRef.current;
    const targetVolume = muted ? 0 : volume;

    if (muted || volume <= 0) {
      if (!audio.paused) {
        fadeCancelRef.current = rampAudioVolume(audio, 0, 260, () => {
          audio.pause();
        });
      } else {
        audio.volume = 0;
      }
      return undefined;
    }

    let cancelled = false;
    let resumeHandler: (() => void) | null = null;

    const detachResumeListeners = () => {
      if (!resumeHandler) return;
      window.removeEventListener('pointerdown', resumeHandler);
      window.removeEventListener('keydown', resumeHandler);
      resumeHandler = null;
    };

    const startWithFade = () => {
      if (cancelled) return;
      const wasPaused = audio.paused;
      if (wasPaused) {
        audio.volume = 0;
      }
      const playPromise = audio.play();
      const applyFade = () => {
        if (cancelled) return;
        if (fadeCancelRef.current) {
          fadeCancelRef.current();
        }
        fadeCancelRef.current = rampAudioVolume(
          audio,
          targetVolume,
          wasPaused ? FADE_IN_MS : VOLUME_RAMP_MS,
        );
      };

      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.then(applyFade).catch(() => {
          if (cancelled || resumeHandler) return;
          resumeHandler = () => {
            detachResumeListeners();
            if (!cancelled && !muted && volume > 0) {
              audio.volume = 0;
              void audio
                .play()
                .then(() => {
                  if (!cancelled) {
                    fadeCancelRef.current = rampAudioVolume(audio, targetVolume, FADE_IN_MS);
                  }
                })
                .catch(() => {});
            }
          };
          window.addEventListener('pointerdown', resumeHandler, { once: true });
          window.addEventListener('keydown', resumeHandler, { once: true });
        });
      } else {
        applyFade();
      }
    };

    startWithFade();

    return () => {
      cancelled = true;
      detachResumeListeners();
    };
  }, [trackUrl, muted, volume]);

  useEffect(() => {
    return () => {
      if (fadeCancelRef.current) {
        fadeCancelRef.current();
        fadeCancelRef.current = null;
      }
      if (audioRef.current) {
        fadeOutAndDispose(audioRef.current, FADE_OUT_MS);
        audioRef.current = null;
      }
    };
  }, []);

  return {
    muted,
    setMuted,
    toggleMuted,
    volume,
    setVolume,
  };
}
