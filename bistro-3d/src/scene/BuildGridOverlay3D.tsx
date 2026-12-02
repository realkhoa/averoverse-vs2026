import { Line } from '@react-three/drei';
import { getRestaurantState } from '@averoverse-restaurant';
import {
  BISTRO_GRID_HEIGHT,
  BISTRO_GRID_WIDTH,
  BUILD_ASSET_BY_ID,
  getRotatedFootprint,
  gridToWorldCenter,
  validateBistroLayout,
  worldToGrid,
} from '@averoverse-spatial';
import { useMemo } from 'react';
import { useBistroStore } from '../store/useBistroStore';

/**
 * @file bistro-3d/src/scene/BuildGridOverlay3D.tsx
 * @brief Interactive 14x11 3D placement grid, collider visualizer, and ghost preview during Unified Build Mode.
 */

export function BuildGridOverlay3D() {
  const buildMode = useBistroStore((s) => s.buildMode);
  const draftLayout = useBistroStore((s) => s.draftLayout);
  const selectedBuildTarget = useBistroStore((s) => s.selectedBuildTarget);
  const buildRotation = useBistroStore((s) => s.buildRotation);
  const hoverGridCell = useBistroStore((s) => s.hoverGridCell);
  const setHoverGridCell = useBistroStore((s) => s.setHoverGridCell);
  const placeOrMoveAtCell = useBistroStore((s) => s.placeOrMoveAtCell);
  const activeGarden = useBistroStore((s) => s.gardenState);

  const restaurant = useMemo(
    () => getRestaurantState(activeGarden.restaurant),
    [activeGarden.restaurant],
  );

  const validation = useMemo(() => {
    if (!draftLayout) return null;
    return validateBistroLayout(draftLayout);
  }, [draftLayout, restaurant.tableCount]);

  const gridLines = useMemo(() => {
    const lines: Array<[number, number, number][]> = [];
    for (let gx = 0; gx <= BISTRO_GRID_WIDTH; gx++) {
      const wx = gx - BISTRO_GRID_WIDTH / 2;
      lines.push([
        [wx, 0.025, -BISTRO_GRID_HEIGHT / 2],
        [wx, 0.025, BISTRO_GRID_HEIGHT / 2],
      ]);
    }
    for (let gz = 0; gz <= BISTRO_GRID_HEIGHT; gz++) {
      const wz = gz - BISTRO_GRID_HEIGHT / 2;
      lines.push([
        [-BISTRO_GRID_WIDTH / 2, 0.025, wz],
        [BISTRO_GRID_WIDTH / 2, 0.025, wz],
      ]);
    }
    return lines;
  }, []);

  if (!buildMode || !draftLayout || !validation) return null;

  let ghostFootprint = { w: 1, d: 1 };
  let isWalkableAsset = false;
  let movingUid: string | null = null;

  if (selectedBuildTarget?.kind === 'new_asset') {
    const sp = BUILD_ASSET_BY_ID[selectedBuildTarget.assetId];
    if (sp) {
      ghostFootprint = getRotatedFootprint(sp.width, sp.depth, buildRotation);
      isWalkableAsset = sp.walkable;
    }
  } else if (selectedBuildTarget?.kind === 'placed_item') {
    movingUid = selectedBuildTarget.uid;
    const placed = draftLayout.items.find((x) => x.uid === movingUid);
    const sp = placed ? BUILD_ASSET_BY_ID[placed.assetId] : null;
    if (sp) {
      ghostFootprint = getRotatedFootprint(sp.width, sp.depth, buildRotation);
      isWalkableAsset = sp.walkable;
    }
  }

  let ghostWorld: { x: number; z: number } | null = null;
  let ghostValid = true;
  if (hoverGridCell && selectedBuildTarget) {
    const px = Math.min(BISTRO_GRID_WIDTH - ghostFootprint.w, hoverGridCell.gx);
    const pz = Math.min(BISTRO_GRID_HEIGHT - ghostFootprint.d, hoverGridCell.gz);
    ghostWorld = gridToWorldCenter(px, pz, ghostFootprint.w, ghostFootprint.d);
    if (!isWalkableAsset) {
      for (let dz = 0; dz < ghostFootprint.d; dz++) {
        for (let dx = 0; dx < ghostFootprint.w; dx++) {
          const cell = validation.grid.cells[pz + dz]?.[px + dx];
          const occ = validation.grid.occupantIds[pz + dz]?.[px + dx];
          if (cell === 'SOLID' && (!movingUid || !occ?.endsWith(movingUid))) {
            ghostValid = false;
          }
        }
      }
    }
  }

  return (
    <group>
      {/* 14x11 Grid Lines */}
      {gridLines.map((pts, idx) => (
        <Line key={idx} points={pts} color="#fde68a" opacity={0.28} transparent lineWidth={1} />
      ))}

      {/* Solid Collider Cells */}
      {validation.grid.cells.map((row, gz) =>
        row.map((cell, gx) => {
          if (cell !== 'SOLID') return null;
          const wc = gridToWorldCenter(gx, gz, 1, 1);
          return (
            <mesh key={`${gx}-${gz}`} position={[wc.x, 0.02, wc.z]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[0.9, 0.9]} />
              <meshBasicMaterial color="#ef4444" transparent opacity={0.18} />
            </mesh>
          );
        }),
      )}

      {/* Ghost Preview */}
      {ghostWorld && selectedBuildTarget && (
        <mesh position={[ghostWorld.x, 0.14, ghostWorld.z]}>
          <boxGeometry args={[ghostFootprint.w * 0.94, 0.24, ghostFootprint.d * 0.94]} />
          <meshStandardMaterial
            color={ghostValid ? '#22c55e' : '#ef4444'}
            transparent
            opacity={0.55}
          />
        </mesh>
      )}

      {/* Invisible Raycast Floor Plane for Hover & Placement */}
      <mesh
        position={[0, 0.03, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={(e) => {
          e.stopPropagation();
          const cell = worldToGrid(e.point.x, e.point.z);
          setHoverGridCell(cell);
        }}
        onPointerOut={() => setHoverGridCell(null)}
        onClick={(e) => {
          if (!selectedBuildTarget) return;
          e.stopPropagation();
          const cell = worldToGrid(e.point.x, e.point.z);
          placeOrMoveAtCell(cell.gx, cell.gz);
        }}
      >
        <planeGeometry args={[BISTRO_GRID_WIDTH, BISTRO_GRID_HEIGHT]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>
    </group>
  );
}
