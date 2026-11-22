export interface CottageProps {
  position: [number, number, number];
  rotationY?: number;
  variant?: 'cottage' | 'stall';
}

/**
 * Placeholder buildings.
 *
 * A four-sided cone is a surprisingly convincing pitched roof, and two of them
 * cost nothing compared to a GLTF download. Real models arrive with the art
 * pass and will live in R2; the transform contract stays identical: position,
 * rotation, a footprint the plots can be laid out around.
 */
export function Cottage({ position, rotationY = 0, variant = 'cottage' }: CottageProps) {
  const isStall = variant === 'stall';
  const wallColor = isStall ? '#7a5a35' : '#8a7355';
  const roofColor = isStall ? '#8d3f2f' : '#5a4230';
  const wallHeight = isStall ? 1.35 : 1.8;
  const roofRadius = isStall ? 1.75 : 1.85;
  const roofHeight = isStall ? 0.95 : 1.2;

  return (
    <group position={position} rotation-y={rotationY}>
      <mesh position={[0, wallHeight / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.4, wallHeight, 1.9]} />
        <meshStandardMaterial color={wallColor} roughness={0.85} />
      </mesh>

      {/* Pitched roof: square pyramid, rotated to line up with the walls. */}
      <mesh
        position={[0, wallHeight + roofHeight / 2 - 0.02, 0]}
        rotation-y={Math.PI / 4}
        castShadow
      >
        <coneGeometry args={[roofRadius, roofHeight, 4]} />
        <meshStandardMaterial color={roofColor} roughness={0.8} flatShading />
      </mesh>

      {isStall ? (
        <>
          {/* Counter + awning: reads as "restaurant" without any signage. */}
          <mesh position={[0, 0.72, 1.05]} castShadow>
            <boxGeometry args={[2.6, 0.14, 0.7]} />
            <meshStandardMaterial color="#c9863f" roughness={0.7} />
          </mesh>
          <mesh position={[0, 1.62, 1.0]} rotation-x={-0.32} castShadow>
            <boxGeometry args={[2.7, 0.07, 0.95]} />
            <meshStandardMaterial color="#d9a35a" roughness={0.65} />
          </mesh>
          <mesh position={[0, 1.05, 1.03]} castShadow>
            <boxGeometry args={[0.7, 0.5, 0.08]} />
            <meshStandardMaterial
              color="#f6c66a"
              emissive="#f6a93f"
              emissiveIntensity={0.7}
              roughness={0.5}
            />
          </mesh>
        </>
      ) : (
        <>
          <mesh position={[0, 0.55, 0.96]}>
            <boxGeometry args={[0.52, 0.85, 0.06]} />
            <meshStandardMaterial color="#5c4630" roughness={0.85} />
          </mesh>
          <mesh position={[0.72, 1.2, 0.96]}>
            <boxGeometry args={[0.5, 0.5, 0.06]} />
            <meshStandardMaterial
              color="#f6c66a"
              emissive="#f6a93f"
              emissiveIntensity={0.85}
              roughness={0.4}
            />
          </mesh>
          <mesh position={[-0.72, 1.2, 0.96]}>
            <boxGeometry args={[0.5, 0.5, 0.06]} />
            <meshStandardMaterial
              color="#f6c66a"
              emissive="#f6a93f"
              emissiveIntensity={0.55}
              roughness={0.4}
            />
          </mesh>
        </>
      )}
    </group>
  );
}
