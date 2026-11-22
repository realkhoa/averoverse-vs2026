import type { GameMode } from './env';

/**
 * Feature flags are derived, never stored.
 *
 * A flag is on only when both conditions hold:
 *   1. the deployment runs in `full` mode (Workers Paid), and
 *   2. the binding for that product actually exists.
 *
 * That single rule is what keeps the free-safe build honest: you cannot ship a
 * green "AI enabled" badge while the AI binding is missing.
 */
export const FEATURE_KEYS = [
  'queues',
  'workflows',
  'ai',
  'vectorize',
  'analyticsEngine',
  'turnstile',
  'r2PublicAssets',
  'images',
  'stream',
  'realtime',
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type FeatureMap = Record<FeatureKey, boolean>;

/** Products usable on the Workers Free plan. */
const FREE_TIER_FEATURES: ReadonlySet<FeatureKey> = new Set<FeatureKey>([
  'turnstile',
  'r2PublicAssets',
]);

export interface FeatureInputs {
  gameMode: GameMode;
  /** Whether the binding exists in this deployment. Missing keys are treated as false. */
  available?: Partial<Record<FeatureKey, boolean>>;
}

export function resolveFeatures(inputs: FeatureInputs): FeatureMap {
  const resolve = (key: FeatureKey): boolean => {
    if (inputs.gameMode === 'free-safe' && !FREE_TIER_FEATURES.has(key)) return false;
    return inputs.available?.[key] === true;
  };

  return Object.fromEntries(FEATURE_KEYS.map((key) => [key, resolve(key)])) as FeatureMap;
}

export function isFeatureEnabled(features: FeatureMap, key: FeatureKey): boolean {
  return features[key] === true;
}

export function disabledFeatures(features: FeatureMap): FeatureKey[] {
  return FEATURE_KEYS.filter((key) => features[key] !== true);
}
