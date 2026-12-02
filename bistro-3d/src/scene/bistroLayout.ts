/**
 * @file bistro-3d/src/scene/bistroLayout.ts
 * @brief Deterministic Isometric Cozy Bistro floorplan, station anchors, 12 table slots, and aisle pathing.
 */

export type Vec3Tuple = [number, number, number];

export interface TableSlotAnchor {
  index: number;
  position: Vec3Tuple;
  customerSeatOffset: Vec3Tuple;
  dishOffset: Vec3Tuple;
  vaseOffset: Vec3Tuple;
  waiterStopOffset: Vec3Tuple;
}

export const BISTRO_BOUNDS = {
  width: 14,
  depth: 11,
  halfW: 7,
  halfD: 5.5,
  wallHeight: 3.4,
  wallThickness: 0.24,
} as const;

export const STATION_ANCHORS = {
  stoveCenter: [-4.4, 0, -4.15] as Vec3Tuple,
  drinkBarCenter: [0.3, 0, -4.15] as Vec3Tuple,
  passCounter: [-2.0, 0, -2.75] as Vec3Tuple,
  fridgeCenter: [4.1, 0, -4.25] as Vec3Tuple,
  shippingBin: [5.95, 0, -3.7] as Vec3Tuple,
  registerDesk: [-5.35, 0, 1.9] as Vec3Tuple,
  menuBoard: [-6.96, 2.05, -1.5] as Vec3Tuple,
  reviewBoard: [-6.96, 2.05, 1.9] as Vec3Tuple,
  staffBoard: [2.25, 2.05, -5.46] as Vec3Tuple,
  entranceMat: [-5.3, 0.02, 4.6] as Vec3Tuple,
} as const;

export const CHEF_COOK_SLOTS: Vec3Tuple[] = [
  [-5.35, 0, -3.15],
  [-4.45, 0, -3.15],
  [-3.55, 0, -3.15],
  [-5.85, 0, -2.55],
];

export const BAR_MIX_SLOTS: Vec3Tuple[] = [
  [-0.5, 0, -3.15],
  [0.3, 0, -3.15],
  [1.1, 0, -3.15],
  [1.7, 0, -2.75],
];

export const WAITER_IDLE_SLOTS: Vec3Tuple[] = [
  [-3.5, 0, -2.0],
  [-2.3, 0, -2.0],
  [-1.1, 0, -2.0],
  [0.1, 0, -2.0],
];

const TABLE_COLS_X = [-2.2, 0.45, 3.1, 5.55];
const TABLE_ROWS_Z = [-0.65, 1.75, 4.05];

export const TABLE_SLOTS: TableSlotAnchor[] = Array.from({ length: 12 }, (_, idx) => {
  const row = Math.floor(idx / 4);
  const col = idx % 4;
  const x = TABLE_COLS_X[col] ?? 0;
  const z = TABLE_ROWS_Z[row] ?? 0;
  return {
    index: idx + 1,
    position: [x, 0, z],
    customerSeatOffset: [0, 0, 0.68],
    dishOffset: [0, 0.78, 0.14],
    vaseOffset: [0.3, 0.78, -0.18],
    waiterStopOffset: [-0.85, 0, -0.25],
  };
});

export function getTableAnchor(tableIndex: number): TableSlotAnchor {
  const clamped = Math.max(1, Math.min(12, Math.round(tableIndex)));
  return TABLE_SLOTS[clamped - 1];
}

export function lerpVec3(a: Vec3Tuple, b: Vec3Tuple, t: number): Vec3Tuple {
  const k = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

/**
 * @brief Routes a waiter smoothly from the pass counter through the main horizontal aisle to a table.
 */
export function interpolateWaiterServePath(
  from: Vec3Tuple,
  tableIndex: number,
  progress01: number,
): Vec3Tuple {
  const table = getTableAnchor(tableIndex);
  const dest: Vec3Tuple = [
    table.position[0] + table.waiterStopOffset[0],
    0,
    table.position[2] + table.waiterStopOffset[2],
  ];
  const aisleX = Math.max(-3.6, dest[0] - 0.35);
  const midAisle: Vec3Tuple = [aisleX, 0, -1.7];

  const t = Math.max(0, Math.min(1, progress01));
  if (t < 0.35) {
    return lerpVec3(from, midAisle, t / 0.35);
  }
  return lerpVec3(midAisle, dest, (t - 0.35) / 0.65);
}
