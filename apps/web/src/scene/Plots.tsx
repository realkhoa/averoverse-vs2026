import { Instance, Instances } from '@react-three/drei';

const COLUMNS = 6;
const ROWS = 4;
const SPACING = 1.35;
const BED = 1.12;

const positions: Array<[number, number, number]> = [];

for (let row = 0; row < ROWS; row += 1) {
  for (let column = 0; column < COLUMNS; column += 1) {
    const x = (column - (COLUMNS - 1) / 2) * SPACING;
    const z = (row - (ROWS - 1) / 2) * SPACING;
    positions.push([x, 0.07, z]);
  }
}

/**
 * Empty plots.
 *
 * One instanced mesh for every bed: 24 draws would be wasteful, and an idle
 * garden only grows in entity count. The same primitive will carry crops later,
 * so the instancing decision is made once, here, instead of after profiling.
 */
export function Plots() {
  return (
    <>
      <Instances limit={positions.length} castShadow receiveShadow>
        <boxGeometry args={[BED, 0.14, BED]} />
        <meshStandardMaterial color="#4a3325" roughness={1} metalness={0} />
        {positions.map((position) => (
          <Instance key={`plot-${position.join(':')}`} position={position} />
        ))}
      </Instances>

      {/* Furrow lines: communicates "soil bed" without any texture download. */}
      <Instances limit={positions.length} receiveShadow>
        <boxGeometry args={[BED * 0.92, 0.02, 0.07]} />
        <meshStandardMaterial color="#38261a" roughness={1} />
        {positions.map(([x, y, z]) => (
          <Instance key={`furrow-${x}:${z}`} position={[x, y + 0.08, z]} />
        ))}
      </Instances>
    </>
  );
}
