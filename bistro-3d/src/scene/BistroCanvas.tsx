import { useEffect, useRef } from 'react';
import { BistroWorldEngine } from '../engine/BistroWorldEngine';

/**
 * @file bistro-3d/src/scene/BistroCanvas.tsx
 * @brief Thin React mount shell hosting the imperative Vanilla Three.js BistroWorldEngine
 *        plus its 3D-to-2D DOM projection overlay container.
 */
export function BistroCanvas() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const overlayHostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvasHost = canvasHostRef.current;
    const overlayHost = overlayHostRef.current;
    if (!canvasHost || !overlayHost) return;

    const engine = new BistroWorldEngine(canvasHost, overlayHost);
    return () => {
      engine.dispose();
    };
  }, []);

  return (
    <div className="absolute inset-0">
      <div ref={canvasHostRef} className="absolute inset-0" />
      <div ref={overlayHostRef} className="pointer-events-none absolute inset-0 overflow-hidden" />
    </div>
  );
}
