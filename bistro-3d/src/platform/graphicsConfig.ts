import { isTouchDevice, storageAdapter, type StorageAdapter } from './platformAdapter';

/**
 * @file bistro-3d/src/platform/graphicsConfig.ts
 * @brief Persistent Graphics Quality & FPS Limiter configuration for AveroVerse Bistro 3D.
 */

export type GraphicsPreset = 'low' | 'medium' | 'high';
export type FpsLimit = 30 | 60 | 0; // 0 = Unlimited / Native Display Refresh

export interface BistroGraphicsSettings {
  preset: GraphicsPreset;
  fpsLimit: FpsLimit;
  shadowsEnabled: boolean;
  shadowMapSize: 512 | 1024 | 2048;
  dprMax: 1 | 1.5 | 2;
  weatherParticles: boolean;
  showFpsCounter: boolean;
}

export const GRAPHICS_SETTINGS_KEY = 'averoverse_bistro3d_graphics_v1';

export const GRAPHICS_PRESET_LABELS: Record<GraphicsPreset, string> = {
  low: 'Thấp',
  medium: 'Vừa',
  high: 'Cao',
};

export const GRAPHICS_PRESET_CONFIGS: Record<
  GraphicsPreset,
  Omit<BistroGraphicsSettings, 'showFpsCounter'>
> = {
  low: {
    preset: 'low',
    fpsLimit: 30,
    shadowsEnabled: false,
    shadowMapSize: 512,
    dprMax: 1,
    weatherParticles: false,
  },
  medium: {
    preset: 'medium',
    fpsLimit: 60,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    dprMax: 1.5,
    weatherParticles: true,
  },
  high: {
    preset: 'high',
    fpsLimit: 60,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    dprMax: 2,
    weatherParticles: true,
  },
};

export function getDefaultGraphicsSettings(touch = isTouchDevice()): BistroGraphicsSettings {
  const base = touch ? GRAPHICS_PRESET_CONFIGS.low : GRAPHICS_PRESET_CONFIGS.medium;
  return {
    ...base,
    showFpsCounter: false,
  };
}

export function normalizeGraphicsSettings(
  raw: Partial<BistroGraphicsSettings> | null | undefined,
  touch = isTouchDevice(),
): BistroGraphicsSettings {
  const fallback = getDefaultGraphicsSettings(touch);
  if (!raw || typeof raw !== 'object') return fallback;

  const preset: GraphicsPreset =
    raw.preset === 'low' || raw.preset === 'medium' || raw.preset === 'high'
      ? raw.preset
      : fallback.preset;
  const fpsLimit: FpsLimit =
    raw.fpsLimit === 30 || raw.fpsLimit === 60 || raw.fpsLimit === 0
      ? raw.fpsLimit
      : fallback.fpsLimit;
  const shadowMapSize: 512 | 1024 | 2048 =
    raw.shadowMapSize === 512 || raw.shadowMapSize === 1024 || raw.shadowMapSize === 2048
      ? raw.shadowMapSize
      : GRAPHICS_PRESET_CONFIGS[preset].shadowMapSize;
  const dprMax: 1 | 1.5 | 2 =
    raw.dprMax === 1 || raw.dprMax === 1.5 || raw.dprMax === 2
      ? raw.dprMax
      : GRAPHICS_PRESET_CONFIGS[preset].dprMax;

  return {
    preset,
    fpsLimit,
    shadowsEnabled:
      typeof raw.shadowsEnabled === 'boolean'
        ? raw.shadowsEnabled
        : GRAPHICS_PRESET_CONFIGS[preset].shadowsEnabled,
    shadowMapSize,
    dprMax,
    weatherParticles:
      typeof raw.weatherParticles === 'boolean'
        ? raw.weatherParticles
        : GRAPHICS_PRESET_CONFIGS[preset].weatherParticles,
    showFpsCounter: Boolean(raw.showFpsCounter),
  };
}

export function loadGraphicsSettings(
  storage: StorageAdapter = storageAdapter,
  touch = isTouchDevice(),
): BistroGraphicsSettings {
  try {
    const raw = storage.getItem(GRAPHICS_SETTINGS_KEY);
    if (!raw) return getDefaultGraphicsSettings(touch);
    return normalizeGraphicsSettings(JSON.parse(raw) as Partial<BistroGraphicsSettings>, touch);
  } catch {
    return getDefaultGraphicsSettings(touch);
  }
}

export function saveGraphicsSettings(
  settings: BistroGraphicsSettings,
  storage: StorageAdapter = storageAdapter,
): BistroGraphicsSettings {
  const clean = normalizeGraphicsSettings(settings);
  storage.setItem(GRAPHICS_SETTINGS_KEY, JSON.stringify(clean));
  return clean;
}

export function applyGraphicsPreset(
  current: BistroGraphicsSettings,
  preset: GraphicsPreset,
): BistroGraphicsSettings {
  return {
    ...GRAPHICS_PRESET_CONFIGS[preset],
    showFpsCounter: current.showFpsCounter,
  };
}
