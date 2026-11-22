/**
 * @file camera.ts
 * @brief Reactive state management for 3D Camera Pan, Tilt, and Zoom (PTZ) controls.
 * @details Manages spatial presets (Overview, Farm, Bistro), incremental PTZ adjustments,
 * and smooth camera transitions consumed by PtzCameraController.
 */

import { create } from 'zustand';

/**
 * @brief Named focal presets for key areas of the AveroVerse 3D world.
 */
export type CameraPreset = 'overview' | 'farm' | 'bistro';

/**
 * @brief Coordinates configuration for a camera preset.
 */
export interface PresetConfig {
  target: [number, number, number];
  position: [number, number, number];
}

/**
 * @brief Pre-configured world viewpoints for instant or smooth camera navigation.
 */
export const CAMERA_PRESETS: Record<CameraPreset, PresetConfig> = {
  overview: {
    target: [0, 0.7, 0],
    position: [7.8, 9.2, 11.2],
  },
  farm: {
    target: [-3.5, 0.7, 0],
    position: [3.2, 8.0, 9.5],
  },
  bistro: {
    target: [6.8, 0.7, 0],
    position: [12.6, 8.4, 9.2],
  },
};

/**
 * @brief Incremental motion command requests emitted by HUD buttons or keyboard.
 */
export interface PtzCommandState {
  panDeltaX: number;
  panDeltaZ: number;
  tiltDelta: number;
  rotateDelta: number;
  zoomDelta: number;
  activePreset: CameraPreset | null;
  targetFocus: [number, number, number] | null;
  targetPosition: [number, number, number] | null;
  transitionVersion: number;
}

/**
 * @brief Store interface for camera navigation actions and reactive values.
 */
export interface CameraStoreState extends PtzCommandState {
  /**
   * @brief Pan the camera along the horizontal world plane.
   * @param dx Movement delta along the X axis.
   * @param dz Movement delta along the Z axis.
   */
  pan: (dx: number, dz: number) => void;

  /**
   * @brief Adjust camera vertical tilt (polar angle / pitch).
   * @param delta Radians to adjust polar angle by.
   */
  tilt: (delta: number) => void;

  /**
   * @brief Adjust camera horizontal azimuth (yaw rotation).
   * @param delta Radians to orbit by.
   */
  rotate: (delta: number) => void;

  /**
   * @brief Adjust camera zoom / dolly distance.
   * @param factor Positive to zoom in, negative to zoom out.
   */
  zoom: (factor: number) => void;

  /**
   * @brief Transition to a named camera preset (Overview, Farm, Bistro).
   * @param preset The target viewpoint.
   */
  setPreset: (preset: CameraPreset) => void;

  /**
   * @brief Reset the camera view back to default isometric overview.
   */
  reset: () => void;

  /**
   * @brief Consumes and clears accumulated incremental delta movements.
   * @return The cleared delta values for the current frame.
   */
  consumeDeltas: () => {
    panX: number;
    panZ: number;
    tilt: number;
    rotate: number;
    zoom: number;
  };
}

/**
 * @brief Reactive store hook for camera PTZ interactions.
 */
export const useCameraStore = create<CameraStoreState>((set, get) => ({
  panDeltaX: 0,
  panDeltaZ: 0,
  tiltDelta: 0,
  rotateDelta: 0,
  zoomDelta: 0,
  activePreset: 'overview',
  targetFocus: null,
  targetPosition: null,
  transitionVersion: 0,

  pan: (dx, dz) => {
    set((state) => ({
      panDeltaX: state.panDeltaX + dx,
      panDeltaZ: state.panDeltaZ + dz,
      activePreset: null,
    }));
  },

  tilt: (delta) => {
    set((state) => ({
      tiltDelta: state.tiltDelta + delta,
      activePreset: null,
    }));
  },

  rotate: (delta) => {
    set((state) => ({
      rotateDelta: state.rotateDelta + delta,
      activePreset: null,
    }));
  },

  zoom: (factor) => {
    set((state) => ({
      zoomDelta: state.zoomDelta + factor,
      activePreset: null,
    }));
  },

  setPreset: (preset) => {
    const config = CAMERA_PRESETS[preset];
    set((state) => ({
      activePreset: preset,
      targetFocus: [...config.target],
      targetPosition: [...config.position],
      transitionVersion: state.transitionVersion + 1,
    }));
  },

  reset: () => {
    get().setPreset('overview');
  },

  consumeDeltas: () => {
    const state = get();
    const result = {
      panX: state.panDeltaX,
      panZ: state.panDeltaZ,
      tilt: state.tiltDelta,
      rotate: state.rotateDelta,
      zoom: state.zoomDelta,
    };
    if (
      state.panDeltaX !== 0 ||
      state.panDeltaZ !== 0 ||
      state.tiltDelta !== 0 ||
      state.rotateDelta !== 0 ||
      state.zoomDelta !== 0
    ) {
      set({
        panDeltaX: 0,
        panDeltaZ: 0,
        tiltDelta: 0,
        rotateDelta: 0,
        zoomDelta: 0,
      });
    }
    return result;
  },
}));
