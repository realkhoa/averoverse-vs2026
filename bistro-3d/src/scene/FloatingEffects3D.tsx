import { Html } from '@react-three/drei';
import { useEffect } from 'react';
import { useBistroStore } from '../store/useBistroStore';

/**
 * @file bistro-3d/src/scene/FloatingEffects3D.tsx
 * @brief Renders ephemeral floating 3D badges (+VND, Star Reviews, Angry Leave, Level Up) strictly under HUD/Folio layers.
 */

export function FloatingEffects3D() {
  const floatingFx = useBistroStore((s) => s.floatingFx);
  const pruneFloatingFx = useBistroStore((s) => s.pruneFloatingFx);
  const activeDrawer = useBistroStore((s) => s.activeDrawer);
  const authModalOpen = useBistroStore((s) => s.authModalOpen);

  useEffect(() => {
    if (floatingFx.length === 0) return;
    const timer = setInterval(() => pruneFloatingFx(Date.now()), 400);
    return () => clearInterval(timer);
  }, [floatingFx.length, pruneFloatingFx]);

  if (activeDrawer || authModalOpen) return null;

  return (
    <group>
      {floatingFx.map((fx) => {
        const badgeStyle =
          fx.kind === 'money'
            ? 'bg-[#2e7d52] text-white border-emerald-200'
            : fx.kind === 'angry_leave'
              ? 'bg-[#c23b2b] text-amber-50 border-red-200'
              : fx.kind === 'level_up'
                ? 'bg-[#e79c24] text-[#2a1504] border-yellow-100'
                : 'bg-[#3d2417] text-yellow-300 border-amber-300/70';

        return (
          <Html
            key={fx.id}
            center
            position={fx.position}
            distanceFactor={13}
            zIndexRange={[12, 1]}
            style={{ pointerEvents: 'none' }}
          >
            <div
              className={`rounded-full border-2 px-2.5 py-0.5 text-[11px] font-extrabold shadow-lg whitespace-nowrap animate-bounce ${badgeStyle}`}
            >
              <div>{fx.label}</div>
              {fx.subLabel && <div className="text-[9px] text-emerald-100 text-center">{fx.subLabel}</div>}
            </div>
          </Html>
        );
      })}
    </group>
  );
}
