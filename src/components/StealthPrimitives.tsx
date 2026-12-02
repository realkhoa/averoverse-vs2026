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

export interface UiDividerProps {
  /** Layout axis of the divider line (`horizontal` or `vertical`). */
  readonly orientation?: 'horizontal' | 'vertical';
  /** CSS classes applied in Normal Mode (e.g. `h-4 w-px bg-base-300 mx-0.5`). */
  readonly className?: string;
  /** Optional ASCII override character (`-` or `=` for horizontal, `|` for vertical). */
  readonly asciiChar?: string;
  /** Render inside a `<li>` menu divider wrapper when nested directly inside DaisyUI `.menu` lists. */
  readonly asListItem?: boolean;
}

/**
 * @brief Renders a sleek CSS hairline divider in Normal Mode or a crisp repeating ASCII rule (`|` / `----`) in Stealth Mode.
 * @param props Orientation, Normal Mode styling, optional ASCII character, and list-item wrapper flag.
 * @return Hairline div/li or ASCII rule element.
 */
export function UiDivider({
  orientation = 'horizontal',
  className,
  asciiChar,
  asListItem = false,
}: UiDividerProps) {
  const { isStealth } = useUiMode();

  if (orientation === 'vertical') {
    if (!isStealth) {
      return <div aria-hidden="true" className={className ?? 'h-4 w-px bg-base-300 mx-0.5'} />;
    }
    return (
      <span
        aria-hidden="true"
        className={`inline-block select-none font-mono text-[11px] leading-none text-base-content/45 ${className ?? 'mx-0.5'}`}
      >
        {asciiChar ?? '|'}
      </span>
    );
  }

  if (!isStealth) {
    return asListItem ? (
      <li aria-hidden="true" className={className ?? 'my-0.5 border-t border-base-300'} />
    ) : (
      <div aria-hidden="true" className={className ?? 'my-1 h-px w-full bg-base-300'} />
    );
  }

  const ruleText = (asciiChar ?? '-').repeat(160);
  if (asListItem) {
    return (
      <li
        aria-hidden="true"
        className="pointer-events-none my-0.5 overflow-hidden whitespace-nowrap px-1 font-mono text-[10px] leading-none text-base-content/40 select-none"
      >
        {ruleText}
      </li>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`overflow-hidden whitespace-nowrap font-mono text-[10px] leading-none text-base-content/40 select-none ${className ?? 'my-0.5 w-full'}`}
    >
      {ruleText}
    </div>
  );
}

export type UiProgressTone = 'primary' | 'secondary' | 'info' | 'success' | 'warning' | 'error';

export interface UiProgressBarProps {
  /** Current metric value. */
  readonly value: number;
  /** Maximum metric bound (defaults to `100`). */
  readonly max?: number;
  /** Character cell width of the `[###...]` bar rendered in Stealth Mode. */
  readonly width?: number;
  /** Semantic color tone applied consistently to `<progress>` and Stealth ASCII text. */
  readonly tone?: UiProgressTone;
  /** Extra CSS class applied cleanly to `<progress>` in Normal Mode. */
  readonly className?: string;
  /** Extra CSS class applied cleanly to the Stealth wrapper container. */
  readonly stealthClassName?: string;
  /** Append numeric percentage suffix (` 65%`) in Stealth Mode. */
  readonly showPercent?: boolean;
}

const PROGRESS_TONE_CLASS: Readonly<Record<UiProgressTone, { bar: string; text: string }>> = {
  primary: { bar: 'progress-primary', text: 'text-primary' },
  secondary: { bar: 'progress-secondary', text: 'text-secondary' },
  info: { bar: 'progress-info', text: 'text-info' },
  success: { bar: 'progress-success', text: 'text-success' },
  warning: { bar: 'progress-warning', text: 'text-warning' },
  error: { bar: 'progress-error', text: 'text-error' },
};

/**
 * @brief Renders an HTML `<progress>` bar in Normal Mode or a fixed-width ASCII gauge `[###...]` in Stealth Mode.
 * @param props Value, max bound, ASCII slot count, tone, and styling classes.
 * @return Native `<progress>` bar or monospace ASCII progress bar element.
 */
export function UiProgressBar({
  value,
  max = 100,
  width = 16,
  tone = 'primary',
  className = 'w-full h-2',
  stealthClassName,
  showPercent = true,
}: UiProgressBarProps) {
  const { isStealth } = useUiMode();
  const palette = PROGRESS_TONE_CLASS[tone];
  const safeMax = Math.max(1, max);
  const clamped = Math.max(0, Math.min(safeMax, value));

  if (!isStealth) {
    return <progress className={`progress ${palette.bar} ${className}`} value={clamped} max={safeMax} />;
  }

  const pct = Math.round((clamped / safeMax) * 100);
  const bar = buildStealthAsciiBar(clamped, safeMax, width);
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      className={`flex items-center justify-between gap-2 font-mono text-[10px] leading-tight ${palette.text} ${stealthClassName ?? 'w-full'}`}
    >
      <span className="truncate tracking-tight">{bar}</span>
      {showPercent && <span className="shrink-0 opacity-85">{pct}%</span>}
    </div>
  );
}

export interface UiStatusDotProps {
  /** True when the represented stream or entity is active. */
  readonly active?: boolean;
  /** Semantic color tone (`success` | `warning` | `error` | `primary` | `muted`). */
  readonly tone?: 'success' | 'warning' | 'error' | 'primary' | 'muted';
  /** Apply pulsing animation when active. */
  readonly pulse?: boolean;
  /** Dot dimensions in Normal Mode (e.g. `h-1.5 w-1.5` or `h-2 w-2`). */
  readonly sizeClassName?: string;
  /** Optional accessible tooltip title. */
  readonly title?: string;
}

const DOT_TONE_CLASS: Readonly<Record<NonNullable<UiStatusDotProps['tone']>, { bg: string; text: string }>> = {
  success: { bg: 'bg-success', text: 'text-success' },
  warning: { bg: 'bg-warning', text: 'text-warning' },
  error: { bg: 'bg-error', text: 'text-error' },
  primary: { bg: 'bg-primary', text: 'text-primary' },
  muted: { bg: 'bg-base-content/40', text: 'text-base-content/50' },
};

/**
 * @brief Renders a rounded status dot in Normal Mode or an ASCII `*`/`o` beacon in Stealth Mode.
 * @param props Active flag, color tone, pulse toggle, dot size, and tooltip title.
 * @return Status indicator span.
 */
export function UiStatusDot({
  active = true,
  tone = 'success',
  pulse = false,
  sizeClassName = 'h-1.5 w-1.5',
  title,
}: UiStatusDotProps) {
  const { isStealth } = useUiMode();
  const resolvedTone = active ? tone : 'muted';
  const classes = DOT_TONE_CLASS[resolvedTone];

  if (!isStealth) {
    return (
      <span
        aria-hidden="true"
        title={title}
        className={`inline-block shrink-0 rounded-full ${sizeClassName} ${classes.bg} ${active && pulse ? 'animate-pulse' : ''}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      title={title}
      className={`inline-block shrink-0 font-mono text-[10px] font-bold leading-none ${classes.text} ${active && pulse ? 'animate-pulse' : ''}`}
    >
      {active ? '*' : 'o'}
    </span>
  );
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
