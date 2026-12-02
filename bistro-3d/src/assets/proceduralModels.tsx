import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import type { DishVisualSpec } from './dishGroups';
import type { CustomerAssetId, DecorAssetId } from './assetManifest';

/**
 * @file bistro-3d/src/assets/proceduralModels.tsx
 * @brief Stylized Isometric Cozy Low-Poly procedural fallback meshes (pivot at bottom-center 0,0,0).
 */

export function ProceduralDiningTable({
  hasFlower,
  flowerColor = '#f472b6',
  highlighted = false,
  variant = 'wood',
}: {
  hasFlower?: boolean;
  flowerColor?: string;
  highlighted?: boolean;
  variant?: 'wood' | 'marble' | 'booth';
}) {
  const topColor = highlighted
    ? '#f59e0b'
    : variant === 'marble'
      ? '#f1f5f9'
      : variant === 'booth'
        ? '#7c2d12'
        : '#b46936';
  const chairColor =
    variant === 'marble' ? '#0f766e' : variant === 'booth' ? '#991b1b' : '#d97706';
  return (
    <group>
      {/* Table Top */}
      <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.15, 0.08, 0.92]} />
        <meshStandardMaterial
          color={topColor}
          roughness={variant === 'marble' ? 0.28 : 0.65}
        />
      </mesh>
      {/* Table Cloth Runner */}
      <mesh position={[0, 0.765, 0]} receiveShadow>
        <boxGeometry args={[0.42, 0.015, 0.94]} />
        <meshStandardMaterial color={variant === 'booth' ? '#f59e0b' : '#fef3c7'} roughness={0.85} />
      </mesh>
      {/* 4 Legs */}
      {[
        [-0.46, 0.34, -0.35],
        [0.46, 0.34, -0.35],
        [-0.46, 0.34, 0.35],
        [0.46, 0.34, 0.35],
      ].map((pos, i) => (
        <mesh key={i} position={pos as [number, number, number]} castShadow>
          <boxGeometry args={[0.08, 0.68, 0.08]} />
          <meshStandardMaterial color={variant === 'marble' ? '#334155' : '#78350f'} roughness={0.75} />
        </mesh>
      ))}
      {/* Customer Chair (+Z) */}
      <group position={[0, 0, 0.68]}>
        <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
          <boxGeometry args={[variant === 'booth' ? 0.78 : 0.48, 0.08, 0.44]} />
          <meshStandardMaterial color={chairColor} roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.68, 0.19]} castShadow>
          <boxGeometry args={[variant === 'booth' ? 0.78 : 0.48, 0.56, 0.08]} />
          <meshStandardMaterial color={chairColor} roughness={0.7} />
        </mesh>
        {[
          [-0.18, 0.2, -0.16],
          [0.18, 0.2, -0.16],
          [-0.18, 0.2, 0.16],
          [0.18, 0.2, 0.16],
        ].map((pos, i) => (
          <mesh key={i} position={pos as [number, number, number]} castShadow>
            <boxGeometry args={[0.05, 0.4, 0.05]} />
            <meshStandardMaterial color="#78350f" roughness={0.75} />
          </mesh>
        ))}
      </group>
      {/* Opposite Chair (-Z) */}
      <group position={[0, 0, -0.68]} rotation={[0, Math.PI, 0]}>
        <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
          <boxGeometry args={[variant === 'booth' ? 0.78 : 0.48, 0.08, 0.44]} />
          <meshStandardMaterial color={chairColor} roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.68, 0.19]} castShadow>
          <boxGeometry args={[variant === 'booth' ? 0.78 : 0.48, 0.56, 0.08]} />
          <meshStandardMaterial color={chairColor} roughness={0.7} />
        </mesh>
      </group>
      {/* Flower Backyard Vase Buff */}
      {hasFlower && <ProceduralFlowerVase position={[0.32, 0.77, -0.18]} flowerColor={flowerColor} />}
    </group>
  );
}

export function ProceduralFlowerVase({
  position = [0, 0, 0],
  flowerColor = '#f472b6',
}: {
  position?: [number, number, number];
  flowerColor?: string;
}) {
  return (
    <group position={position}>
      <mesh position={[0, 0.08, 0]} castShadow>
        <cylinderGeometry args={[0.055, 0.075, 0.16, 8]} />
        <meshStandardMaterial color="#e0f2fe" roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.015, 0.015, 0.14, 6]} />
        <meshStandardMaterial color="#22c55e" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.27, 0]} castShadow>
        <dodecahedronGeometry args={[0.075, 0]} />
        <meshStandardMaterial
          color={flowerColor}
          emissive={flowerColor}
          emissiveIntensity={0.25}
          roughness={0.5}
        />
      </mesh>
    </group>
  );
}

const STEAM_PUFFS = [
  { x: -0.45, z: 0.02, phase: 0.0, speed: 0.85, baseScale: 0.11 },
  { x: -0.15, z: -0.04, phase: 0.35, speed: 0.95, baseScale: 0.095 },
  { x: 0.18, z: 0.03, phase: 0.68, speed: 0.8, baseScale: 0.11 },
  { x: 0.45, z: -0.02, phase: 0.9, speed: 1.0, baseScale: 0.09 },
];

function CookingSteamEffect() {
  const puffRefs = useRef<(THREE.Mesh | null)[]>([]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    for (let i = 0; i < STEAM_PUFFS.length; i++) {
      const m = puffRefs.current[i];
      if (!m) continue;
      const cfg = STEAM_PUFFS[i];
      const life = (t * cfg.speed + cfg.phase) % 1;
      m.position.set(
        cfg.x + Math.sin(t * 2.4 + i * 1.7) * 0.08,
        1.26 + life * 0.85,
        cfg.z + Math.cos(t * 2.1 + i) * 0.06,
      );
      const s = cfg.baseScale * (0.65 + life * 0.95) * (1 - life * 0.45);
      m.scale.setScalar(Math.max(0.01, s / cfg.baseScale));
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.opacity = Math.sin(life * Math.PI) * 0.58;
    }
  });

  return (
    <group>
      {STEAM_PUFFS.map((cfg, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            puffRefs.current[idx] = el;
          }}
          position={[cfg.x, 1.3, cfg.z]}
        >
          <dodecahedronGeometry args={[cfg.baseScale, 0]} />
          <meshStandardMaterial
            color="#f8fafc"
            emissive="#fef3c7"
            emissiveIntensity={0.25}
            transparent
            opacity={0.45}
            depthWrite={false}
            roughness={0.9}
          />
        </mesh>
      ))}
    </group>
  );
}

const BAR_SPARKLES = [
  { x: -0.62, z: 0.08, phase: 0.0, color: '#38bdf8' },
  { x: -0.42, z: -0.04, phase: 0.42, color: '#facc15' },
  { x: -0.78, z: -0.05, phase: 0.78, color: '#67e8f9' },
];

function DrinkBarSparkleEffect() {
  const sparkRefs = useRef<(THREE.Mesh | null)[]>([]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    for (let i = 0; i < BAR_SPARKLES.length; i++) {
      const m = sparkRefs.current[i];
      if (!m) continue;
      const cfg = BAR_SPARKLES[i];
      const life = (t * 1.15 + cfg.phase) % 1;
      m.position.set(
        cfg.x + Math.sin(t * 3.2 + i * 2.1) * 0.09,
        1.52 + life * 0.52,
        cfg.z + Math.cos(t * 2.7 + i) * 0.08,
      );
      m.rotation.y = t * 2.8 + i;
      m.rotation.x = t * 1.9;
      const scale = Math.max(0.05, Math.sin(life * Math.PI));
      m.scale.setScalar(scale);
    }
  });

  return (
    <group>
      {BAR_SPARKLES.map((cfg, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            sparkRefs.current[idx] = el;
          }}
          position={[cfg.x, 1.56, cfg.z]}
        >
          <octahedronGeometry args={[0.055, 0]} />
          <meshStandardMaterial
            color={cfg.color}
            emissive={cfg.color}
            emissiveIntensity={1.1}
            roughness={0.2}
          />
        </mesh>
      ))}
    </group>
  );
}

export function ProceduralStove({ tier, cooking }: { tier: number; cooking: boolean }) {
  const counterColor = tier === 1 ? '#e2e8f0' : tier === 2 ? '#94a3b8' : '#334155';
  const trimColor = tier === 3 ? '#f59e0b' : tier === 2 ? '#cbd5e1' : '#64748b';
  const burnerCount = tier >= 3 ? 4 : tier === 2 ? 3 : 2;
  const startX = -((burnerCount - 1) * 0.65) / 2;

  return (
    <group>
      {/* Main Stove Counter */}
      <mesh position={[0, 0.46, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.2, 0.92, 1.2]} />
        <meshStandardMaterial color={counterColor} roughness={0.45} metalness={tier >= 2 ? 0.45 : 0.1} />
      </mesh>
      {/* Top Countertop */}
      <mesh position={[0, 0.95, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.3, 0.08, 1.28]} />
        <meshStandardMaterial color={tier === 3 ? '#1e293b' : trimColor} roughness={0.3} metalness={0.3} />
      </mesh>
      {/* Burners & Pots */}
      {Array.from({ length: burnerCount }, (_, idx) => {
        const bx = startX + idx * 0.65;
        return (
          <group key={idx} position={[bx, 1.0, 0]}>
            <mesh>
              <cylinderGeometry args={[0.22, 0.24, 0.04, 12]} />
              <meshStandardMaterial
                color="#1f2937"
                emissive={cooking ? '#f97316' : '#000000'}
                emissiveIntensity={cooking ? 0.9 : 0}
              />
            </mesh>
            {/* Cooking Pot */}
            <mesh position={[0, 0.13, 0]} castShadow>
              <cylinderGeometry args={[0.18, 0.16, 0.22, 10]} />
              <meshStandardMaterial color={tier === 3 ? '#f59e0b' : '#cbd5e1'} metalness={0.6} roughness={0.25} />
            </mesh>
          </group>
        );
      })}
      {/* Simmering Steam Puffs */}
      {cooking && <CookingSteamEffect />}
      {/* Range Hood for Tier 2+ */}
      {tier >= 2 && (
        <group position={[0, 2.15, -0.1]}>
          <mesh castShadow>
            <boxGeometry args={[3.0, 0.26, 1.0]} />
            <meshStandardMaterial color={tier === 3 ? '#d97706' : '#94a3b8'} metalness={0.55} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.45, 0]} castShadow>
            <boxGeometry args={[0.85, 0.7, 0.55]} />
            <meshStandardMaterial color={tier === 3 ? '#b45309' : '#64748b'} metalness={0.5} roughness={0.35} />
          </mesh>
        </group>
      )}
    </group>
  );
}

export function ProceduralDrinkBar({ tier, mixing }: { tier: number; mixing: boolean }) {
  const baseColor = tier === 1 ? '#d97706' : tier === 2 ? '#0f766e' : '#312e81';
  const topColor = tier === 3 ? '#fef3c7' : '#fde68a';
  return (
    <group>
      <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.8, 1.04, 1.1]} />
        <meshStandardMaterial color={baseColor} roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.08, 0.04]} castShadow receiveShadow>
        <boxGeometry args={[2.95, 0.1, 1.22]} />
        <meshStandardMaterial color={topColor} roughness={0.35} />
      </mesh>
      {/* Drink Mixer / Espresso Machine */}
      <mesh position={[-0.6, 1.32, -0.1]} castShadow>
        <boxGeometry args={[0.55, 0.4, 0.42]} />
        <meshStandardMaterial
          color={tier === 3 ? '#f59e0b' : '#e2e8f0'}
          metalness={0.5}
          roughness={0.25}
          emissive={mixing ? '#38bdf8' : '#000000'}
          emissiveIntensity={mixing ? 0.35 : 0}
        />
      </mesh>
      {/* Drink Bar Fizz Sparkles */}
      {mixing && <DrinkBarSparkleEffect />}
      {/* Colorful Syrup / Wine Bottles */}
      {['#ef4444', '#22c55e', '#f59e0b', '#a855f7'].slice(0, tier + 1).map((col, i) => (
        <mesh key={i} position={[0.25 + i * 0.28, 1.29, -0.15]} castShadow>
          <cylinderGeometry args={[0.06, 0.08, 0.34, 8]} />
          <meshStandardMaterial color={col} roughness={0.2} />
        </mesh>
      ))}
    </group>
  );
}

export function ProceduralFridge({
  capacityKg,
  alertRed,
}: {
  capacityKg: number;
  alertRed: boolean;
}) {
  const width = capacityKg >= 220 ? 1.8 : capacityKg >= 140 ? 1.5 : 1.2;
  const height = capacityKg >= 220 ? 2.35 : capacityKg >= 140 ? 2.15 : 1.95;
  const bodyColor = capacityKg >= 220 ? '#38bdf8' : capacityKg >= 140 ? '#cbd5e1' : '#f1f5f9';

  return (
    <group>
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, height, 1.05]} />
        <meshStandardMaterial color={bodyColor} roughness={0.3} metalness={0.25} />
      </mesh>
      {/* Door seam & handle */}
      <mesh position={[0.18, height * 0.56, 0.55]}>
        <boxGeometry args={[0.05, 0.45, 0.06]} />
        <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.2} />
      </mesh>
      {/* Status LED bar */}
      <mesh position={[0, height - 0.14, 0.54]}>
        <boxGeometry args={[width * 0.65, 0.07, 0.03]} />
        <meshStandardMaterial
          color={alertRed ? '#ef4444' : '#22c55e'}
          emissive={alertRed ? '#ef4444' : '#22c55e'}
          emissiveIntensity={1.1}
        />
      </mesh>
    </group>
  );
}

export function ProceduralShippingBin({ hasCookableItems }: { hasCookableItems: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.96, 0.72, 0.8]} />
        <meshStandardMaterial color="#92400e" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.75, 0]} rotation={[0.08, 0, 0]} castShadow>
        <boxGeometry args={[1.04, 0.08, 0.86]} />
        <meshStandardMaterial
          color="#b45309"
          emissive={hasCookableItems ? '#22c55e' : '#000000'}
          emissiveIntensity={hasCookableItems ? 0.5 : 0}
          roughness={0.7}
        />
      </mesh>
      {hasCookableItems && (
        <mesh position={[0, 0.92, 0]}>
          <octahedronGeometry args={[0.13, 0]} />
          <meshStandardMaterial color="#4ade80" emissive="#22c55e" emissiveIntensity={1.0} />
        </mesh>
      )}
    </group>
  );
}

export function ProceduralRegisterDesk({ brass = false }: { brass?: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.45, 0.96, 0.82]} />
        <meshStandardMaterial color={brass ? '#334155' : '#78350f'} roughness={brass ? 0.45 : 0.7} metalness={brass ? 0.3 : 0} />
      </mesh>
      <mesh position={[0, 0.99, 0]} castShadow>
        <boxGeometry args={[1.54, 0.07, 0.9]} />
        <meshStandardMaterial color={brass ? '#f59e0b' : '#fde68a'} metalness={brass ? 0.55 : 0} roughness={0.35} />
      </mesh>
      {/* Cash register terminal */}
      <mesh position={[0, 1.18, 0]} castShadow>
        <boxGeometry args={[0.45, 0.32, 0.32]} />
        <meshStandardMaterial color={brass ? '#d97706' : '#1e293b'} metalness={brass ? 0.5 : 0.2} roughness={0.4} />
      </mesh>
      <mesh position={[0, 1.24, 0.17]}>
        <planeGeometry args={[0.34, 0.18]} />
        <meshStandardMaterial color="#22c55e" emissive="#16a34a" emissiveIntensity={0.8} />
      </mesh>
    </group>
  );
}

export function ProceduralStaffAvatar({
  role,
  rarity,
  unpaid,
}: {
  role: 'chef' | 'waiter';
  rarity: 'N' | 'R' | 'SR' | 'SSR';
  unpaid: boolean;
}) {
  const rarityAura =
    rarity === 'SSR'
      ? '#facc15'
      : rarity === 'SR'
        ? '#c084fc'
        : rarity === 'R'
          ? '#38bdf8'
          : '#94a3b8';
  const outfitColor = unpaid
    ? '#64748b'
    : role === 'chef'
      ? '#f8fafc'
      : rarity === 'SSR'
        ? '#7c2d12'
        : '#0f172a';
  const apronColor = unpaid
    ? '#475569'
    : role === 'chef'
      ? rarity === 'SSR'
        ? '#f59e0b'
        : '#ea580c'
      : '#e2e8f0';

  return (
    <group>
      {/* Rarity Floor Ring */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.28, 0.36, 18]} />
        <meshStandardMaterial
          color={rarityAura}
          emissive={rarityAura}
          emissiveIntensity={rarity === 'SSR' ? 0.9 : 0.45}
        />
      </mesh>
      {/* Legs */}
      <mesh position={[-0.1, 0.22, 0]} castShadow>
        <capsuleGeometry args={[0.065, 0.24, 4, 8]} />
        <meshStandardMaterial color="#1e293b" roughness={0.8} />
      </mesh>
      <mesh position={[0.1, 0.22, 0]} castShadow>
        <capsuleGeometry args={[0.065, 0.24, 4, 8]} />
        <meshStandardMaterial color="#1e293b" roughness={0.8} />
      </mesh>
      {/* Torso */}
      <mesh position={[0, 0.68, 0]} castShadow>
        <capsuleGeometry args={[0.2, 0.32, 6, 10]} />
        <meshStandardMaterial color={outfitColor} roughness={0.65} />
      </mesh>
      {/* Apron */}
      <mesh position={[0, 0.64, 0.16]} castShadow>
        <boxGeometry args={[0.28, 0.42, 0.08]} />
        <meshStandardMaterial color={apronColor} roughness={0.7} />
      </mesh>
      {/* Head */}
      <mesh position={[0, 1.12, 0]} castShadow>
        <sphereGeometry args={[0.19, 12, 12]} />
        <meshStandardMaterial color="#fed7aa" roughness={0.6} />
      </mesh>
      {/* Chef Toque or Waiter Cap */}
      {role === 'chef' ? (
        <group position={[0, 1.32, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.15, 0.15, 0.12, 10]} />
            <meshStandardMaterial color="#ffffff" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.11, 0]} castShadow>
            <sphereGeometry args={[0.17, 10, 8]} />
            <meshStandardMaterial color="#ffffff" roughness={0.5} />
          </mesh>
        </group>
      ) : (
        <mesh position={[0, 1.28, 0.02]} castShadow>
          <cylinderGeometry args={[0.17, 0.19, 0.08, 12]} />
          <meshStandardMaterial color={rarity === 'SSR' ? '#facc15' : '#334155'} roughness={0.45} />
        </mesh>
      )}
    </group>
  );
}

export function ProceduralCustomerAvatar({
  archetype,
  seated = true,
}: {
  archetype: CustomerAssetId;
  seated?: boolean;
}) {
  const shirtColor =
    archetype === 'customer_critic'
      ? '#7e22ce'
      : archetype === 'customer_tourist'
        ? '#0ea5e9'
        : '#f97316';
  const hatColor = archetype === 'customer_tourist' ? '#fde047' : '#292524';

  if (!seated) {
    return (
      <group>
        {/* Standing / Walking Legs */}
        <mesh position={[-0.09, 0.22, 0]} castShadow>
          <capsuleGeometry args={[0.06, 0.24, 4, 8]} />
          <meshStandardMaterial color="#334155" roughness={0.8} />
        </mesh>
        <mesh position={[0.09, 0.22, 0]} castShadow>
          <capsuleGeometry args={[0.06, 0.24, 4, 8]} />
          <meshStandardMaterial color="#334155" roughness={0.8} />
        </mesh>
        {/* Torso */}
        <mesh position={[0, 0.66, 0]} castShadow>
          <capsuleGeometry args={[0.17, 0.28, 6, 10]} />
          <meshStandardMaterial color={shirtColor} roughness={0.7} />
        </mesh>
        {/* Head */}
        <mesh position={[0, 1.06, 0]} castShadow>
          <sphereGeometry args={[0.17, 12, 12]} />
          <meshStandardMaterial color="#fdba74" roughness={0.6} />
        </mesh>
        {/* Hair / Hat */}
        <mesh position={[0, 1.15, 0]} castShadow>
          <sphereGeometry args={[0.175, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
          <meshStandardMaterial color={hatColor} roughness={0.75} />
        </mesh>
      </group>
    );
  }

  return (
    <group>
      {/* Seated Lower Body */}
      <mesh position={[0, 0.46, 0.04]} castShadow>
        <boxGeometry args={[0.32, 0.24, 0.34]} />
        <meshStandardMaterial color="#334155" roughness={0.8} />
      </mesh>
      {/* Torso */}
      <mesh position={[0, 0.78, 0.1]} castShadow>
        <capsuleGeometry args={[0.17, 0.26, 6, 10]} />
        <meshStandardMaterial color={shirtColor} roughness={0.7} />
      </mesh>
      {/* Head */}
      <mesh position={[0, 1.15, 0.1]} castShadow>
        <sphereGeometry args={[0.17, 12, 12]} />
        <meshStandardMaterial color="#fdba74" roughness={0.6} />
      </mesh>
      {/* Hair / Hat */}
      <mesh position={[0, 1.24, 0.1]} castShadow>
        <sphereGeometry args={[0.175, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
        <meshStandardMaterial color={hatColor} roughness={0.75} />
      </mesh>
    </group>
  );
}

export function ProceduralDishMesh({ spec }: { spec: DishVisualSpec }) {
  const { archetype, primaryColor, accentColor } = spec;

  if (
    archetype === 'dish_tea_juice' ||
    archetype === 'dish_smoothie_boba' ||
    archetype === 'dish_wine_dessert'
  ) {
    const isStem = archetype === 'dish_wine_dessert';
    return (
      <group>
        {isStem && (
          <mesh position={[0, 0.04, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.055, 0.08, 8]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.2} />
          </mesh>
        )}
        <mesh position={[0, isStem ? 0.14 : 0.1, 0]} castShadow>
          <cylinderGeometry args={[0.065, 0.05, 0.18, 10]} />
          <meshStandardMaterial color={primaryColor} roughness={0.25} />
        </mesh>
        <mesh position={[0.03, isStem ? 0.24 : 0.21, 0]} rotation={[0, 0, -0.25]}>
          <cylinderGeometry args={[0.008, 0.008, 0.1, 6]} />
          <meshStandardMaterial color={accentColor} />
        </mesh>
      </group>
    );
  }

  if (archetype === 'dish_soup_bowl' || archetype === 'dish_salad') {
    return (
      <group>
        <mesh position={[0, 0.06, 0]} castShadow>
          <cylinderGeometry args={[0.15, 0.09, 0.11, 12]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.105, 0]}>
          <cylinderGeometry args={[0.135, 0.135, 0.025, 12]} />
          <meshStandardMaterial color={primaryColor} roughness={0.4} />
        </mesh>
        <mesh position={[0.02, 0.125, -0.02]}>
          <sphereGeometry args={[0.045, 8, 8]} />
          <meshStandardMaterial color={accentColor} roughness={0.6} />
        </mesh>
      </group>
    );
  }

  if (archetype === 'dish_platter') {
    return (
      <group>
        <mesh position={[0, 0.025, 0]} castShadow>
          <boxGeometry args={[0.34, 0.04, 0.22]} />
          <meshStandardMaterial color="#92400e" roughness={0.7} />
        </mesh>
        {[-0.08, 0, 0.08].map((ox, i) => (
          <mesh key={i} position={[ox, 0.065, 0]} castShadow>
            <boxGeometry args={[0.06, 0.05, 0.11]} />
            <meshStandardMaterial color={i === 1 ? accentColor : primaryColor} roughness={0.5} />
          </mesh>
        ))}
      </group>
    );
  }

  // Default plate (rice_grill, seafood, pasta, bakery_pizza)
  return (
    <group>
      <mesh position={[0, 0.02, 0]} castShadow>
        <cylinderGeometry args={[0.18, 0.14, 0.035, 14]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.25} />
      </mesh>
      <mesh position={[0, 0.055, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.13, 0.04, 10]} />
        <meshStandardMaterial color={primaryColor} roughness={0.55} />
      </mesh>
      <mesh position={[0.04, 0.085, 0.02]}>
        <dodecahedronGeometry args={[0.04, 0]} />
        <meshStandardMaterial color={accentColor} roughness={0.6} />
      </mesh>
    </group>
  );
}

export function ProceduralPassCounter({ brass = false }: { brass?: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.9, 0.9, 0.72]} />
        <meshStandardMaterial color={brass ? '#334155' : '#78350f'} roughness={brass ? 0.45 : 0.72} metalness={brass ? 0.35 : 0} />
      </mesh>
      <mesh position={[0, 0.93, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.98, 0.08, 0.82]} />
        <meshStandardMaterial color={brass ? '#f59e0b' : '#fde68a'} metalness={brass ? 0.6 : 0} roughness={0.35} />
      </mesh>
      {/* Service bell */}
      <mesh position={[0.68, 1.0, 0.14]} castShadow>
        <sphereGeometry args={[0.06, 10, 8]} />
        <meshStandardMaterial color="#f59e0b" metalness={0.7} roughness={0.25} />
      </mesh>
      {/* Warm food heat-lamp rail */}
      <mesh position={[-0.3, 1.38, 0]}>
        <boxGeometry args={[1.1, 0.06, 0.14]} />
        <meshStandardMaterial color="#b45309" metalness={0.55} roughness={0.35} />
      </mesh>
      {brass && (
        <mesh position={[-0.3, 1.28, 0]}>
          <boxGeometry args={[0.9, 0.04, 0.1]} />
          <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.0} />
        </mesh>
      )}
      <mesh position={[-0.65, 1.15, -0.26]}>
        <cylinderGeometry args={[0.025, 0.025, 0.48, 8]} />
        <meshStandardMaterial color="#475569" metalness={0.5} />
      </mesh>
      <mesh position={[0.05, 1.15, -0.26]}>
        <cylinderGeometry args={[0.025, 0.025, 0.48, 8]} />
        <meshStandardMaterial color="#475569" metalness={0.5} />
      </mesh>
    </group>
  );
}

export function ProceduralDecorMesh({ assetId }: { assetId: DecorAssetId }) {
  switch (assetId) {
    case 'decor_kitchen_wall':
      return (
        <group>
          <mesh position={[0, 0.65, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.94, 1.3, 0.22]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.75} />
          </mesh>
          <mesh position={[0, 1.33, 0]} castShadow>
            <boxGeometry args={[0.98, 0.08, 0.28]} />
            <meshStandardMaterial color="#78350f" roughness={0.65} />
          </mesh>
        </group>
      );
    case 'decor_prep_island':
      return (
        <group>
          <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.86, 0.88, 0.82]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.45} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.9, 0]} castShadow>
            <boxGeometry args={[0.92, 0.06, 0.88]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.6} roughness={0.25} />
          </mesh>
          <mesh position={[-0.14, 0.96, 0.04]} castShadow>
            <boxGeometry args={[0.38, 0.04, 0.28]} />
            <meshStandardMaterial color="#b45309" roughness={0.7} />
          </mesh>
        </group>
      );
    case 'decor_copper_pot_rack':
      return (
        <group>
          <mesh position={[0, 2.35, 0]} castShadow>
            <boxGeometry args={[0.88, 0.05, 0.6]} />
            <meshStandardMaterial color="#334155" metalness={0.6} />
          </mesh>
          {[-0.24, 0, 0.24].map((x, idx) => (
            <group key={idx} position={[x, 2.1, 0]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.11, 0.1, 0.14, 10]} />
                <meshStandardMaterial color="#d97706" metalness={0.7} roughness={0.25} />
              </mesh>
            </group>
          ))}
        </group>
      );
    case 'decor_spice_shelf':
      return (
        <group>
          <mesh position={[0, 0.7, -0.18]} castShadow>
            <boxGeometry args={[0.82, 1.4, 0.36]} />
            <meshStandardMaterial color="#78350f" roughness={0.75} />
          </mesh>
          {[0.45, 0.85, 1.2].map((y, row) =>
            [-0.22, 0, 0.22].map((x, col) => (
              <mesh key={`${row}-${col}`} position={[x, y, 0.02]} castShadow>
                <cylinderGeometry args={[0.05, 0.05, 0.14, 8]} />
                <meshStandardMaterial color={['#dc2626', '#16a34a', '#f59e0b'][(row + col) % 3]} />
              </mesh>
            )),
          )}
        </group>
      );
    case 'decor_dish_sink':
      return (
        <group>
          <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.88, 0.88, 0.78]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.5} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.9, 0]}>
            <boxGeometry args={[0.72, 0.05, 0.56]} />
            <meshStandardMaterial color="#38bdf8" roughness={0.2} />
          </mesh>
          <mesh position={[0, 1.08, -0.26]} castShadow>
            <cylinderGeometry args={[0.025, 0.03, 0.32, 8]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.2} />
          </mesh>
        </group>
      );
    case 'decor_range_hood':
      return (
        <group position={[0, 2.05, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.25, 0.48, 0.45, 4]} />
            <meshStandardMaterial color="#b45309" metalness={0.65} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.48, 0]}>
            <cylinderGeometry args={[0.16, 0.16, 0.55, 8]} />
            <meshStandardMaterial color="#475569" metalness={0.5} />
          </mesh>
        </group>
      );
    case 'decor_wine_barrel':
      return (
        <group>
          <mesh position={[0, 0.46, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.34, 0.3, 0.92, 12]} />
            <meshStandardMaterial color="#92400e" roughness={0.8} />
          </mesh>
          {[0.25, 0.68].map((y, idx) => (
            <mesh key={idx} position={[0, y, 0]}>
              <cylinderGeometry args={[0.35, 0.35, 0.06, 12]} />
              <meshStandardMaterial color="#334155" metalness={0.6} />
            </mesh>
          ))}
        </group>
      );
    case 'decor_knife_board':
      return (
        <group position={[0, 1.45, -0.35]}>
          <mesh castShadow>
            <boxGeometry args={[0.75, 0.1, 0.06]} />
            <meshStandardMaterial color="#1e293b" metalness={0.4} />
          </mesh>
          {[-0.2, 0, 0.2].map((x, idx) => (
            <mesh key={idx} position={[x, -0.14, 0.03]}>
              <boxGeometry args={[0.05, 0.22, 0.02]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.8} />
            </mesh>
          ))}
        </group>
      );
    case 'decor_espresso_cart':
      return (
        <group>
          <mesh position={[0, 0.42, 0]} castShadow>
            <boxGeometry args={[0.84, 0.84, 0.72]} />
            <meshStandardMaterial color="#78350f" roughness={0.7} />
          </mesh>
          <mesh position={[0, 1.04, 0]} castShadow>
            <boxGeometry args={[0.52, 0.38, 0.42]} />
            <meshStandardMaterial color="#dc2626" metalness={0.45} roughness={0.35} />
          </mesh>
        </group>
      );
    case 'decor_herb_box':
      return (
        <group>
          <mesh position={[0, 0.28, 0]} castShadow>
            <boxGeometry args={[0.78, 0.56, 0.66]} />
            <meshStandardMaterial color="#a16207" roughness={0.85} />
          </mesh>
          {[-0.18, 0.16].map((x, idx) => (
            <mesh key={idx} position={[x, 0.64, 0]} castShadow>
              <dodecahedronGeometry args={[0.18, 0]} />
              <meshStandardMaterial color={idx === 0 ? '#16a34a' : '#22c55e'} roughness={0.75} />
            </mesh>
          ))}
        </group>
      );
    case 'decor_chalkboard':
      return (
        <group position={[0, 1.35, -0.34]}>
          <mesh castShadow>
            <boxGeometry args={[0.76, 0.98, 0.06]} />
            <meshStandardMaterial color="#78350f" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0, 0.035]}>
            <boxGeometry args={[0.64, 0.84, 0.02]} />
            <meshStandardMaterial color="#14532d" roughness={0.85} />
          </mesh>
        </group>
      );
    case 'decor_olive_tree':
      return (
        <group>
          <mesh position={[0, 0.24, 0]} castShadow>
            <cylinderGeometry args={[0.26, 0.2, 0.48, 10]} />
            <meshStandardMaterial color="#c2410c" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.72, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.08, 0.55, 8]} />
            <meshStandardMaterial color="#78350f" roughness={0.9} />
          </mesh>
          <mesh position={[0, 1.25, 0]} castShadow>
            <dodecahedronGeometry args={[0.42, 1]} />
            <meshStandardMaterial color="#4d7c0f" roughness={0.75} />
          </mesh>
        </group>
      );
    case 'decor_bamboo_screen':
      return (
        <group>
          <mesh position={[0, 0.76, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.9, 1.52, 0.1]} />
            <meshStandardMaterial color="#a16207" roughness={0.75} />
          </mesh>
          {[-0.28, 0, 0.28].map((x, idx) => (
            <mesh key={idx} position={[x, 0.78, 0.06]} castShadow>
              <cylinderGeometry args={[0.04, 0.04, 1.44, 6]} />
              <meshStandardMaterial color="#84cc16" roughness={0.7} />
            </mesh>
          ))}
        </group>
      );
    case 'decor_lantern_cluster':
      return (
        <group position={[0, 2.2, 0]}>
          {[-0.18, 0.18].map((x, idx) => (
            <group key={idx} position={[x, idx === 0 ? 0.06 : -0.05, 0]}>
              <mesh>
                <sphereGeometry args={[0.16, 10, 8]} />
                <meshStandardMaterial color="#ef4444" emissive="#f97316" emissiveIntensity={1.1} />
              </mesh>
            </group>
          ))}
        </group>
      );
    case 'decor_brass_lamp':
      return (
        <group>
          <mesh position={[0, 0.05, 0]} castShadow>
            <cylinderGeometry args={[0.2, 0.22, 0.08, 12]} />
            <meshStandardMaterial color="#b45309" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.78, 0]} castShadow>
            <cylinderGeometry args={[0.03, 0.03, 1.44, 8]} />
            <meshStandardMaterial color="#d97706" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[0, 1.52, 0]} castShadow>
            <coneGeometry args={[0.25, 0.28, 10]} />
            <meshStandardMaterial color="#fef3c7" emissive="#fbbf24" emissiveIntensity={0.9} />
          </mesh>
        </group>
      );
    case 'decor_runner_rug':
      return (
        <group>
          <mesh position={[0, 0.025, 0]} receiveShadow>
            <boxGeometry args={[1.82, 0.03, 0.82]} />
            <meshStandardMaterial color="#991b1b" roughness={0.92} />
          </mesh>
          <mesh position={[0, 0.035, 0]} receiveShadow>
            <boxGeometry args={[1.55, 0.02, 0.62]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.85} />
          </mesh>
        </group>
      );
    case 'decor_gramophone':
      return (
        <group>
          <mesh position={[0, 0.4, 0]} castShadow>
            <boxGeometry args={[0.64, 0.8, 0.64]} />
            <meshStandardMaterial color="#78350f" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.92, 0]} castShadow>
            <boxGeometry args={[0.42, 0.22, 0.42]} />
            <meshStandardMaterial color="#92400e" roughness={0.6} />
          </mesh>
          <mesh position={[0, 1.18, 0.04]} rotation={[0.45, 0, 0]} castShadow>
            <coneGeometry args={[0.22, 0.34, 12]} />
            <meshStandardMaterial color="#fbbf24" metalness={0.75} roughness={0.25} />
          </mesh>
        </group>
      );
    case 'decor_koi_fountain':
      return (
        <group>
          <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.4, 0.42, 0.4, 12]} />
            <meshStandardMaterial color="#475569" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.41, 0]}>
            <cylinderGeometry args={[0.34, 0.34, 0.04, 12]} />
            <meshStandardMaterial color="#38bdf8" roughness={0.15} />
          </mesh>
          <mesh position={[0, 0.58, -0.1]} castShadow>
            <dodecahedronGeometry args={[0.18, 0]} />
            <meshStandardMaterial color="#64748b" roughness={0.85} />
          </mesh>
        </group>
      );
    case 'decor_dessert_case':
      return (
        <group>
          <mesh position={[0, 0.36, 0]} castShadow>
            <boxGeometry args={[0.86, 0.72, 0.72]} />
            <meshStandardMaterial color="#fde68a" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.96, 0]}>
            <boxGeometry args={[0.8, 0.48, 0.66]} />
            <meshStandardMaterial color="#e0f2fe" transparent opacity={0.45} roughness={0.15} />
          </mesh>
          {[-0.18, 0.16].map((x, i) => (
            <mesh key={i} position={[x, 0.84, 0]} castShadow>
              <cylinderGeometry args={[0.1, 0.1, 0.12, 10]} />
              <meshStandardMaterial color={i === 0 ? '#f472b6' : '#fbbf24'} />
            </mesh>
          ))}
        </group>
      );
    case 'decor_flower_stand':
    default:
      return (
        <group>
          <mesh position={[0, 0.46, 0]} castShadow>
            <boxGeometry args={[0.74, 0.92, 0.56]} />
            <meshStandardMaterial color="#92400e" roughness={0.75} />
          </mesh>
          {[-0.18, 0, 0.18].map((x, i) => (
            <mesh key={i} position={[x, 1.04, 0]} castShadow>
              <dodecahedronGeometry args={[0.16, 0]} />
              <meshStandardMaterial color={['#f472b6', '#facc15', '#fb7185'][i]} />
            </mesh>
          ))}
        </group>
      );
  }
}
