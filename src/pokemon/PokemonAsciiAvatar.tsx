import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDexId, formatPokemonName } from './pokedexData';
import { useUiMode } from '../utils/uiMode';

/**
 * @brief Delay in milliseconds before revealing the real Pokémon artwork popover on hover.
 */
export const HOVER_REVEAL_DELAY_MS = 3000;

/**
 * @brief Default width in pixels of the compact real-image popover (`w-28`).
 */
export const POPOVER_WIDTH_PX = 112;

/**
 * @brief Default height in pixels of the compact real-image popover (artwork + caption).
 */
export const POPOVER_HEIGHT_PX = 116;

/**
 * @brief Bounding rectangle fields required to anchor the fixed hover popover.
 */
export interface PopoverAnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

/**
 * @brief Viewport dimensions used for edge clamping.
 */
export interface ViewportBounds {
  width: number;
  height: number;
}

/**
 * @brief Explicit popover dimensions used during placement calculations.
 */
export interface PopoverDimensions {
  width: number;
  height: number;
}

/**
 * @brief Computed viewport-fixed coordinates for the popover container.
 */
export interface PopoverCoordinates {
  top: number;
  left: number;
}

/**
 * @brief Lifecycle handle controlling delayed hover reveal timers.
 */
export interface HoverRevealController {
  /**
   * @brief Starts or restarts the delayed reveal timer.
   * @return void
   */
  enter: () => void;

  /**
   * @brief Cancels any pending timer and immediately hides the popover.
   * @return void
   */
  leave: () => void;

  /**
   * @brief Resets visibility state and clears any active timer (e.g. when the target changes).
   * @return void
   */
  reset: () => void;

  /**
   * @brief Disposes timers permanently during unmount or reconfiguration.
   * @return void
   */
  dispose: () => void;
}

/**
 * @brief Props for rendering a Pokémon ASCII portrait with a 3-second real-image hover popover.
 */
export interface PokemonAsciiAvatarProps {
  /** National Pokédex ID for sprite and official artwork resolution. */
  dexId: number;
  /** Pokémon slug or display name used for alt text and caption formatting. */
  name: string;
  /** Pre-rendered ASCII art buffer shown inline. */
  ascii: string;
  /** Whether to prioritize shiny artwork and indicate shiny status. */
  isShiny?: boolean;
  /** Optional custom sprite URL fallback from Pokédex detail loading. */
  spriteUrl?: string;
  /** Optional hover delay override in milliseconds (defaults to 3000ms). */
  hoverDelayMs?: number;
  /** Tailwind/CSS classes applied to the inline `<pre>` ASCII container. */
  preClassName?: string;
  /** Optional Tailwind/CSS classes applied to the outer hover wrapper. */
  wrapperClassName?: string;
}

/**
 * @brief Appends a non-empty URL to the ordered candidate list if not already present.
 * @param list Mutable accumulator array of candidate URLs.
 * @param url Candidate image URL to insert.
 * @return void
 */
function pushUniqueCandidate(list: string[], url?: string): void {
  if (!url) return;
  const trimmed = url.trim();
  if (!trimmed || list.includes(trimmed)) return;
  list.push(trimmed);
}

/**
 * @brief Builds an ordered, deduplicated list of real Pokémon sprite/artwork URLs.
 * @details Clamps `dexId` to a positive integer >= 1. Prioritizes PokeAPI official artwork
 *          (shiny variant first when `isShiny` is true), falling back cleanly to sprite URLs.
 * @param dexId National Pokédex species ID.
 * @param isShiny Whether shiny artwork should take precedence.
 * @param fallbackSpriteUrl Optional caller-supplied sprite URL included before base fallback.
 * @return Deduplicated ordered array of image URLs to try sequentially on load error.
 */
export function buildPokemonImageCandidates(
  dexId: number,
  isShiny = false,
  fallbackSpriteUrl?: string,
): string[] {
  const safeId = Math.max(1, Math.floor(Number.isFinite(dexId) ? dexId : 1));
  const candidates: string[] = [];

  if (isShiny) {
    pushUniqueCandidate(
      candidates,
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${safeId}.png`,
    );
    pushUniqueCandidate(
      candidates,
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${safeId}.png`,
    );
    pushUniqueCandidate(
      candidates,
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/shiny/${safeId}.png`,
    );
    pushUniqueCandidate(candidates, fallbackSpriteUrl);
    pushUniqueCandidate(
      candidates,
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${safeId}.png`,
    );
  } else {
    pushUniqueCandidate(
      candidates,
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${safeId}.png`,
    );
    pushUniqueCandidate(candidates, fallbackSpriteUrl);
    pushUniqueCandidate(
      candidates,
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${safeId}.png`,
    );
  }

  return candidates;
}

/**
 * @brief Computes viewport-clamped `position: fixed` coordinates for the hover popover.
 * @details Horizontally centers the popover relative to `anchorRect` and clamps within viewport
 *          margins. Vertically prefers placing above `anchorRect`, flipping below when top space
 *          is insufficient.
 * @param anchorRect Bounding client rect of the hovered ASCII portrait element.
 * @param viewport Current viewport width and height.
 * @param popoverSize Popover width and height (defaults to compact `112x116`).
 * @return Clamped `{ top, left }` coordinates in viewport pixel space.
 */
export function computePopoverPosition(
  anchorRect: PopoverAnchorRect,
  viewport: ViewportBounds,
  popoverSize: PopoverDimensions = {
    width: POPOVER_WIDTH_PX,
    height: POPOVER_HEIGHT_PX,
  },
): PopoverCoordinates {
  const gap = 8;
  const margin = 8;
  const { width, height } = popoverSize;

  const rawLeft = anchorRect.left + (anchorRect.width - width) / 2;
  const maxLeft = Math.max(margin, viewport.width - width - margin);
  const left = Math.min(Math.max(rawLeft, margin), maxLeft);

  const aboveTop = anchorRect.top - height - gap;
  const maxTop = Math.max(margin, viewport.height - height - margin);
  const rawTop = aboveTop >= margin ? aboveTop : anchorRect.bottom + gap;
  const top = Math.min(Math.max(rawTop, margin), maxTop);

  return { top, left };
}

/**
 * @brief Creates a deterministic timer controller for delayed hover reveal and cleanup.
 * @param delayMs Dwell time in milliseconds required before emitting `true`.
 * @param onVisibilityChange Callback invoked whenever visibility transitions.
 * @return Controller object exposing `enter`, `leave`, `reset`, and `dispose`.
 */
export function createHoverRevealController(
  delayMs: number,
  onVisibilityChange: (visible: boolean) => void,
): HoverRevealController {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clampedDelay = Math.max(0, Number.isFinite(delayMs) ? delayMs : 0);

  /**
   * @brief Cancels any active timeout handle and clears the stored reference.
   * @return void
   */
  const clearPendingTimer = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  /**
   * @brief Clears pending timers and notifies listener that the popover is hidden.
   * @return void
   */
  const hideAndClear = (): void => {
    clearPendingTimer();
    onVisibilityChange(false);
  };

  return {
    enter: () => {
      clearPendingTimer();
      timer = setTimeout(() => {
        timer = null;
        onVisibilityChange(true);
      }, clampedDelay);
    },
    leave: hideAndClear,
    reset: hideAndClear,
    dispose: hideAndClear,
  };
}

/**
 * @brief Renders an inline ASCII Pokémon portrait that reveals a compact real artwork popover
 *        after hovering continuously for `hoverDelayMs` (default 3 seconds).
 * @param props Component props specifying Pokémon identity, ASCII buffer, and styling classes.
 * @return Rendered hoverable `<pre>` container and conditionally visible `position: fixed` popover.
 */
export function PokemonAsciiAvatar({
  dexId,
  name,
  ascii,
  isShiny = false,
  spriteUrl,
  hoverDelayMs = HOVER_REVEAL_DELAY_MS,
  preClassName,
  wrapperClassName,
}: PokemonAsciiAvatarProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<HoverRevealController | null>(null);
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState<PopoverCoordinates>({ top: 0, left: 0 });
  const [candidateIndex, setCandidateIndex] = useState(0);

  const candidates = useMemo(
    () => buildPokemonImageCandidates(dexId, isShiny, spriteUrl),
    [dexId, isShiny, spriteUrl],
  );

  useEffect(() => {
    const controller = createHoverRevealController(hoverDelayMs, setVisible);
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, [hoverDelayMs]);

  useEffect(() => {
    setCandidateIndex(0);
    controllerRef.current?.reset();
  }, [dexId, isShiny, spriteUrl]);

  /**
   * @brief Anchors the popover to the wrapper bounds and starts the reveal delay timer.
   * @return void
   */
  const handleMouseEnter = (): void => {
    const el = wrapperRef.current;
    if (el && typeof window !== 'undefined') {
      const rect = el.getBoundingClientRect();
      setPos(
        computePopoverPosition(rect, {
          width: window.innerWidth,
          height: window.innerHeight,
        }),
      );
    }
    controllerRef.current?.enter();
  };

  /**
   * @brief Cancels pending reveal or closes the visible popover on pointer leave.
   * @return void
   */
  const handleMouseLeave = (): void => {
    controllerRef.current?.leave();
  };

  const { isStealth } = useUiMode();
  const activeImageUrl = candidates[candidateIndex];
  const displayName = formatPokemonName(name);

  return (
    <div
      ref={wrapperRef}
      className={wrapperClassName ?? 'relative max-w-full'}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <pre className={preClassName}>{ascii}</pre>
      {visible && (
        <div
          style={{ top: pos.top, left: pos.left }}
          className="fixed z-50 pointer-events-none w-28 rounded-sm border border-base-300 bg-base-100/95 p-1.5 shadow-lg backdrop-blur-xs"
        >
          {isStealth ? (
            <div className="mx-auto flex h-12 w-full flex-col items-center justify-center border border-base-300/70 bg-base-200/70 font-mono text-[9px] text-base-content/80">
              <span>[{formatDexId(dexId)}]</span>
              <span className="truncate max-w-24 uppercase">{displayName}</span>
            </div>
          ) : activeImageUrl ? (
            <img
              src={activeImageUrl}
              alt={displayName}
              className="mx-auto h-20 w-20 object-contain"
              loading="eager"
              decoding="async"
              onError={() => setCandidateIndex((idx) => idx + 1)}
            />
          ) : (
            <div className="mx-auto flex h-20 w-20 items-center justify-center text-[9px] text-base-content/50">
              No image
            </div>
          )}
          <div className="mt-1 truncate text-center text-[9px] font-medium text-base-content/80">
            {formatDexId(dexId)} {displayName}
            {isShiny ? (isStealth ? ' *' : ' ★') : ''}
          </div>
        </div>
      )}
    </div>
  );
}
