/**
 * @file src/bida/BidaWorkspace.tsx
 * @brief Interactive pure-ASCII Billiards workspace supporting 8-Ball Pool, Carom Libre, P1-near-ball / P2->P1 cast aiming, hold power 1-100, and Durable Object Collab.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Crosshair,
  RotateCcw,
  Send,
  Target,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { AuthUser } from '../../shared/types';
import type {
  BidaAimDraft,
  BidaBallFrameEntry,
  BidaClientMessage,
  BidaCollabMode,
  BidaGameMode,
  BidaMatchState,
  BidaPoint,
  BidaRoomParticipant,
  BidaRoomSnapshot,
  BidaServerEvent,
  BidaShotInput,
} from '../../shared/bidaTypes';
import type { IdeNotification } from '../components/NotificationCenter';
import { UiDivider, UiIcon, UiProgressBar, UiStatusDot } from '../components/StealthPrimitives';
import { AUTH_CHANGED_EVENT, buildBidaWebSocketUrl } from '../services/workerApi';
import { StealthText } from '../utils/stealthText';
import { getQueryParam, setQueryParams } from '../utils/urlState';
import {
  ASCII_TOTAL_COLS,
  buildAsciiTableGrid,
  isPointInsideCloth,
  relativePointerToTablePoint,
  tablePointToRelativePercent,
  type AsciiCellKind,
} from './bidaAsciiRenderer';
import {
  BIDA_KEYFRAME_MS,
  clampPointNearCueBall,
  clampTablePoint,
  computeCastVector,
  MAX_P1_RADIUS,
} from './bidaPhysics';
import {
  applyPlaceCueBall,
  applyShotToMatch,
  createInitialBidaMatch,
} from './bidaRules';

const BIDA_GUEST_ID_KEY = 'averoverse_bida_guest_id';

/**
 * @brief Retrieves or creates a persistent guest ID used for WebSocket seat identity when signed out.
 * @return Stable guest identifier string.
 */
function getOrCreateBidaGuestId(): string {
  try {
    const existing = localStorage.getItem(BIDA_GUEST_ID_KEY);
    if (existing) return existing;
    const created = `bida-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(BIDA_GUEST_ID_KEY, created);
    return created;
  } catch {
    return 'bida-guest';
  }
}

/**
 * @brief Sanitizes Marker 2 (`P2`) aim-tail coordinates without restricting them inside the table rails.
 * @param pt Candidate click or nudge coordinate relative to table origin.
 * @return Finite clamped {@link BidaPoint} in generous workspace bounds `[-600, 800] x [-500, 600]`.
 */
function sanitizeAimTailPoint(pt: BidaPoint): BidaPoint {
  return {
    x: Number(Math.max(-600, Math.min(800, pt.x)).toFixed(2)),
    y: Number(Math.max(-500, Math.min(600, pt.y)).toFixed(2)),
  };
}

/**
 * @brief Generates a readable 6-character alphanumeric room invite code.
 * @return Uppercase room code string.
 */
function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)] ?? 'A';
  }
  return out;
}

const CELL_TONE_CLASS: Readonly<Record<AsciiCellKind, string>> = {
  rail: 'text-base-content/55 font-bold',
  pocket: 'text-base-content/75 font-bold',
  cloth: 'text-base-content/20',
  zone: 'text-info/55',
  shaft: 'text-warning font-bold',
  ray: 'text-info/85 font-semibold',
  marker1: 'text-info font-bold bg-info/20',
  marker2: 'text-warning font-bold bg-warning/20',
  cue: 'text-base-content font-extrabold bg-base-300/70',
  cue2: 'text-warning font-extrabold bg-warning/20',
  red: 'text-error font-extrabold bg-error/15',
  eight: 'text-base-100 bg-base-content font-extrabold',
  solids: 'text-success font-bold',
  stripes: 'text-secondary font-bold',
};

/**
 * @brief Clamps rAF animation elapsed time into a safe `[0, totalFrames - 1]` keyframe index.
 * @details Guards against browser `requestAnimationFrame` timestamps arriving slightly earlier than
 *          `performance.now()` (`elapsedMs < 0`), which previously produced index `-1` and crashed rendering.
 * @param elapsedMs Elapsed playback time in milliseconds.
 * @param totalFrames Total captured simulation frames.
 * @param keyframeMs Duration represented by each frame in milliseconds.
 * @return Valid 0-based frame index, or `0` when `totalFrames <= 1`.
 */
export function computeBidaAnimFrameIndex(
  elapsedMs: number,
  totalFrames: number,
  keyframeMs: number = BIDA_KEYFRAME_MS,
): number {
  if (!Number.isFinite(totalFrames) || totalFrames <= 1) return 0;
  const safeElapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const safeStepMs = Number.isFinite(keyframeMs) && keyframeMs > 0 ? keyframeMs : 33.333;
  return Math.max(0, Math.min(totalFrames - 1, Math.floor(safeElapsed / safeStepMs)));
}

export interface BidaWorkspaceProps {
  /** Initial game variant (`pool` for 8-Ball Pool, `libre` for Carom/Phăng). */
  readonly initialMode: BidaGameMode;
  /** Optional signed-in AveroVerse user passed from EditorWell. */
  readonly currentUser?: AuthUser | null;
  /** Optional callback forwarding important Collab events to IDE notifications. */
  readonly onNotify?: (notification: Omit<IdeNotification, 'id' | 'read'>) => void;
}

/**
 * @brief Main ASCII Billiards interactive arena combining Solo Play, P1-near-ball / P2->P1 cast aiming, hold-power 1-100, and real-time Collab.
 * @param props Initial mode, user identity, and IDE notification dispatcher.
 * @return BidaWorkspace JSX element.
 */
export function BidaWorkspace({
  initialMode,
  currentUser,
  onNotify,
}: BidaWorkspaceProps) {
  const [guestId] = useState<string>(() => getOrCreateBidaGuestId());
  const [match, setMatch] = useState<BidaMatchState>(() => createInitialBidaMatch(initialMode, 'solo', 15));
  const [aimTarget, setAimTarget] = useState<'p1' | 'p2'>('p1');
  const [p1, setP1] = useState<BidaPoint | null>(null);
  const [p2, setP2] = useState<BidaPoint | null>(null);
  const [power, setPower] = useState<number>(50);
  const [isCharging, setIsCharging] = useState<boolean>(false);
  const [animFrames, setAnimFrames] = useState<BidaBallFrameEntry[][] | null>(null);
  const [animIdx, setAnimIdx] = useState<number>(0);
  const [statusHint, setStatusHint] = useState<string>('Buoc 1: Click gan bi cai de dat P1.');

  // Collab WebSocket state
  const [roomCodeInput, setRoomCodeInput] = useState<string>(
    () => (getQueryParam('bidaRoom') ?? '').trim().toUpperCase(),
  );
  const [connectedRoom, setConnectedRoom] = useState<BidaRoomSnapshot | null>(null);
  const [clientRole, setClientRole] = useState<BidaRoomParticipant['role']>('coop');
  const [wsStatus, setWsStatus] = useState<'offline' | 'connecting' | 'connected'>('offline');
  const [wsError, setWsError] = useState<string | null>(null);
  const [collabPref, setCollabPref] = useState<'coop' | 'pvp'>('coop');
  const [libreTargetPref, setLibreTargetPref] = useState<number>(15);
  const [chatInput, setChatInput] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const tablePreRef = useRef<HTMLPreElement | null>(null);
  const chargeTimerRef = useRef<number | null>(null);
  const powerRef = useRef<number>(50);
  const chargeDirRef = useRef<1 | -1>(1);
  const isChargingRef = useRef<boolean>(false);
  const p1Ref = useRef<BidaPoint | null>(null);
  const p2Ref = useRef<BidaPoint | null>(null);
  const lastPreviewSentRef = useRef<number>(0);
  const authGenRef = useRef<number>(0);
  const initialModeRef = useRef<BidaGameMode>(initialMode);
  const collabPrefRef = useRef<'coop' | 'pvp'>(collabPref);

  p1Ref.current = p1;
  p2Ref.current = p2;
  initialModeRef.current = initialMode;
  collabPrefRef.current = collabPref;

  const isCollabOnline = wsStatus === 'connected' && connectedRoom !== null;
  const activeMatch = isCollabOnline ? connectedRoom.match : match;
  const isAnimating = animFrames !== null && animIdx < animFrames.length;

  const displayedBalls = useMemo(() => {
    if (!animFrames || animFrames.length === 0) {
      return activeMatch.balls;
    }
    const safeIdx = Math.max(0, Math.min(animIdx, animFrames.length - 1));
    const frame = animFrames[safeIdx];
    if (!frame) {
      return activeMatch.balls;
    }
    const frameMap = new Map(frame.map((f) => [f.id, f]));
    return activeMatch.balls.map((b) => {
      const f = frameMap.get(b.id);
      return f ? { ...b, x: f.x, y: f.y, potted: f.potted } : b;
    });
  }, [activeMatch.balls, animFrames, animIdx]);

  const activeCueBall = useMemo(
    () => activeMatch.balls.find((b) => b.id === activeMatch.activeCueBallId && !b.potted) ?? null,
    [activeMatch.balls, activeMatch.activeCueBallId],
  );

  const canControl = useMemo(() => {
    if (activeMatch.status !== 'playing' || isAnimating) return false;
    if (!isCollabOnline) return true;
    if (clientRole === 'spectator') return false;
    if (activeMatch.collabMode === 'coop') return true;
    return (
      (activeMatch.activeSeat === 1 && clientRole === 'seat1') ||
      (activeMatch.activeSeat === 2 && clientRole === 'seat2')
    );
  }, [activeMatch.status, activeMatch.collabMode, activeMatch.activeSeat, isAnimating, isCollabOnline, clientRole]);

  // Effective P1 / P2 shown on table (local markers when in control, remote draft when watching teammate/opponent)
  const visibleAim: { p1: BidaPoint | null; p2: BidaPoint | null; power: number; actorLabel?: string; charging: boolean } =
    useMemo(() => {
      if (isCollabOnline && !canControl) {
        return connectedRoom.aimDraft;
      }
      return {
        p1,
        p2,
        power,
        charging: isCharging,
        actorLabel: currentUser?.displayName ?? 'You',
      };
    }, [isCollabOnline, canControl, connectedRoom?.aimDraft, p1, p2, power, isCharging, currentUser?.displayName]);

  const castDir = useMemo(() => {
    if (!visibleAim.p1 || !visibleAim.p2) return null;
    return computeCastVector(visibleAim.p1, visibleAim.p2);
  }, [visibleAim.p1, visibleAim.p2]);

  const castAngleDeg = useMemo(() => {
    if (!castDir) return null;
    return ((Math.atan2(castDir.y, castDir.x) * 180) / Math.PI).toFixed(1);
  }, [castDir]);

  // Wall-clock synchronized rAF playback so shots always settle crisply in real time
  useEffect(() => {
    if (!animFrames || animFrames.length === 0) return;
    if (animFrames.length === 1) {
      setAnimFrames(null);
      setAnimIdx(0);
      return;
    }

    let rafId = 0;
    let startAt: number | null = null;
    const totalFrames = animFrames.length;

    const step = (now: number) => {
      if (startAt === null) {
        startAt = now;
      }
      const elapsedMs = Math.max(0, now - startAt);
      const targetIdx = computeBidaAnimFrameIndex(elapsedMs, totalFrames, BIDA_KEYFRAME_MS);
      setAnimIdx(targetIdx);
      if (targetIdx >= totalFrames - 1) {
        setAnimFrames(null);
        setAnimIdx(0);
        return;
      }
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [animFrames]);

  // Reconnect listener when initialMode changes on mount
  useEffect(() => {
    if (!isCollabOnline && match.mode !== initialMode && match.shotCount === 0) {
      setMatch(createInitialBidaMatch(initialMode, 'solo', libreTargetPref));
      setP1(null);
      setP2(null);
      setAimTarget('p1');
    }
  }, [initialMode, isCollabOnline, match.mode, match.shotCount, libreTargetPref]);

  /**
   * @brief Emits a raw client JSON frame over the active Collab WebSocket if connected.
   * @param msg Typed client message payload.
   */
  const sendWs = useCallback((msg: BidaClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  /**
   * @brief Pushes live aim updates to Collab teammates/opponents with gentle 50ms throttling.
   * @param nextDraft Latest local markers and power gauge.
   * @param force Bypass throttle when placing discrete anchor clicks.
   */
  const emitAimPreview = useCallback(
    (nextDraft: BidaAimDraft, force = false) => {
      if (!isCollabOnline || !canControl) return;
      const now = performance.now();
      if (!force && now - lastPreviewSentRef.current < 50) return;
      lastPreviewSentRef.current = now;
      sendWs({ type: 'bida_aim_preview', aim: nextDraft });
    },
    [isCollabOnline, canControl, sendWs],
  );

  /**
   * @brief Connects to a collaborative `BidaRoomDO` room over WebSocket.
   * @param targetRoomId Normalized room slug.
   */
  const connectRoom = useCallback(
    (targetRoomId: string) => {
      const cleanId = targetRoomId.trim().toUpperCase().slice(0, 24);
      if (!cleanId) return;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsStatus('connecting');
      setWsError(null);
      setRoomCodeInput(cleanId);
      setQueryParams({ bidaRoom: cleanId });

      const url = buildBidaWebSocketUrl(cleanId, guestId, initialModeRef.current, collabPrefRef.current);
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsStatus('connected');
        setStatusHint(`Da vao phong Collab #${cleanId}`);
      };

      ws.onmessage = (evt) => {
        try {
          const payload = JSON.parse(String(evt.data)) as BidaServerEvent;
          if (payload.type === 'bida_room_sync') {
            setConnectedRoom(payload.room);
            setClientRole(payload.clientRole);
            setCollabPref(payload.room.match.collabMode === 'pvp' ? 'pvp' : 'coop');
          } else if (payload.type === 'bida_aim_broadcast') {
            setConnectedRoom((prev) => (prev ? { ...prev, aimDraft: payload.aim } : prev));
          } else if (payload.type === 'bida_shot_result') {
            setConnectedRoom(payload.room);
            setAnimFrames(payload.frames);
            setAnimIdx(0);
            setP1(null);
            setP2(null);
            setAimTarget('p1');
            setIsCharging(false);
            isChargingRef.current = false;
          } else if (payload.type === 'bida_chat_msg') {
            setConnectedRoom((prev) =>
              prev
                ? {
                    ...prev,
                    chatMessages: [...prev.chatMessages.slice(-39), payload.message],
                  }
                : prev,
            );
          } else if (payload.type === 'bida_error') {
            setWsError(payload.error);
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      ws.onerror = () => {
        setWsError('Loi ket noi WebSocket BidaRoomDO.');
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
          setWsStatus('offline');
          setConnectedRoom(null);
        }
      };
    },
    [guestId],
  );

  const disconnectRoom = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setWsStatus('offline');
    setConnectedRoom(null);
    setWsError(null);
    setQueryParams({ bidaRoom: null });
    setStatusHint('Da chuyen ve che do Solo Offline.');
  }, []);

  // Auto-join room from URL parameter on mount & reconnect cleanly upon sign-in auth change
  useEffect(() => {
    const initialRoom = (getQueryParam('bidaRoom') ?? '').trim().toUpperCase();
    if (initialRoom) {
      connectRoom(initialRoom);
    }
    const onAuthChanged = () => {
      authGenRef.current += 1;
      const roomNow = (getQueryParam('bidaRoom') ?? '').trim().toUpperCase();
      if (roomNow) {
        connectRoom(roomNow);
      }
    };
    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
      wsRef.current?.close();
    };
  }, [connectRoom]);

  /**
   * @brief Fires the cue ball shot using finalized P1 (near ball), P2, cast direction `P2 -> P1`, and hold power `1..100`.
   * @param finalPower Charged integer shot power `[1, 100]`.
   */
  const fireShot = useCallback(
    (finalPower: number) => {
      const a1 = p1Ref.current;
      const a2 = p2Ref.current;
      if (!a1 || !a2 || !canControl || activeMatch.needsCuePlacement) return;
      const dir = computeCastVector(a1, a2);
      if (!dir) {
        setWsError('P2 va P1 qua gan nhau — hay dat P2 cach ra de tao huong cast!');
        return;
      }

      const shot: BidaShotInput = {
        cueBallId: activeMatch.activeCueBallId,
        p1: a1,
        p2: a2,
        power: Math.max(1, Math.min(100, Math.round(finalPower))),
      };

      if (isCollabOnline) {
        sendWs({ type: 'bida_shoot', shot });
        setStatusHint(`Da gui cu danh luc ${shot.power}/100 len phong...`);
      } else {
        try {
          const { outcome, nextMatch } = applyShotToMatch(activeMatch, shot);
          setAnimFrames(outcome.frames);
          setAnimIdx(0);
          setMatch(nextMatch);
          setP1(null);
          setP2(null);
          setAimTarget('p1');
          setStatusHint(nextMatch.lastEvent);
        } catch (err) {
          setWsError(err instanceof Error ? err.message : 'Khong the danh cu nay.');
        }
      }
    },
    [canControl, activeMatch, isCollabOnline, sendWs],
  );

  /**
   * @brief Cancels an active charge interval cleanly without triggering a shot (used on blur/cancel/unmount).
   */
  const cancelCharging = useCallback(() => {
    if (!isChargingRef.current) return;
    isChargingRef.current = false;
    setIsCharging(false);
    if (chargeTimerRef.current !== null) {
      window.clearInterval(chargeTimerRef.current);
      chargeTimerRef.current = null;
    }
  }, []);

  /**
   * @brief Starts sweeping hold power between `1` and `100` while pointer or Space key is depressed.
   */
  const startCharging = useCallback(() => {
    if (!canControl || !p1Ref.current || !p2Ref.current || activeMatch.needsCuePlacement || isChargingRef.current) {
      return;
    }
    setWsError(null);
    isChargingRef.current = true;
    setIsCharging(true);
    powerRef.current = 1;
    chargeDirRef.current = 1;
    setPower(1);

    if (chargeTimerRef.current !== null) {
      window.clearInterval(chargeTimerRef.current);
    }
    chargeTimerRef.current = window.setInterval(() => {
      let next = powerRef.current + chargeDirRef.current;
      if (next >= 100) {
        next = 100;
        chargeDirRef.current = -1;
      } else if (next <= 1) {
        next = 1;
        chargeDirRef.current = 1;
      }
      powerRef.current = next;
      setPower(next);
      emitAimPreview({
        p1: p1Ref.current,
        p2: p2Ref.current,
        power: next,
        charging: true,
      });
    }, 22);
  }, [canControl, activeMatch.needsCuePlacement, emitAimPreview]);

  /**
   * @brief Stops charging and triggers immediate cue shot on release.
   */
  const releaseAndShoot = useCallback(() => {
    if (!isChargingRef.current) return;
    isChargingRef.current = false;
    setIsCharging(false);
    if (chargeTimerRef.current !== null) {
      window.clearInterval(chargeTimerRef.current);
      chargeTimerRef.current = null;
    }
    fireShot(powerRef.current);
  }, [fireShot]);

  // Global release safety + Spacebar hold-to-charge shortcut
  useEffect(() => {
    const onGlobalPointerUp = () => {
      if (isChargingRef.current) {
        releaseAndShoot();
      }
    };
    const onWindowBlurOrCancel = () => {
      if (isChargingRef.current) {
        cancelCharging();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (p1Ref.current && p2Ref.current && canControl && !activeMatch.needsCuePlacement) {
        e.preventDefault();
        if (!e.repeat) {
          startCharging();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      if (isChargingRef.current) {
        e.preventDefault();
        releaseAndShoot();
      }
    };
    window.addEventListener('pointerup', onGlobalPointerUp);
    window.addEventListener('pointercancel', onWindowBlurOrCancel);
    window.addEventListener('blur', onWindowBlurOrCancel);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('pointerup', onGlobalPointerUp);
      window.removeEventListener('pointercancel', onWindowBlurOrCancel);
      window.removeEventListener('blur', onWindowBlurOrCancel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      if (chargeTimerRef.current !== null) {
        window.clearInterval(chargeTimerRef.current);
      }
    };
  }, [canControl, activeMatch.needsCuePlacement, startCharging, releaseAndShoot, cancelCharging]);

  /**
   * @brief Handles clicks across the aiming stage or open workspace (inside or outside the table) to place Cue Ball, P1, or P2.
   * @param e Pointer click event anywhere inside playable workspace areas.
   */
  const handleAimClick = (e: React.MouseEvent<HTMLElement>) => {
    if (!canControl || !tablePreRef.current) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, select, textarea, a, label, [data-bida-no-aim="true"]')) {
      return;
    }

    const rect = tablePreRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;
    const clickedPt = relativePointerToTablePoint(relX, relY);

    setWsError(null);

    // Ball-in-Hand placement always keeps physical cue ball inside cloth bounds
    if (activeMatch.needsCuePlacement) {
      const safeCue = clampTablePoint(clickedPt, 0.5);
      if (isCollabOnline) {
        sendWs({ type: 'bida_place_cue', x: safeCue.x, y: safeCue.y });
      } else {
        const next = applyPlaceCueBall(activeMatch, safeCue.x, safeCue.y);
        setMatch(next);
        setStatusHint(next.lastEvent);
      }
      setP1(null);
      setP2(null);
      setAimTarget('p1');
      return;
    }

    if (!activeCueBall) return;

    if (aimTarget === 'p1' || p1 === null) {
      const clampedP1 = clampPointNearCueBall(clickedPt, activeCueBall);
      const wasClamped = Math.hypot(clampedP1.x - clickedPt.x, clampedP1.y - clickedPt.y) > 0.5;
      setP1(clampedP1);
      setAimTarget('p2');
      setStatusHint(
        wasClamped
          ? `Da neo P1 (${clampedP1.x.toFixed(1)}, ${clampedP1.y.toFixed(1)}) vao vong gan bi (${MAX_P1_RADIUS.toFixed(0)}u). Click bat ky trong hoac ngoai ban de dat P2!`
          : `Da dat P1 (${clampedP1.x.toFixed(1)}, ${clampedP1.y.toFixed(1)}) gan bi. Click bat ky trong hoac ngoai ban de cast line P2 -> P1!`,
      );
      emitAimPreview({ p1: clampedP1, p2, power, charging: false }, true);
      return;
    }

    // Place P2 anywhere inside or outside the table to cast line FROM P2 THROUGH P1
    const cleanP2 = sanitizeAimTailPoint(clickedPt);
    const outsideTag = isPointInsideCloth(cleanP2) ? '' : ' [NGOAI BAN]';
    setP2(cleanP2);
    setStatusHint(
      `Da dat P2(${cleanP2.x.toFixed(1)},${cleanP2.y.toFixed(1)})${outsideTag} -> P1(${p1.x.toFixed(1)},${p1.y.toFixed(1)}). Giu nut luc 1-100 hoac SPACE de ban!`,
    );
    emitAimPreview({ p1, p2: cleanP2, power, charging: false }, true);
  };

  /**
   * @brief Nudges either `P1` (clamped near cue ball) or `P2` (anywhere inside/outside table) by small delta units.
   * @param dx Horizontal delta in table units.
   * @param dy Vertical delta in table units.
   */
  const nudgeActiveMarker = (dx: number, dy: number) => {
    if (!canControl || !activeCueBall) return;
    if (aimTarget === 'p1') {
      const base = p1 ?? { x: activeCueBall.x + 4, y: activeCueBall.y };
      const nextP1 = clampPointNearCueBall({ x: base.x + dx, y: base.y + dy }, activeCueBall);
      setP1(nextP1);
      emitAimPreview({ p1: nextP1, p2, power, charging: false }, true);
    } else if (p2) {
      const nextP2 = sanitizeAimTailPoint({ x: p2.x + dx, y: p2.y + dy });
      setP2(nextP2);
      emitAimPreview({ p1, p2: nextP2, power, charging: false }, true);
    }
  };

  /**
   * @brief Resets the active rack (switching between Pool/Libre or Co-op/PvP cleanly).
   * @param nextMode Target rule variant.
   * @param nextCollab Target collaboration mode.
   */
  const handleResetMatch = (nextMode: BidaGameMode, nextCollab?: BidaCollabMode) => {
    setAnimFrames(null);
    setAnimIdx(0);
    setP1(null);
    setP2(null);
    setAimTarget('p1');
    setPower(50);
    setWsError(null);

    if (isCollabOnline) {
      const roomCollab: BidaCollabMode = nextCollab && nextCollab !== 'solo' ? nextCollab : collabPref;
      setCollabPref(roomCollab === 'pvp' ? 'pvp' : 'coop');
      sendWs({
        type: 'bida_reset',
        mode: nextMode,
        collabMode: roomCollab,
        libreTargetScore: libreTargetPref,
      });
    } else {
      const nextMatch = createInitialBidaMatch(nextMode, 'solo', libreTargetPref);
      setMatch(nextMatch);
      setStatusHint(nextMatch.lastEvent);
    }
  };

  const asciiSpanRuns = useMemo(() => {
    const grid = buildAsciiTableGrid({
      mode: activeMatch.mode,
      balls: displayedBalls,
      cueBallId: activeMatch.activeCueBallId,
      p1: visibleAim.p1,
      p2: visibleAim.p2,
      showP1Zone: canControl && !isAnimating && !activeMatch.needsCuePlacement && (aimTarget === 'p1' || !p1),
    });
    return grid.map((row) => {
      const runs: Array<{ text: string; kind: AsciiCellKind }> = [];
      for (const cell of row) {
        const last = runs[runs.length - 1];
        if (last && last.kind === cell.kind) {
          last.text += cell.ch;
        } else {
          runs.push({ text: cell.ch, kind: cell.kind });
        }
      }
      return runs;
    });
  }, [
    activeMatch.mode,
    activeMatch.activeCueBallId,
    activeMatch.needsCuePlacement,
    displayedBalls,
    visibleAim.p1,
    visibleAim.p2,
    canControl,
    isAnimating,
    aimTarget,
    p1,
  ]);

  const handleCopyInviteLink = async () => {
    const code = roomCodeInput || connectedRoom?.roomId || '';
    if (!code) return;
    const tabId = activeMatch.mode === 'libre' ? 'file-page-bida-libre' : 'file-page-bida-pool';
    const inviteUrl = `${window.location.origin}/?tab=${tabId}&bidaRoom=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setStatusHint(`Da copy link moi Collab: ${inviteUrl}`);
      onNotify?.({
        kind: 'message',
        source: `Bida #${code}`,
        sender: currentUser?.displayName ?? 'Bida',
        message: 'Copied Collab invite URL to clipboard.',
        timestamp: new Date().toISOString(),
      });
    } catch {
      setStatusHint(`Ma phong Collab: ${code}`);
    }
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !isCollabOnline) return;
    setChatInput('');
    sendWs({ type: 'bida_chat', text });
  };

  const outerShaftDots = useMemo(() => {
    if (!visibleAim.p1 || !visibleAim.p2 || !castDir) return [];
    const dist = Math.hypot(visibleAim.p1.x - visibleAim.p2.x, visibleAim.p1.y - visibleAim.p2.y);
    const steps = Math.min(18, Math.max(4, Math.round(dist / 4)));
    const dots: Array<{ leftPct: number; topPct: number }> = [];
    for (let i = 1; i < steps; i += 1) {
      const t = i / steps;
      const sample = {
        x: visibleAim.p2.x + (visibleAim.p1.x - visibleAim.p2.x) * t,
        y: visibleAim.p2.y + (visibleAim.p1.y - visibleAim.p2.y) * t,
      };
      if (!isPointInsideCloth(sample)) {
        dots.push(tablePointToRelativePercent(sample));
      }
    }
    return dots;
  }, [visibleAim.p1, visibleAim.p2, castDir]);

  const outerP1Pct = useMemo(
    () => (visibleAim.p1 && !isPointInsideCloth(visibleAim.p1) ? tablePointToRelativePercent(visibleAim.p1) : null),
    [visibleAim.p1],
  );
  const outerP2Pct = useMemo(
    () => (visibleAim.p2 && !isPointInsideCloth(visibleAim.p2) ? tablePointToRelativePercent(visibleAim.p2) : null),
    [visibleAim.p2],
  );

  const readyToCharge = Boolean(p1 && p2 && castDir && canControl && !activeMatch.needsCuePlacement);

  return (
    <div
      onClick={handleAimClick}
      className="flex h-full flex-col overflow-y-auto bg-base-100 p-3 font-mono text-xs text-base-content space-y-3"
    >
      {/* Top Toolbar: Mode Switch + Collab Room Controls */}
      <div
        data-bida-no-aim="true"
        className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-200/70 px-3 py-2"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 font-bold text-primary">
            <UiIcon icon={Target} ascii="[BIDA]" className="h-4 w-4" />
            <span>BIDA // ASCII TERMINAL</span>
          </span>

          <div className="join">
            <button
              type="button"
              onClick={() => handleResetMatch('pool')}
              className={`btn btn-xs join-item h-6 min-h-0 px-2.5 text-[11px] ${
                activeMatch.mode === 'pool' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              [8-BALL POOL / LO]
            </button>
            <button
              type="button"
              onClick={() => handleResetMatch('libre')}
              className={`btn btn-xs join-item h-6 min-h-0 px-2.5 text-[11px] ${
                activeMatch.mode === 'libre' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              [CAROM LIBRE / PHANG]
            </button>
          </div>

          {activeMatch.mode === 'libre' && (
            <select
              aria-label="Libre Target Score"
              value={libreTargetPref}
              onChange={(e) => setLibreTargetPref(Number(e.target.value))}
              className="select select-xs h-6 min-h-0 rounded-sm border-base-300 bg-base-100 text-[10px]"
            >
              <option value={10}>Target: 10 pts</option>
              <option value={15}>Target: 15 pts</option>
              <option value={25}>Target: 25 pts</option>
            </select>
          )}
        </div>

        {/* Collab Room Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <UiStatusDot active={isCollabOnline} tone="success" pulse={isCollabOnline} />
          <span className="text-[10px] opacity-80">
            {isCollabOnline
              ? `COLLAB #${connectedRoom.roomId} (${clientRole.toUpperCase()})`
              : wsStatus === 'connecting'
                ? 'CONNECTING...'
                : 'SOLO OFFLINE'}
          </span>

          <UiDivider orientation="vertical" className="h-4 w-px bg-base-300 mx-0.5" />

          <select
            aria-label="Collab Mode"
            value={collabPref}
            onChange={(e) => {
              const nextC = e.target.value as 'coop' | 'pvp';
              setCollabPref(nextC);
              if (isCollabOnline) {
                handleResetMatch(activeMatch.mode, nextC);
              }
            }}
            className="select select-xs h-6 min-h-0 rounded-sm border-base-300 bg-base-100 text-[10px]"
          >
            <option value="coop">Co-op (Cung ban)</option>
            <option value="pvp">PvP 1v1 (Theo luot)</option>
          </select>

          <input
            type="text"
            value={roomCodeInput}
            onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
            placeholder="ROOM CODE"
            className="input input-xs h-6 w-24 rounded-sm border-base-300 bg-base-100 text-[10px] uppercase"
          />

          <button
            type="button"
            onClick={() => connectRoom(roomCodeInput || generateRoomCode())}
            className="btn btn-xs btn-info h-6 min-h-0 gap-1 px-2 text-[10px]"
            title="Vao hoac tao phong Collab"
          >
            <UiIcon icon={Wifi} ascii="[WS]" className="h-3 w-3" />
            <span>{isCollabOnline ? 'Switch' : 'Collab'}</span>
          </button>

          {!isCollabOnline ? (
            <button
              type="button"
              onClick={() => connectRoom(generateRoomCode())}
              className="btn btn-xs btn-ghost h-6 min-h-0 gap-1 px-2 text-[10px] border border-base-300"
            >
              <UiIcon icon={Users} ascii="[+RM]" className="h-3 w-3" />
              <span>New Room</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void handleCopyInviteLink()}
                className="btn btn-xs btn-ghost h-6 min-h-0 gap-1 px-2 text-[10px] border border-base-300"
                title="Copy link moi ban be"
              >
                <UiIcon icon={Copy} ascii="[LNK]" className="h-3 w-3" />
                <span>Invite</span>
              </button>
              <button
                type="button"
                onClick={disconnectRoom}
                className="btn btn-xs btn-ghost h-6 min-h-0 gap-1 px-2 text-[10px] text-error border border-error/40"
              >
                <UiIcon icon={WifiOff} ascii="[OFF]" className="h-3 w-3" />
                <span>Leave</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => handleResetMatch(activeMatch.mode)}
            className="btn btn-xs btn-ghost h-6 min-h-0 gap-1 px-2 text-[10px] border border-base-300"
            title="Xep lai ban bi moi"
          >
            <UiIcon icon={RotateCcw} ascii="[RST]" className="h-3 w-3" />
            <span>Reset Rack</span>
          </button>
        </div>
      </div>

      {wsError && (
        <div
          data-bida-no-aim="true"
          className="rounded-sm border border-error/60 bg-error/10 px-3 py-1.5 text-[11px] text-error"
        >
          [ERR] {wsError}
        </div>
      )}

      {/* Scoreboard & Active Turn HUD */}
      <div data-bida-no-aim="true" className="grid grid-cols-1 md:grid-cols-3 gap-2">
        <div
          className={`rounded-sm border px-3 py-1.5 ${
            activeMatch.activeSeat === 1 && activeMatch.status === 'playing'
              ? 'border-primary bg-primary/10'
              : 'border-base-300 bg-base-200/40'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span>
              {activeMatch.collabMode === 'pvp' ? 'SEAT 1 (W)' : 'TEAM / P1 (W)'}
              {connectedRoom?.seat1 ? ` - ${connectedRoom.seat1.displayName}` : ''}
            </span>
            <span className="text-primary">
              {activeMatch.mode === 'pool'
                ? `${activeMatch.seat1Score} potted`
                : `${activeMatch.seat1Score}/${activeMatch.libreTargetScore} pts`}
            </span>
          </div>
          <div className="text-[10px] opacity-75">
            {activeMatch.mode === 'pool'
              ? `Group: ${activeMatch.seat1PoolGroup ? activeMatch.seat1PoolGroup.toUpperCase() : 'OPEN'}`
              : `Run: ${activeMatch.seat1Run} | High Run: ${activeMatch.highRun}`}
          </div>
        </div>

        <div className="rounded-sm border border-base-300 bg-base-200/40 px-3 py-1.5 text-center space-y-0.5">
          <div className="text-[11px] font-bold text-info">
            {activeMatch.status === 'finished'
              ? activeMatch.winnerSeat === 0
                ? '[ WINNER: CO-OP TEAM ]'
                : activeMatch.winnerSeat
                  ? `[ WINNER: SEAT ${activeMatch.winnerSeat} ]`
                  : '[ GAME OVER ]'
              : activeMatch.needsCuePlacement
                ? `[ BALL-IN-HAND: CLICK TABLE TO PLACE W ]`
                : `[ TURN: SEAT ${activeMatch.activeSeat} | CUE: ${activeMatch.activeCueBallId === 16 ? 'Y' : 'W'} | SHOT #${activeMatch.shotCount + 1} ]`}
          </div>
          <div className="truncate text-[10px] opacity-75">
            <StealthText text={statusHint} />
          </div>
        </div>

        <div
          className={`rounded-sm border px-3 py-1.5 ${
            activeMatch.activeSeat === 2 && activeMatch.status === 'playing'
              ? 'border-warning bg-warning/10'
              : 'border-base-300 bg-base-200/40'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span>
              {activeMatch.collabMode === 'pvp'
                ? `SEAT 2 (${activeMatch.mode === 'libre' ? 'Y' : 'W'})`
                : 'CO-OP / SEAT 2'}
              {connectedRoom?.seat2 ? ` - ${connectedRoom.seat2.displayName}` : ''}
            </span>
            <span className="text-warning">
              {activeMatch.mode === 'pool'
                ? `${activeMatch.seat2Score} potted`
                : `${activeMatch.seat2Score}/${activeMatch.libreTargetScore} pts`}
            </span>
          </div>
          <div className="text-[10px] opacity-75">
            {activeMatch.mode === 'pool'
              ? `Group: ${activeMatch.seat2PoolGroup ? activeMatch.seat2PoolGroup.toUpperCase() : 'OPEN'}`
              : `Run: ${activeMatch.seat2Run} | Mode: ${activeMatch.collabMode.toUpperCase()}`}
          </div>
        </div>
      </div>

      {/* Main Pure-ASCII Table Viewport & Outer Free-Aiming Apron */}
      <div
        className={`flex flex-col items-center rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2.5 overflow-x-auto ${
          canControl ? 'cursor-crosshair' : 'cursor-default'
        }`}
      >
        <div className="text-[10px] opacity-65 select-none">
          [ AIM STAGE: CLICK BAT KY TRONG HOAC NGOAI BAN DE DAT P1 / P2 ]
        </div>
        <div className="px-14 py-8 overflow-visible">
          <div className="relative inline-block rounded-sm border border-base-300 bg-base-100 p-1">
            <pre
              ref={tablePreRef}
              style={{
                width: `${ASCII_TOTAL_COLS}ch`,
                minWidth: `${ASCII_TOTAL_COLS}ch`,
              }}
              className={`m-0 select-none bg-base-100 font-mono text-[13px] leading-[1.2] ${
                canControl ? 'cursor-crosshair' : 'cursor-default'
              }`}
              aria-label="ASCII Billiards Table"
            >
              {asciiSpanRuns.map((runs, rIdx) => (
                <div key={rIdx} className="whitespace-pre">
                  {runs.map((run, cIdx) => (
                    <span key={cIdx} className={CELL_TONE_CLASS[run.kind]}>
                      {run.text}
                    </span>
                  ))}
                </div>
              ))}
            </pre>

            {/* Pure-ASCII Outer Markers & Cue Shaft Extension when P1/P2 sit outside the cushions */}
            <div className="pointer-events-none absolute inset-0 overflow-visible" aria-hidden="true">
              {outerShaftDots.map((dot, idx) => (
                <span
                  key={idx}
                  className="absolute -translate-x-1/2 -translate-y-1/2 font-mono text-[13px] font-bold text-warning"
                  style={{ left: `${dot.leftPct}%`, top: `${dot.topPct}%` }}
                >
                  :
                </span>
              ))}
              {outerP2Pct && (
                <span
                  className="absolute -translate-x-1/2 -translate-y-1/2 rounded-xs border border-warning/70 bg-warning/25 px-1 font-mono text-[11px] font-bold text-warning"
                  style={{ left: `${outerP2Pct.leftPct}%`, top: `${outerP2Pct.topPct}%` }}
                >
                  [2]
                </span>
              )}
              {outerP1Pct && (
                <span
                  className="absolute -translate-x-1/2 -translate-y-1/2 rounded-xs border border-info/70 bg-info/25 px-1 font-mono text-[11px] font-bold text-info"
                  style={{ left: `${outerP1Pct.leftPct}%`, top: `${outerP1Pct.topPct}%` }}
                >
                  [1]
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Aiming Step Selector + Sub-Unit Nudge + Hold-to-Charge 1-100 Control Bar */}
        <div
          data-bida-no-aim="true"
          className="flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-100 px-3 py-2 cursor-default"
        >
          {/* Left: P1 / P2 selection & fine adjustment */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={!canControl || activeMatch.needsCuePlacement}
              onClick={() => setAimTarget('p1')}
              className={`btn btn-xs h-7 min-h-0 px-2 text-[10px] ${
                aimTarget === 'p1' ? 'btn-info' : 'btn-ghost border border-base-300'
              }`}
            >
              [1: P1 GAN BI] {p1 ? `(${p1.x.toFixed(1)},${p1.y.toFixed(1)})` : '(unset)'}
            </button>

            <button
              type="button"
              disabled={!canControl || activeMatch.needsCuePlacement || !p1}
              onClick={() => setAimTarget('p2')}
              className={`btn btn-xs h-7 min-h-0 px-2 text-[10px] ${
                aimTarget === 'p2' ? 'btn-warning' : 'btn-ghost border border-base-300'
              }`}
            >
              [2: P2 CAST TAIL] {p2 ? `(${p2.x.toFixed(1)},${p2.y.toFixed(1)})` : '(unset)'}
            </button>

            <button
              type="button"
              disabled={!canControl}
              onClick={() => {
                setP1(null);
                setP2(null);
                setAimTarget('p1');
                emitAimPreview({ p1: null, p2: null, power: 0, charging: false }, true);
              }}
              className="btn btn-xs btn-ghost h-7 min-h-0 px-2 text-[10px] border border-base-300"
            >
              [CLEAR]
            </button>

            {/* Micro-nudge buttons for surgical aiming */}
            <div className="flex items-center gap-0.5 pl-1">
              <button
                type="button"
                disabled={!canControl || (aimTarget === 'p1' ? !activeCueBall : !p2)}
                onClick={() => nudgeActiveMarker(-0.6, 0)}
                className="btn btn-xs btn-ghost h-6 w-6 p-0 border border-base-300"
                title="Nudge Left (-0.6u)"
              >
                &lt;
              </button>
              <button
                type="button"
                disabled={!canControl || (aimTarget === 'p1' ? !activeCueBall : !p2)}
                onClick={() => nudgeActiveMarker(0, -0.6)}
                className="btn btn-xs btn-ghost h-6 w-6 p-0 border border-base-300"
                title="Nudge Up (-0.6u)"
              >
                ^
              </button>
              <button
                type="button"
                disabled={!canControl || (aimTarget === 'p1' ? !activeCueBall : !p2)}
                onClick={() => nudgeActiveMarker(0, 0.6)}
                className="btn btn-xs btn-ghost h-6 w-6 p-0 border border-base-300"
                title="Nudge Down (+0.6u)"
              >
                v
              </button>
              <button
                type="button"
                disabled={!canControl || (aimTarget === 'p1' ? !activeCueBall : !p2)}
                onClick={() => nudgeActiveMarker(0.6, 0)}
                className="btn btn-xs btn-ghost h-6 w-6 p-0 border border-base-300"
                title="Nudge Right (+0.6u)"
              >
                &gt;
              </button>
            </div>
          </div>

          {/* Right: Live Power 1-100 Gauge & Hold Trigger Button */}
          <div className="flex flex-1 min-w-[260px] items-center gap-2.5">
            <div className="flex-1 space-y-0.5">
              <div className="flex items-center justify-between text-[10px]">
                <span>
                  {castAngleDeg !== null ? `CAST P2->P1: ${castAngleDeg} deg` : 'CAST: Wait P1 + P2'}
                </span>
                <span className="font-bold">
                  PWR {visibleAim.charging ? visibleAim.power : power}/100
                </span>
              </div>
              <UiProgressBar
                value={visibleAim.charging ? visibleAim.power : power}
                max={100}
                width={20}
                tone={
                  (visibleAim.charging ? visibleAim.power : power) >= 80
                    ? 'error'
                    : (visibleAim.charging ? visibleAim.power : power) >= 45
                      ? 'warning'
                      : 'success'
                }
                showPercent={false}
              />
            </div>

            <button
              type="button"
              disabled={!readyToCharge}
              onPointerDown={(e) => {
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore if unsupported in test env
                }
                startCharging();
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                releaseAndShoot();
              }}
              onPointerCancel={() => cancelCharging()}
              className={`btn btn-sm h-9 px-3 text-[11px] font-bold select-none ${
                isCharging
                  ? 'btn-error animate-pulse'
                  : readyToCharge
                    ? 'btn-success'
                    : 'btn-disabled opacity-50'
              }`}
              title="Nhan giu de nap luc 1-100 roi tha ra de danh (hoac giu phim SPACE)"
            >
              <UiIcon icon={Crosshair} ascii="[HIT]" className="h-3.5 w-3.5" />
              <span>
                {isCharging
                  ? `THA DE BAN (${power})`
                  : 'GIU LUC 1-100 (SPACE)'}
              </span>
            </button>
          </div>
        </div>

        {/* Ball Legend & Instructions */}
        <div
          data-bida-no-aim="true"
          className="flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 text-[10px] opacity-75 cursor-default"
        >
          <span>
            1. Click gan bi {activeMatch.activeCueBallId === 16 ? 'Y' : 'W'} dat <strong>[1]</strong> | 2. Click bat ky (trong/ngoai ban) dat <strong>[2]</strong> (cast tia <strong>2 &gt; 1</strong>) | 3. Giu nut luc <strong>1-100</strong> / <strong>SPACE</strong> roi tha!
          </span>
          <span>
            {activeMatch.mode === 'pool'
              ? 'W:Cue | 1-7:Solids | 8:Eight | a-g:Stripes(9-15) | O:Pocket'
              : 'W:White | Y:Yellow | R:Red | Cham du 2 bi = +1 diem'}
          </span>
        </div>
      </div>

      {/* Bottom Panels: Collab Room & Play-by-Play Log */}
      <div data-bida-no-aim="true" className="grid grid-cols-1 lg:grid-cols-2 gap-3 cursor-default">
        {/* Collab Roster & Room Chat */}
        <div className="rounded-sm border border-base-300 bg-base-200/30 p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
            <span className="font-bold text-[11px] flex items-center gap-1.5">
              <UiIcon icon={Users} ascii="[CLB]" className="h-3.5 w-3.5 text-info" />
              <span>
                COLLAB ROOM ({connectedRoom ? `${connectedRoom.participants.length} online` : 'OFFLINE'})
              </span>
            </span>
            {isCollabOnline && (
              <div className="flex flex-wrap gap-1">
                {activeMatch.collabMode === 'pvp' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => sendWs({ type: 'bida_join_seat', seat: 1 })}
                      className={`btn btn-xs h-5 min-h-0 px-1.5 text-[9px] ${clientRole === 'seat1' ? 'btn-primary' : 'btn-ghost border border-base-300'}`}
                    >
                      Seat 1
                    </button>
                    <button
                      type="button"
                      onClick={() => sendWs({ type: 'bida_join_seat', seat: 2 })}
                      className={`btn btn-xs h-5 min-h-0 px-1.5 text-[9px] ${clientRole === 'seat2' ? 'btn-warning' : 'btn-ghost border border-base-300'}`}
                    >
                      Seat 2
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => sendWs({ type: 'bida_join_seat', seat: 'coop' })}
                    className={`btn btn-xs h-5 min-h-0 px-1.5 text-[9px] ${clientRole === 'coop' ? 'btn-success' : 'btn-ghost border border-base-300'}`}
                  >
                    Join Co-op
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => sendWs({ type: 'bida_join_seat', seat: 'spectator' })}
                  className={`btn btn-xs h-5 min-h-0 px-1.5 text-[9px] ${clientRole === 'spectator' ? 'btn-info' : 'btn-ghost border border-base-300'}`}
                >
                  Spectate
                </button>
              </div>
            )}
          </div>

          {!isCollabOnline ? (
            <div className="text-[11px] opacity-70 py-2">
              Bam <strong>New Room</strong> hoac nhap ma phong de choi cung ban be (Co-op / PvP 1v1 / Spectator). Moi thao tac dat P1, P2, line va luc ban se dong bo realtime!
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {connectedRoom.participants.map((p) => (
                  <span
                    key={p.clientId}
                    className="rounded-sm border border-base-300 bg-base-100 px-1.5 py-0.5 text-[10px]"
                  >
                    [{p.role.toUpperCase()}] {p.displayName}
                  </span>
                ))}
              </div>

              <div className="h-24 overflow-y-auto rounded-sm border border-base-300 bg-base-100 p-1.5 space-y-0.5 text-[10px]">
                {connectedRoom.chatMessages.length === 0 ? (
                  <div className="opacity-50">Chua co tin nhan trong phong...</div>
                ) : (
                  connectedRoom.chatMessages.map((m) => (
                    <div key={m.id}>
                      <span className="font-bold text-primary">{m.sender}:</span>{' '}
                      <StealthText text={m.text} />
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSendChat} className="flex gap-1">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Nhan nhanh trong phong bida..."
                  className="input input-xs h-6 flex-1 rounded-sm border-base-300 bg-base-100 text-[10px]"
                />
                <button type="submit" className="btn btn-xs btn-primary h-6 min-h-0 px-2">
                  <UiIcon icon={Send} ascii="[SND]" className="h-3 w-3" />
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Shot & Rules Log */}
        <div className="rounded-sm border border-base-300 bg-base-200/30 p-2.5 space-y-1.5">
          <div className="font-bold text-[11px] border-b border-base-300 pb-1.5">
            MATCH LOG ({activeMatch.logs.length})
          </div>
          <div className="h-36 overflow-y-auto rounded-sm border border-base-300 bg-base-100 p-2 space-y-1 text-[10px]">
            {activeMatch.logs
              .slice()
              .reverse()
              .map((line, idx) => (
                <div key={idx} className="border-b border-base-300/40 pb-0.5 last:border-b-0">
                  <StealthText text={`> ${line}`} />
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
