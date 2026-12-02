import restaurantThemeUrl from '@averoverse-music/Amber_Hour_Restaurant.mp3';

/**
 * @file bistro-3d/src/platform/platformAdapter.ts
 * @brief Mobile-ready platform abstraction for storage, app lifecycle, audio unlock, and responsive GPU budgets.
 */

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type SfxKind = 'coin' | 'ding' | 'sizzle' | 'gacha' | 'error';

const MUSIC_MUTED_KEY = 'averoverse_bistro3d_music_muted';
const MUSIC_VOL_KEY = 'averoverse_bistro3d_music_volume';
const SFX_MUTED_KEY = 'averoverse_bistro3d_sfx_muted';

class BrowserStorageAdapter implements StorageAdapter {
  private readonly memoryFallback = new Map<string, string>();

  private getLocalStorage(): Storage | null {
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
        return window.localStorage;
      }
    } catch {
      // Ignore
    }
    return null;
  }

  getItem(key: string): string | null {
    try {
      const ls = this.getLocalStorage();
      if (ls) return ls.getItem(key);
    } catch {
      // Fallback to in-memory
    }
    return this.memoryFallback.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.memoryFallback.set(key, value);
    try {
      const ls = this.getLocalStorage();
      if (ls) ls.setItem(key, value);
    } catch {
      // Ignore storage quota / private mode restrictions
    }
  }

  removeItem(key: string): void {
    this.memoryFallback.delete(key);
    try {
      const ls = this.getLocalStorage();
      if (ls) ls.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
}

class BistroAudioController {
  private bgm: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private unlocked = false;
  private muted = false;
  private sfxMuted = false;
  private volume = 0.22;

  constructor(private readonly storage: StorageAdapter) {
    this.muted = storage.getItem(MUSIC_MUTED_KEY) === '1';
    this.sfxMuted = storage.getItem(SFX_MUTED_KEY) === '1';
    const rawVol = Number(storage.getItem(MUSIC_VOL_KEY));
    if (Number.isFinite(rawVol) && rawVol >= 0 && rawVol <= 0.6) {
      this.volume = rawVol;
    }
  }

  isMusicMuted(): boolean {
    return this.muted;
  }

  isSfxMuted(): boolean {
    return this.sfxMuted;
  }

  getMusicVolume(): number {
    return this.volume;
  }

  setMusicMuted(next: boolean): void {
    this.muted = next;
    this.storage.setItem(MUSIC_MUTED_KEY, next ? '1' : '0');
    if (this.bgm) {
      this.bgm.muted = next;
      if (!next && this.unlocked) {
        void this.bgm.play().catch(() => {});
      }
    }
  }

  setSfxMuted(next: boolean): void {
    this.sfxMuted = next;
    this.storage.setItem(SFX_MUTED_KEY, next ? '1' : '0');
  }

  setMusicVolume(next: number): void {
    const clamped = Math.max(0, Math.min(0.6, next));
    this.volume = clamped;
    this.storage.setItem(MUSIC_VOL_KEY, String(clamped));
    if (this.bgm) {
      this.bgm.volume = clamped;
    }
  }

  preloadMusic(timeoutMs = 2000): Promise<void> {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') {
      return Promise.resolve();
    }
    if (!this.bgm) {
      try {
        const audio = new Audio(restaurantThemeUrl);
        audio.loop = true;
        audio.preload = 'auto';
        audio.volume = this.volume;
        audio.muted = this.muted;
        this.bgm = audio;
      } catch {
        return Promise.resolve();
      }
    }
    const audio = this.bgm;
    if (audio.readyState >= 2) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        audio.removeEventListener('canplaythrough', done);
        audio.removeEventListener('loadeddata', done);
        audio.removeEventListener('error', done);
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);
      audio.addEventListener('canplaythrough', done, { once: true });
      audio.addEventListener('loadeddata', done, { once: true });
      audio.addEventListener('error', done, { once: true });
      try {
        audio.load();
      } catch {
        done();
      }
    });
  }

  unlockAndStart(): void {
    if (typeof window === 'undefined') return;
    this.unlocked = true;
    if (!this.bgm) {
      const audio = new Audio(restaurantThemeUrl);
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = this.volume;
      audio.muted = this.muted;
      this.bgm = audio;
    }
    if (!this.muted) {
      void this.bgm.play().catch(() => {});
    }
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
        } catch {
          this.ctx = null;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  playSfx(kind: SfxKind): void {
    if (this.sfxMuted || !this.unlocked || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.connect(gain);
      gain.connect(this.ctx.destination);

      if (kind === 'coin') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.setValueAtTime(1318.5, now + 0.06);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.23);
      } else if (kind === 'ding') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1046.5, now);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.start(now);
        osc.stop(now + 0.26);
      } else if (kind === 'gacha') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(659.25, now + 0.08);
        osc.frequency.setValueAtTime(783.99, now + 0.16);
        osc.frequency.setValueAtTime(1046.5, now + 0.24);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.start(now);
        osc.stop(now + 0.46);
      } else if (kind === 'error') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.setValueAtTime(145, now + 0.08);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.21);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(420, now);
        gain.gain.setValueAtTime(0.03, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.13);
      }
    } catch {
      // Ignore Web Audio errors on restricted devices
    }
  }
}

export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
    window.matchMedia?.('(pointer: coarse)').matches === true
  );
}

export function getRecommendedDpr(): [number, number] {
  return isTouchDevice() ? [1, 1.5] : [1, 2];
}

export function subscribeAppResume(onResume: () => void): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }
  const onVis = () => {
    if (document.visibilityState === 'visible') {
      onResume();
    }
  };
  window.addEventListener('online', onResume);
  document.addEventListener('visibilitychange', onVis);
  return () => {
    window.removeEventListener('online', onResume);
    document.removeEventListener('visibilitychange', onVis);
  };
}

export const storageAdapter: StorageAdapter = new BrowserStorageAdapter();
export const audioController = new BistroAudioController(storageAdapter);
