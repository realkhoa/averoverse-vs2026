/**
 * @file src/pokemon/PokeArena.tsx
 * @brief Interactive 1,025-Pokémon Free-Pick Arena supporting Fair Tiering, Save Presets, Snake/Alternating Draft, AI, Local 2P, and Online PvP.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Copy,
  Play,
  Send,
  Swords,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { AuthUser } from '../../shared/types';
import type {
  PokeArenaBattleAction,
  PokeArenaBattleState,
  PokeArenaClientMessage,
  PokeArenaDraftState,
  PokeArenaPlayMode,
  PokeArenaRoomPhase,
  PokeArenaRoomSnapshot,
  PokeArenaRuleConfig,
  PokeArenaServerEvent,
  PokeArenaSlotConfig,
  PokeArenaTeamPreset,
} from '../../shared/pokeArenaTypes';
import type { IdeNotification } from '../components/NotificationCenter';
import { UiDivider, UiIcon, UiStatusDot } from '../components/StealthPrimitives';
import { buildPokeArenaWebSocketUrl } from '../services/workerApi';
import { StealthText } from '../utils/stealthText';
import { getQueryParam, setQueryParams } from '../utils/urlState';
import {
  chooseAiBattleAction,
  createArenaBattleState,
  maskBattleForViewer,
  submitArenaBattleAction,
} from './pokeArenaBattleEngine';
import {
  ensureStarterPresets,
  generateFairTeamForRules,
  generateSharedDraftPool,
  loadArenaDexCatalog,
  loadArenaPresets,
  pickAiDraftBan,
  pickAiDraftPick,
  type PokeArenaCatalogEntry,
} from './pokeArenaBuilder';
import {
  buildDraftSequence,
  DEFAULT_POKEARENA_RULES,
  sanitizeRuleConfig,
  validateArenaTeam,
  validateSingleDraftPick,
} from './pokeArenaTiers';
import { PokeArenaBattleView } from './arena/PokeArenaBattleView';
import { PokeArenaDraftBoard } from './arena/PokeArenaDraftBoard';
import { PokeArenaRulePanel } from './arena/PokeArenaRulePanel';
import { PokeArenaTeamBuilder } from './arena/PokeArenaTeamBuilder';

const ARENA_GUEST_ID_KEY = 'averoverse_pokearena_guest_id';

/**
 * @brief Retrieves or creates a persistent guest ID used for PokeArena WebSocket seats when signed out.
 * @return Stable guest identifier string.
 */
function getOrCreateArenaGuestId(): string {
  try {
    const existing = localStorage.getItem(ARENA_GUEST_ID_KEY);
    if (existing) return existing;
    const created = `arena-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(ARENA_GUEST_ID_KEY, created);
    return created;
  } catch {
    return 'arena-guest';
  }
}

/**
 * @brief Generates a readable 6-character alphanumeric PokeArena room invite code.
 * @return Uppercase invite code string.
 */
function generateArenaRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)] ?? 'A';
  }
  return out;
}

export interface PokeArenaProps {
  /** Optional signed-in AveroVerse user passed from EditorWell. */
  readonly currentUser?: AuthUser | null;
  /** Optional notification dispatcher for IDE alerts. */
  readonly onNotify?: (notification: Omit<IdeNotification, 'id' | 'read'>) => void;
}

/**
 * @brief Top-level PokeArena workspace combining Rule Configuration, 1,025-Pokémon Teambuilder, Draft Board, and Simultaneous Battle Arena.
 * @param props Current authenticated user and IDE notification callback.
 * @return PokeArena JSX element.
 */
export function PokeArena({ currentUser, onNotify }: PokeArenaProps) {
  const [guestId] = useState<string>(() => getOrCreateArenaGuestId());
  const [catalog, setCatalog] = useState<PokeArenaCatalogEntry[]>([]);
  const [catalogLoading, setCatalogLoading] = useState<boolean>(true);
  const [presets, setPresets] = useState<PokeArenaTeamPreset[]>(() => loadArenaPresets());

  const [playMode, setPlayMode] = useState<PokeArenaPlayMode>(() =>
    getQueryParam('arenaRoom') ? 'online' : 'ai',
  );
  const [lobbySubTab, setLobbySubTab] = useState<'rules' | 'team1' | 'team2'>('team1');
  const [statusNotice, setStatusNotice] = useState<string>(
    'Chọn toàn bộ 1,025 Pokémon, lưu Preset hoặc tùy chỉnh luật Fair để vào trận!',
  );

  // Local AI / 2P Sandbox State
  const [localRules, setLocalRules] = useState<PokeArenaRuleConfig>(() => ({
    ...DEFAULT_POKEARENA_RULES,
    tierSlots: { ...DEFAULT_POKEARENA_RULES.tierSlots },
  }));
  const [localPhase, setLocalPhase] = useState<PokeArenaRoomPhase>('lobby');
  const [localSeat1Team, setLocalSeat1Team] = useState<PokeArenaSlotConfig[]>([]);
  const [localSeat2Team, setLocalSeat2Team] = useState<PokeArenaSlotConfig[]>([]);
  const [localDraft, setLocalDraft] = useState<PokeArenaDraftState | null>(null);
  const [localBattle, setLocalBattle] = useState<PokeArenaBattleState | null>(null);
  const [localWins, setLocalWins] = useState<{ s1: number; s2: number }>({ s1: 0, s2: 0 });
  const [localGameNumber, setLocalGameNumber] = useState<number>(1);
  const [localFirstPickSeat, setLocalFirstPickSeat] = useState<1 | 2>(1);

  // Online Room WebSocket State
  const [roomCodeInput, setRoomCodeInput] = useState<string>(
    () => (getQueryParam('arenaRoom') ?? '').trim().toUpperCase(),
  );
  const [connectedRoom, setConnectedRoom] = useState<PokeArenaRoomSnapshot | null>(null);
  const [clientRole, setClientRole] = useState<'seat1' | 'seat2' | 'spectator'>('spectator');
  const [wsStatus, setWsStatus] = useState<'offline' | 'connecting' | 'connected'>('offline');
  const [wsError, setWsError] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState<string>('');
  const [onlineDraftTeam, setOnlineDraftTeam] = useState<PokeArenaSlotConfig[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const notifyRef = useRef(onNotify);
  notifyRef.current = onNotify;

  // Load 1,025-Pokémon static catalog & seed starter presets once
  useEffect(() => {
    let active = true;
    void loadArenaDexCatalog().then((loaded) => {
      if (!active) return;
      setCatalog(loaded);
      const seeded = ensureStarterPresets(loaded);
      setPresets(seeded);
      const defaultSeat1 =
        seeded.find((p) => validateArenaTeam(p.slots, DEFAULT_POKEARENA_RULES, 1).valid)?.slots ??
        generateFairTeamForRules(loaded, DEFAULT_POKEARENA_RULES, 1);
      setLocalSeat1Team((prev) => (prev.length > 0 ? prev : defaultSeat1));
      setOnlineDraftTeam((prev) => (prev.length > 0 ? prev : defaultSeat1));
      setLocalSeat2Team((prev) =>
        prev.length > 0 ? prev : generateFairTeamForRules(loaded, DEFAULT_POKEARENA_RULES, 2),
      );
      setCatalogLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  /**
   * @brief Sends a JSON command payload over the active PokeArena WebSocket.
   * @param msg Typed client message.
   */
  const sendWs = useCallback((msg: PokeArenaClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  /**
   * @brief Connects to an online PokeArena Durable Object room over WebSocket.
   * @param targetRoomCode Normalized room slug.
   */
  const connectRoom = useCallback(
    (targetRoomCode: string) => {
      const cleanRoom = targetRoomCode.trim().toUpperCase().slice(0, 24) || generateArenaRoomCode();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setPlayMode('online');
      setWsStatus('connecting');
      setWsError(null);
      setRoomCodeInput(cleanRoom);
      setQueryParams({ arenaRoom: cleanRoom });

      const ws = new WebSocket(buildPokeArenaWebSocketUrl(cleanRoom, guestId));
      wsRef.current = ws;

      ws.onopen = () => {
        setWsStatus('connected');
        setStatusNotice(`Đã kết nối phòng PokeArena #${cleanRoom}.`);
      };

      ws.onmessage = (evt) => {
        try {
          const payload = JSON.parse(String(evt.data)) as PokeArenaServerEvent;
          if (payload.type === 'arena_room_sync') {
            setConnectedRoom(payload.room);
            setClientRole(payload.clientRole);
            setWsError(null);
            setStatusNotice(payload.room.lastEvent);
            const myServerSlots =
              payload.clientRole === 'seat1'
                ? payload.room.seat1Slots
                : payload.clientRole === 'seat2'
                  ? payload.room.seat2Slots
                  : null;
            if (myServerSlots && myServerSlots.length > 0) {
              setOnlineDraftTeam(myServerSlots);
            }
          } else if (payload.type === 'arena_chat_msg') {
            setConnectedRoom((prev) =>
              prev
                ? {
                    ...prev,
                    chatMessages: [...prev.chatMessages.slice(-39), payload.message],
                  }
                : prev,
            );
          } else if (payload.type === 'arena_error') {
            setWsError(payload.error);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        setWsError('Lỗi kết nối WebSocket PokeArena.');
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
    setQueryParams({ arenaRoom: null });
    setStatusNotice('Đã rời phòng PokeArena Online.');
  }, []);

  // Auto-connect if `?arenaRoom=` is present in URL on mount
  useEffect(() => {
    const initRoom = (getQueryParam('arenaRoom') ?? '').trim().toUpperCase();
    if (initRoom) {
      connectRoom(initRoom);
    }
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connectRoom]);

  // Keep local AI Draft progression responsive whenever it's Seat 2 (AI)'s turn
  useEffect(() => {
    if (playMode !== 'ai' || localPhase !== 'draft' || !localDraft || catalog.length === 0) return;
    const step = localDraft.sequence[localDraft.stepCursor];
    if (!step) {
      // Once picks finish, AI validates & locks its side automatically
      if (!localDraft.seat2Ready) {
        const timer = window.setTimeout(() => {
          setLocalDraft((prev) => (prev ? { ...prev, seat2Ready: true } : prev));
        }, 250);
        return () => window.clearTimeout(timer);
      }
      return;
    }
    if (step.seat !== 2) return;

    const timer = window.setTimeout(() => {
      setLocalDraft((prev) => {
        if (!prev) return prev;
        const curStep = prev.sequence[prev.stepCursor];
        if (!curStep || curStep.seat !== 2) return prev;
        if (curStep.phase === 'ban') {
          const ban = pickAiDraftBan(catalog, localRules, prev.bans, prev.sharedPoolSlots);
          if (!ban) {
            return { ...prev, stepCursor: prev.stepCursor + 1 };
          }
          setStatusNotice(`🤖 AI Bot đã Cấm ${ban.name.toUpperCase()}!`);
          return {
            ...prev,
            bans: [...prev.bans, ban.dexId],
            banDetails: [...prev.banDetails, { seat: 2, dexId: ban.dexId, name: ban.name }],
            stepCursor: prev.stepCursor + 1,
          };
        }
        const pick = pickAiDraftPick(
          catalog,
          localRules,
          2,
          prev.seat2Picks,
          prev.seat1Picks,
          prev.bans,
          prev.sharedPoolSlots,
        );
        if (!pick) return prev;
        setStatusNotice(`🤖 AI Bot đã chọn ${pick.name.toUpperCase()} (${pick.tier}).`);
        return {
          ...prev,
          seat2Picks: [...prev.seat2Picks, pick],
          stepCursor: prev.stepCursor + 1,
        };
      });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [playMode, localPhase, localDraft, catalog, localRules]);

  // Keep local AI Battle actions responsive right after player acts or AI needs forced switch
  useEffect(() => {
    if (playMode !== 'ai' || localPhase !== 'battle' || !localBattle || localBattle.phase === 'finished') return;
    const aiNeedsAction =
      (localBattle.phase === 'preview' && !localBattle.p2.leadChosen) ||
      (localBattle.p2.needsForcedSwitch && !localBattle.p2.pendingAction) ||
      (!localBattle.p1.needsForcedSwitch &&
        !localBattle.p2.needsForcedSwitch &&
        localBattle.p1.pendingAction !== null &&
        localBattle.p2.pendingAction === null);

    if (!aiNeedsAction) return;

    const timer = window.setTimeout(() => {
      setLocalBattle((prev) => {
        if (!prev || prev.phase === 'finished') return prev;
        const aiAct = chooseAiBattleAction(prev, 2, localRules);
        const res = submitArenaBattleAction(prev, 2, aiAct, localRules);
        if (res.state.phase === 'finished' && res.state.winnerSeat) {
          setLocalWins((w) => ({
            s1: w.s1 + (res.state.winnerSeat === 1 ? 1 : 0),
            s2: w.s2 + (res.state.winnerSeat === 2 ? 1 : 0),
          }));
        }
        return res.state;
      });
    }, 280);

    return () => window.clearTimeout(timer);
  }, [playMode, localPhase, localBattle, localRules]);

  // Local Match Starter (Blind Preset OR Draft Modes)
  const handleStartLocalMatch = (isNextGame = false) => {
    if (catalog.length === 0) return;
    setWsError(null);

    const rules = sanitizeRuleConfig(localRules);
    const nextGameNum = isNextGame ? localGameNumber + 1 : 1;
    const resolvedFirst: 1 | 2 = isNextGame
      ? localFirstPickSeat === 1
        ? 2
        : 1
      : rules.firstPickPolicy === 'coin_flip'
        ? Math.random() < 0.5
          ? 1
          : 2
        : rules.firstPickPolicy === 'seat1_first'
          ? 1
          : 2;

    if (!isNextGame) {
      setLocalWins({ s1: 0, s2: 0 });
    }
    setLocalGameNumber(nextGameNum);
    setLocalFirstPickSeat(resolvedFirst);

    if (rules.draftMode === 'blind_preset') {
      const check1 = validateArenaTeam(localSeat1Team, rules, 1);
      if (!check1.valid) {
        setWsError(`Đội Seat 1 chưa hợp lệ: ${check1.errors[0]}`);
        setLobbySubTab('team1');
        return;
      }

      let seat2ReadyTeam = localSeat2Team;
      if (playMode === 'ai') {
        const oppCheck = validateArenaTeam(localSeat2Team, rules, 2);
        if (!oppCheck.valid) {
          seat2ReadyTeam = generateFairTeamForRules(catalog, rules, 2);
          setLocalSeat2Team(seat2ReadyTeam);
        }
      } else {
        const check2 = validateArenaTeam(localSeat2Team, rules, 2);
        if (!check2.valid) {
          setWsError(`Đội Seat 2 chưa hợp lệ: ${check2.errors[0]}`);
          setLobbySubTab('team2');
          return;
        }
      }

      const battle = createArenaBattleState({
        rules,
        seat1OwnerId: 'local-seat1',
        seat1DisplayName: currentUser?.displayName ?? 'Player 1',
        seat1Slots: localSeat1Team,
        seat2OwnerId: playMode === 'ai' ? 'ai-bot' : 'local-seat2',
        seat2DisplayName: playMode === 'ai' ? 'AI Arena Bot' : 'Player 2',
        seat2Slots: seat2ReadyTeam,
      });
      setLocalDraft(null);
      setLocalBattle(battle);
      setLocalPhase('battle');
      setStatusNotice(`⚔ Ván #${nextGameNum} bắt đầu (${rules.tierMode}) — Chọn Lead ra sân!`);
      return;
    }

    // Draft flow (Snake, Alternating, Shared Random Pool)
    const sharedPool =
      rules.draftMode === 'shared_random_pool' ? generateSharedDraftPool(catalog, rules) : undefined;
    const sequence = buildDraftSequence(rules, resolvedFirst);
    setLocalBattle(null);
    setLocalDraft({
      firstPickSeat: resolvedFirst,
      coinFlipWinner: rules.firstPickPolicy === 'coin_flip' ? resolvedFirst : null,
      sequence,
      stepCursor: 0,
      bans: [],
      banDetails: [],
      seat1Picks: [],
      seat2Picks: [],
      seat1Ready: false,
      seat2Ready: false,
      sharedPoolSlots: sharedPool,
    });
    setLocalPhase('draft');
    setStatusNotice(
      rules.firstPickPolicy === 'coin_flip'
        ? `🪙 Coin Flip: Seat ${resolvedFirst} thắng quyền chọn trước!`
        : `Draft bắt đầu: Seat ${resolvedFirst} chọn trước!`,
    );
  };

  const handleLocalDraftBan = (seat: 1 | 2, dexId: number, name: string) => {
    setLocalDraft((prev) => {
      if (!prev) return prev;
      const step = prev.sequence[prev.stepCursor];
      if (!step || step.phase !== 'ban' || step.seat !== seat || prev.bans.includes(dexId)) return prev;
      return {
        ...prev,
        bans: [...prev.bans, dexId],
        banDetails: [...prev.banDetails, { seat, dexId, name }],
        stepCursor: prev.stepCursor + 1,
      };
    });
  };

  const handleLocalDraftPick = (seat: 1 | 2, slot: PokeArenaSlotConfig) => {
    setLocalDraft((prev) => {
      if (!prev) return prev;
      const step = prev.sequence[prev.stepCursor];
      if (!step || step.phase !== 'pick' || step.seat !== seat) return prev;
      const current = seat === 1 ? prev.seat1Picks : prev.seat2Picks;
      const opp = seat === 1 ? prev.seat2Picks : prev.seat1Picks;
      const sharedIds = prev.sharedPoolSlots?.length
        ? new Set(prev.sharedPoolSlots.map((s) => s.dexId))
        : undefined;
      const val = validateSingleDraftPick(slot, current, localRules, seat, opp, prev.bans, sharedIds);
      if (!val.ok) {
        setWsError(val.reason ?? 'Pick không hợp lệ.');
        return prev;
      }
      setWsError(null);
      return {
        ...prev,
        seat1Picks: seat === 1 ? [...prev.seat1Picks, slot] : prev.seat1Picks,
        seat2Picks: seat === 2 ? [...prev.seat2Picks, slot] : prev.seat2Picks,
        stepCursor: prev.stepCursor + 1,
      };
    });
  };

  const handleLocalDraftUpdateSlot = (seat: 1 | 2, index: number, slot: PokeArenaSlotConfig) => {
    setLocalDraft((prev) => {
      if (!prev) return prev;
      const target = seat === 1 ? [...prev.seat1Picks] : [...prev.seat2Picks];
      if (!target[index]) return prev;
      target[index] = slot;
      return {
        ...prev,
        seat1Picks: seat === 1 ? target : prev.seat1Picks,
        seat2Picks: seat === 2 ? target : prev.seat2Picks,
        seat1Ready: seat === 1 ? false : prev.seat1Ready,
        seat2Ready: seat === 2 ? false : prev.seat2Ready,
      };
    });
  };

  const handleLocalDraftReady = (seat: 1 | 2, ready: boolean) => {
    setLocalDraft((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        seat1Ready: seat === 1 ? ready : prev.seat1Ready,
        seat2Ready: seat === 2 ? ready : prev.seat2Ready,
      };
      if (next.seat1Ready && next.seat2Ready) {
        const battle = createArenaBattleState({
          rules: localRules,
          seat1OwnerId: 'local-seat1',
          seat1DisplayName: currentUser?.displayName ?? 'Player 1',
          seat1Slots: next.seat1Picks,
          seat2OwnerId: playMode === 'ai' ? 'ai-bot' : 'local-seat2',
          seat2DisplayName: playMode === 'ai' ? 'AI Arena Bot' : 'Player 2',
          seat2Slots: next.seat2Picks,
        });
        setLocalSeat1Team(next.seat1Picks);
        setLocalSeat2Team(next.seat2Picks);
        setLocalBattle(battle);
        setLocalPhase('battle');
        setStatusNotice('⚔ Draft hoàn tất! Vào Team Preview chọn Lead!');
      }
      return next;
    });
  };

  const handleLocalBattleAction = (seat: 1 | 2, action: PokeArenaBattleAction) => {
    setLocalBattle((prev) => {
      if (!prev) return prev;
      const res = submitArenaBattleAction(prev, seat, action, localRules);
      if (!res.accepted) {
        setWsError(res.error ?? 'Lệnh không hợp lệ.');
        return prev;
      }
      setWsError(null);
      if (res.state.phase === 'finished' && res.state.winnerSeat) {
        setLocalWins((w) => ({
          s1: w.s1 + (res.state.winnerSeat === 1 ? 1 : 0),
          s2: w.s2 + (res.state.winnerSeat === 2 ? 1 : 0),
        }));
      }
      return res.state;
    });
  };

  const handleCopyInviteLink = async () => {
    const code = connectedRoom?.roomId || roomCodeInput;
    if (!code) return;
    const inviteUrl = `${window.location.origin}/?tab=file-page-pokearena&arenaRoom=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setStatusNotice(`Đã copy link mời phòng #${code}!`);
      notifyRef.current?.({
        kind: 'message',
        source: 'PokeArena',
        sender: 'Lobby',
        message: `Đã copy link phòng #${code}: ${inviteUrl}`,
        timestamp: new Date().toISOString(),
      });
    } catch {
      setStatusNotice(`Mã phòng PokeArena: ${code}`);
    }
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !connectedRoom) return;
    setChatInput('');
    sendWs({ type: 'arena_chat', text });
  };

  const isOnlineConnected = playMode === 'online' && wsStatus === 'connected' && connectedRoom !== null;
  const activeRules = isOnlineConnected ? connectedRoom.rules : localRules;
  const activePhase = isOnlineConnected ? connectedRoom.phase : localPhase;
  const activeDraft = isOnlineConnected ? connectedRoom.draft : localDraft;
  const activeBattle = useMemo(() => {
    if (isOnlineConnected) return connectedRoom.battle;
    if (!localBattle) return null;
    return playMode === 'ai' ? maskBattleForViewer(localBattle, 1, true) : localBattle;
  }, [isOnlineConnected, connectedRoom?.battle, localBattle, playMode]);

  const seriesTarget = activeRules.bestOf === 3 ? 2 : 1;
  const activeSeat1Wins = isOnlineConnected ? (connectedRoom.seat1?.wins ?? 0) : localWins.s1;
  const activeSeat2Wins = isOnlineConnected ? (connectedRoom.seat2?.wins ?? 0) : localWins.s2;
  const isSeriesOver =
    activePhase === 'match_over' ||
    activeSeat1Wins >= seriesTarget ||
    activeSeat2Wins >= seriesTarget;

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-base-100 p-3 font-mono text-xs text-base-content space-y-3">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-200/70 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 font-bold text-primary">
            <UiIcon icon={Swords} ascii="[ARENA]" className="h-4 w-4" />
            <span>
              POKEARENA //{' '}
              {activeRules.regulation === 'reg_m_d'
                ? 'REGULATION SET M-D (CHAMPIONS)'
                : 'CUSTOM 1,025 FREE-PICK'}
            </span>
          </span>

          <div className="join">
            <button
              type="button"
              onClick={() => {
                if (isOnlineConnected) disconnectRoom();
                setPlayMode('ai');
                setLocalPhase('lobby');
              }}
              className={`btn btn-xs join-item h-6 min-h-0 gap-1 px-2 text-[10px] ${
                playMode === 'ai' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              <UiIcon icon={Bot} ascii="[AI]" className="h-3 w-3" />
              <span>Solo vs AI</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (isOnlineConnected) disconnectRoom();
                setPlayMode('local2p');
                setLocalPhase('lobby');
              }}
              className={`btn btn-xs join-item h-6 min-h-0 gap-1 px-2 text-[10px] ${
                playMode === 'local2p' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              <UiIcon icon={Users} ascii="[2P]" className="h-3 w-3" />
              <span>2P Local</span>
            </button>
            <button
              type="button"
              onClick={() => setPlayMode('online')}
              className={`btn btn-xs join-item h-6 min-h-0 gap-1 px-2 text-[10px] ${
                playMode === 'online' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              <UiIcon icon={Wifi} ascii="[PVP]" className="h-3 w-3" />
              <span>PvP Online</span>
            </button>
          </div>
        </div>

        {/* Online Room Bar */}
        <div className="flex flex-wrap items-center gap-1.5">
          <UiStatusDot active={isOnlineConnected} tone="success" pulse={isOnlineConnected} />
          <span className="text-[10px] opacity-80">
            {isOnlineConnected
              ? `#${connectedRoom.roomId} (${clientRole.toUpperCase()})`
              : wsStatus === 'connecting'
                ? 'CONNECTING...'
                : playMode === 'online'
                  ? 'OFFLINE ROOM'
                  : 'LOCAL SANDBOX'}
          </span>
          <UiDivider orientation="vertical" className="h-4 w-px bg-base-300" />
          <input
            type="text"
            value={roomCodeInput}
            onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
            placeholder="ROOM CODE"
            className="input input-xs h-6 w-24 border-base-300 bg-base-100 text-[10px] uppercase"
          />
          <button
            type="button"
            onClick={() => connectRoom(roomCodeInput || generateArenaRoomCode())}
            className="btn btn-xs btn-info h-6 min-h-0 gap-1 px-2 text-[10px]"
          >
            <UiIcon icon={Wifi} ascii="[WS]" className="h-3 w-3" />
            <span>{isOnlineConnected ? 'Switch' : 'Join Room'}</span>
          </button>
          {!isOnlineConnected ? (
            <button
              type="button"
              onClick={() => connectRoom(generateArenaRoomCode())}
              className="btn btn-xs btn-ghost h-6 min-h-0 gap-1 px-2 text-[10px] border border-base-300"
            >
              <span>+ New Room</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void handleCopyInviteLink()}
                className="btn btn-xs btn-ghost h-6 min-h-0 gap-1 px-2 text-[10px] border border-base-300"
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
        </div>
      </div>

      {/* Status Notice & Error Banner */}
      <div className="rounded-sm border border-base-300 bg-base-200/30 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <StealthText text={statusNotice} />
        {activePhase !== 'lobby' && (
          <button
            type="button"
            onClick={() => {
              if (isOnlineConnected) {
                if (isSeriesOver) sendWs({ type: 'arena_next_game' });
              } else {
                setLocalPhase('lobby');
                setLocalDraft(null);
                setLocalBattle(null);
                setStatusNotice('Đã quay về Lobby chỉnh luật & Preset.');
              }
            }}
            className="btn btn-xs btn-ghost h-6 min-h-0 border border-base-300 text-[10px]"
          >
            {isOnlineConnected ? (isSeriesOver ? 'Rematch -> Lobby' : 'Match Active') : '< Về Lobby / Chỉnh Preset'}
          </button>
        )}
      </div>

      {wsError && (
        <div className="rounded-sm border border-error/60 bg-error/10 px-3 py-1.5 text-[11px] text-error">
          [ERR] {wsError}
        </div>
      )}

      {catalogLoading ? (
        <div className="rounded-sm border border-base-300 bg-base-200/20 p-6 text-center text-xs">
          Đang tải toàn bộ 1,025 Pokémon, Learnset &amp; Moveset từ dữ liệu cục bộ...
        </div>
      ) : (
        <>
          {/* ONLINE SEATS & READY BAR */}
          {playMode === 'online' && isOnlineConnected && activePhase === 'lobby' && (
            <div className="rounded-sm border border-base-300 bg-base-200/30 p-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => sendWs({ type: 'arena_join_seat', seat: 1 })}
                  className={`btn btn-xs h-7 min-h-0 ${clientRole === 'seat1' ? 'btn-primary' : 'btn-ghost border border-base-300'}`}
                >
                  Seat 1: {connectedRoom.seat1?.displayName ?? '(Trống)'}{' '}
                  {connectedRoom.seat1?.ready ? '✓READY' : ''}
                </button>
                <button
                  type="button"
                  onClick={() => sendWs({ type: 'arena_join_seat', seat: 2 })}
                  className={`btn btn-xs h-7 min-h-0 ${clientRole === 'seat2' ? 'btn-warning' : 'btn-ghost border border-base-300'}`}
                >
                  Seat 2: {connectedRoom.seat2?.displayName ?? '(Trống)'}{' '}
                  {connectedRoom.seat2?.ready ? '✓READY' : ''}
                </button>
                <button
                  type="button"
                  onClick={() => sendWs({ type: 'arena_join_seat', seat: 'spectator' })}
                  className={`btn btn-xs h-7 min-h-0 ${clientRole === 'spectator' ? 'btn-info' : 'btn-ghost border border-base-300'}`}
                >
                  Spectate ({connectedRoom.participants.length} online)
                </button>
              </div>

              {clientRole !== 'spectator' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const me = clientRole === 'seat1' ? connectedRoom.seat1 : connectedRoom.seat2;
                      sendWs({ type: 'arena_submit_team', slots: onlineDraftTeam });
                      sendWs({ type: 'arena_set_ready', ready: !(me?.ready ?? false) });
                    }}
                    className={`btn btn-xs h-7 min-h-0 ${
                      (clientRole === 'seat1' ? connectedRoom.seat1?.ready : connectedRoom.seat2?.ready)
                        ? 'btn-warning'
                        : 'btn-success'
                    }`}
                  >
                    {(clientRole === 'seat1' ? connectedRoom.seat1?.ready : connectedRoom.seat2?.ready)
                      ? 'Hủy Ready'
                      : 'Lock Team & Ready'}
                  </button>

                  {connectedRoom.seat1?.ready && connectedRoom.seat2?.ready && (
                    <button
                      type="button"
                      onClick={() => {
                        const sharedPool =
                          connectedRoom.rules.draftMode === 'shared_random_pool'
                            ? generateSharedDraftPool(catalog, connectedRoom.rules)
                            : undefined;
                        sendWs({ type: 'arena_start', sharedPoolSlots: sharedPool });
                      }}
                      className="btn btn-xs btn-primary h-7 min-h-0 gap-1"
                    >
                      <UiIcon icon={Play} ascii="[GO]" className="h-3 w-3" />
                      <span>BẮT ĐẦU TRẬN ĐẤU</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* LOBBY PHASE: Fairness Rules + Teambuilder + Start Button */}
          {activePhase === 'lobby' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="join">
                  <button
                    type="button"
                    onClick={() => setLobbySubTab('team1')}
                    className={`btn btn-xs join-item h-7 min-h-0 px-3 ${
                      lobbySubTab === 'team1' ? 'btn-primary' : 'btn-ghost border border-base-300'
                    }`}
                  >
                    {isOnlineConnected
                      ? `Teambuilder (${clientRole.toUpperCase()})`
                      : playMode === 'local2p'
                        ? '1. Đội Seat 1 (P1)'
                        : '1. Lập Team & Preset'}
                  </button>
                  {!isOnlineConnected && (
                    <button
                      type="button"
                      onClick={() => setLobbySubTab('team2')}
                      className={`btn btn-xs join-item h-7 min-h-0 px-3 ${
                        lobbySubTab === 'team2' ? 'btn-warning' : 'btn-ghost border border-base-300'
                      }`}
                    >
                      {playMode === 'ai' ? '2. Đội AI Bot' : '2. Đội Seat 2 (P2)'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setLobbySubTab('rules')}
                    className={`btn btn-xs join-item h-7 min-h-0 px-3 ${
                      lobbySubTab === 'rules' ? 'btn-info' : 'btn-ghost border border-base-300'
                    }`}
                  >
                    Fairness Rules &amp; Draft Options
                  </button>
                </div>

                {!isOnlineConnected && (
                  <button
                    type="button"
                    onClick={() => handleStartLocalMatch(false)}
                    className="btn btn-sm btn-success h-8 min-h-0 gap-1.5 px-4 font-bold"
                  >
                    <UiIcon icon={Play} ascii="[GO]" className="h-3.5 w-3.5" />
                    <span>
                      {localRules.draftMode === 'blind_preset'
                        ? 'VÀO TRẬN NGAY (BLIND 6V6)'
                        : `BẮT ĐẦU DRAFT (${localRules.draftMode.toUpperCase()})`}
                    </span>
                  </button>
                )}
              </div>

              {lobbySubTab === 'rules' && (
                <PokeArenaRulePanel
                  rules={activeRules}
                  editable={!isOnlineConnected || clientRole !== 'spectator'}
                  onChange={(next) => {
                    if (isOnlineConnected) sendWs({ type: 'arena_update_rules', rules: next });
                    else setLocalRules(next);
                  }}
                />
              )}

              {lobbySubTab === 'team1' && (
                <PokeArenaTeamBuilder
                  catalog={catalog}
                  rules={activeRules}
                  seat={isOnlineConnected && clientRole === 'seat2' ? 2 : 1}
                  label={
                    isOnlineConnected
                      ? `TEAM BUILDER · ${clientRole.toUpperCase()}`
                      : 'TEAM BUILDER · SEAT 1'
                  }
                  team={isOnlineConnected ? onlineDraftTeam : localSeat1Team}
                  presets={presets}
                  editable={!isOnlineConnected || clientRole !== 'spectator'}
                  onPresetsChange={setPresets}
                  onTeamChange={(next) => {
                    if (isOnlineConnected) {
                      setOnlineDraftTeam(next);
                      sendWs({ type: 'arena_submit_team', slots: next });
                    } else {
                      setLocalSeat1Team(next);
                    }
                  }}
                />
              )}

              {lobbySubTab === 'team2' && !isOnlineConnected && (
                <PokeArenaTeamBuilder
                  catalog={catalog}
                  rules={activeRules}
                  seat={2}
                  label={playMode === 'ai' ? 'TEAM BUILDER · AI OPPONENT' : 'TEAM BUILDER · SEAT 2'}
                  team={localSeat2Team}
                  presets={presets}
                  onPresetsChange={setPresets}
                  onTeamChange={setLocalSeat2Team}
                />
              )}
            </div>
          )}

          {/* DRAFT PHASE: Ban / Pick / Shared Pool */}
          {activePhase === 'draft' && activeDraft && (
            <PokeArenaDraftBoard
              catalog={catalog}
              rules={activeRules}
              draft={activeDraft}
              viewerRole={isOnlineConnected ? clientRole : playMode === 'local2p' ? 'both' : 'seat1'}
              seat1Name={
                isOnlineConnected
                  ? (connectedRoom.seat1?.displayName ?? 'Seat 1')
                  : (currentUser?.displayName ?? 'Player 1')
              }
              seat2Name={
                isOnlineConnected
                  ? (connectedRoom.seat2?.displayName ?? 'Seat 2')
                  : playMode === 'ai'
                    ? 'AI Arena Bot'
                    : 'Player 2'
              }
              deadlineMs={isOnlineConnected ? connectedRoom.deadlineMs : null}
              onBan={(seat, dexId, name) => {
                if (isOnlineConnected) sendWs({ type: 'arena_draft_ban', dexId, name });
                else handleLocalDraftBan(seat, dexId, name);
              }}
              onPick={(seat, slot) => {
                if (isOnlineConnected) sendWs({ type: 'arena_draft_pick', slot });
                else handleLocalDraftPick(seat, slot);
              }}
              onUpdateDraftSlot={(seat, index, slot) => {
                if (isOnlineConnected) sendWs({ type: 'arena_draft_update_slot', index, slot });
                else handleLocalDraftUpdateSlot(seat, index, slot);
              }}
              onReady={(seat, ready) => {
                if (isOnlineConnected) sendWs({ type: 'arena_draft_ready', ready });
                else handleLocalDraftReady(seat, ready);
              }}
            />
          )}

          {/* BATTLE & MATCH OVER PHASE */}
          {(activePhase === 'battle' || activePhase === 'match_over') && activeBattle && (
            <PokeArenaBattleView
              battle={activeBattle}
              rules={activeRules}
              viewerRole={isOnlineConnected ? clientRole : playMode === 'local2p' ? 'both' : 'seat1'}
              seat1Wins={activeSeat1Wins}
              seat2Wins={activeSeat2Wins}
              gameNumber={isOnlineConnected ? connectedRoom.gameNumber : localGameNumber}
              seriesOver={isSeriesOver}
              deadlineMs={isOnlineConnected ? connectedRoom.deadlineMs : null}
              onAction={(seat, action) => {
                if (isOnlineConnected) sendWs({ type: 'arena_battle_action', action });
                else handleLocalBattleAction(seat, action);
              }}
              onNextGameOrRematch={() => {
                if (isOnlineConnected) {
                  const sharedPool =
                    connectedRoom.rules.draftMode === 'shared_random_pool'
                      ? generateSharedDraftPool(catalog, connectedRoom.rules)
                      : undefined;
                  sendWs({ type: 'arena_next_game', sharedPoolSlots: sharedPool });
                } else if (isSeriesOver) {
                  setLocalPhase('lobby');
                  setLocalWins({ s1: 0, s2: 0 });
                  setLocalFirstPickSeat((p) => (p === 1 ? 2 : 1));
                  setLocalDraft(null);
                  setLocalBattle(null);
                } else {
                  handleStartLocalMatch(true);
                }
              }}
            />
          )}

          {/* Online Room Chat Drawer */}
          {isOnlineConnected && (
            <div className="rounded-sm border border-base-300 bg-base-200/25 p-2.5 space-y-1.5">
              <div className="font-bold text-[10px] opacity-80">
                PHÒNG #{connectedRoom.roomId} CHAT ({connectedRoom.participants.length} online)
              </div>
              <div className="h-20 overflow-y-auto rounded-sm border border-base-300 bg-base-100 p-1.5 space-y-0.5 text-[10px]">
                {connectedRoom.chatMessages.length === 0 ? (
                  <div className="opacity-50">Chưa có tin nhắn...</div>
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
                  placeholder="Nhắn tin với đối thủ / khán giả..."
                  className="input input-xs h-6 flex-1 border-base-300 bg-base-100 text-[10px]"
                />
                <button type="submit" className="btn btn-xs btn-primary h-6 min-h-0 px-2">
                  <UiIcon icon={Send} ascii="[SND]" className="h-3 w-3" />
                </button>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
}
