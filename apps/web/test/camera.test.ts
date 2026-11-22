/**
 * @file camera.test.ts
 * @brief Unit tests for Pan, Tilt, Zoom (PTZ) camera store and preset configurations.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { CAMERA_PRESETS, useCameraStore } from '../src/state/camera';

describe('useCameraStore', () => {
  beforeEach(() => {
    // Reset store to pristine initial state before each test
    useCameraStore.setState({
      panDeltaX: 0,
      panDeltaZ: 0,
      tiltDelta: 0,
      rotateDelta: 0,
      zoomDelta: 0,
      activePreset: 'overview',
      targetFocus: null,
      targetPosition: null,
      transitionVersion: 0,
    });
  });

  it('initializes with default overview settings', () => {
    const state = useCameraStore.getState();
    expect(state.activePreset).toBe('overview');
    expect(state.panDeltaX).toBe(0);
    expect(state.panDeltaZ).toBe(0);
    expect(state.zoomDelta).toBe(0);
  });

  it('accumulates pan deltas and clears preset tag', () => {
    useCameraStore.getState().pan(1.5, -2.0);
    useCameraStore.getState().pan(0.5, 1.0);

    const state = useCameraStore.getState();
    expect(state.panDeltaX).toBeCloseTo(2.0);
    expect(state.panDeltaZ).toBeCloseTo(-1.0);
    expect(state.activePreset).toBeNull();
  });

  it('accumulates tilt, rotate, and zoom deltas', () => {
    useCameraStore.getState().tilt(0.25);
    useCameraStore.getState().rotate(-0.5);
    useCameraStore.getState().zoom(1.8);

    const state = useCameraStore.getState();
    expect(state.tiltDelta).toBeCloseTo(0.25);
    expect(state.rotateDelta).toBeCloseTo(-0.5);
    expect(state.zoomDelta).toBeCloseTo(1.8);
    expect(state.activePreset).toBeNull();
  });

  it('transitions to farm and bistro camera presets', () => {
    useCameraStore.getState().setPreset('farm');

    let state = useCameraStore.getState();
    expect(state.activePreset).toBe('farm');
    expect(state.targetFocus).toEqual(CAMERA_PRESETS.farm.target);
    expect(state.targetPosition).toEqual(CAMERA_PRESETS.farm.position);
    expect(state.transitionVersion).toBe(1);

    useCameraStore.getState().setPreset('bistro');
    state = useCameraStore.getState();
    expect(state.activePreset).toBe('bistro');
    expect(state.targetFocus).toEqual(CAMERA_PRESETS.bistro.target);
    expect(state.transitionVersion).toBe(2);
  });

  it('resets view back to overview preset', () => {
    useCameraStore.getState().setPreset('farm');
    expect(useCameraStore.getState().activePreset).toBe('farm');

    useCameraStore.getState().reset();
    const state = useCameraStore.getState();
    expect(state.activePreset).toBe('overview');
    expect(state.targetFocus).toEqual(CAMERA_PRESETS.overview.target);
  });

  it('consumes deltas and resets delta registers to zero', () => {
    useCameraStore.getState().pan(3.0, 4.0);
    useCameraStore.getState().tilt(0.1);
    useCameraStore.getState().rotate(0.2);
    useCameraStore.getState().zoom(-1.5);

    const consumed = useCameraStore.getState().consumeDeltas();
    expect(consumed.panX).toBe(3.0);
    expect(consumed.panZ).toBe(4.0);
    expect(consumed.tilt).toBe(0.1);
    expect(consumed.rotate).toBe(0.2);
    expect(consumed.zoom).toBe(-1.5);

    // Subsequent read returns zero
    const state = useCameraStore.getState();
    expect(state.panDeltaX).toBe(0);
    expect(state.panDeltaZ).toBe(0);
    expect(state.tiltDelta).toBe(0);
    expect(state.rotateDelta).toBe(0);
    expect(state.zoomDelta).toBe(0);
  });
});
