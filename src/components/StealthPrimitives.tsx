/**
 * @file src/components/StealthPrimitives.tsx
 * @brief Shared UI adapter components switching lucide-react icons, progress bars, and media previews cleanly between Normal and Stealth ASCII modes.
 */

import { useState, type ComponentType, type ReactNode } from 'react';
import { useUiMode } from '../utils/uiMode';

export interface UiIconProps {
  /** Lucide-react (or custom SVG) icon component rendered in Normal Mode. */
  readonly icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  /** CSS classes applied to the SVG icon in Normal Mode. */
  readonly className?: string;
  /** ASCII replacement rendered in Stealth Mode when `decorative` is false (e.g. `[S]`, `[x]`, `[-]`). */
  readonly ascii?: string;
  /** Extra CSS classes for the ASCII span in Stealth Mode. */
  readonly asciiClassName?: string;
  /** When true, hides the icon completely (`null`) in Stealth Mode instead of printing ASCII chrome. */
  readonly decorative?: boolean;
}

/**
 * @brief Conditionally renders an SVG icon in Normal Mode or strips/replaces it with ASCII in Stealth Mode.
 * @param props Icon component, styling, optional ASCII fallback glyph, and decorative flag.
 * @return SVG icon element, ASCII span, or null.
 */
export function UiIcon({
  icon: IconComp,
  className = 'h-3.5 w-3.5',
  ascii,
  asciiClassName = 'inline-block font-mono text-[10px] leading-none tracking-tight',
  decorative,
}: UiIconProps) {
  const { isStealth } = useUiMode();
  if (!isStealth) {
    return <IconComp className={className} aria-hidden={true} />;
  }
  const shouldHide = decorative ?? !ascii;
  if (shouldHide || !ascii) {
    return null;
  }
  return (
    <span aria-hidden="true" className={asciiClassName}>
      {ascii}
    </span>
  );
}

/**
 * @brief Builds a pure ASCII proportional progress bar using `[###...]` characters.
 * @param value Current metric value.
 * @param max Maximum metric denominator.
 * @param width Character count inside brackets.
 * @return Monospace ASCII progress string.
 */
export function buildStealthAsciiBar(value: number, max: number, width = 12): string {
  const safeMax = Math.max(1, max);
  const clamped = Math.max(0, Math.min(safeMax, value));
  const filled = Math.round((clamped / safeMax) * width);
  return `[${'#'.repeat(filled)}${'.'.repeat(width - filled)}]`;
}

export interface StealthMediaGateProps {
  /** Human-readable media descriptor displayed inside the Stealth ASCII frame. */
  readonly label: string;
  /** Rich visual content rendered directly in Normal Mode (or when user explicitly clicks Peek in Stealth Mode). */
  readonly children: ReactNode;
  /** Compact inline pill variant vs full preview box. */
  readonly compact?: boolean;
}

/**
 * @brief Masks uploaded or attached images behind an ASCII click-to-peek frame when Stealth Mode is active.
 * @param props Label text, visual children, and layout density flag.
 * @return Visual media element in Normal Mode or ASCII peek gate in Stealth Mode.
 */
export function StealthMediaGate({ label, children, compact = false }: StealthMediaGateProps) {
  const { isStealth } = useUiMode();
  const [peekOpen, setPeekOpen] = useState(false);

  if (!isStealth || peekOpen) {
    return (
      <div className="relative inline-block max-w-full">
        {children}
        {isStealth && (
          <button
            type="button"
            onClick={() => setPeekOpen(false)}
            className="mt-1 block border border-base-300 bg-base-200 px-1.5 py-0.5 font-mono text-[10px] text-base-content/75 hover:bg-base-300"
          >
            [HIDE MEDIA]
          </button>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setPeekOpen(true)}
      className={
        compact
          ? 'inline-flex items-center gap-1 border border-base-300 bg-base-200 px-2 py-0.5 font-mono text-[10px] text-base-content/75 hover:bg-base-300'
          : 'block w-full border border-dashed border-base-300 bg-base-200/60 px-3 py-2 text-left font-mono text-[10px] text-base-content/75 hover:bg-base-200'
      }
    >
      {`[MEDIA HIDDEN IN STEALTH: ${label} | CLICK TO PEEK]`}
    </button>
  );
}
