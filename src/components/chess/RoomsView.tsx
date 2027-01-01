import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Eye,
  Flag,
  Handshake,
  Link2,
  Lock,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  FlipVertical,
} from 'lucide-react';
import { ChessBoard } from './ChessBoard.tsx';
import { academyApi, getAcademyToken, setAcademyToken } from '../../lib/api.ts';
import { clearEndedGameCoachData, type GameEndCondition } from '../../chess/gameEndDetector.ts';
import { computeLastMovedPiecesFromMoves } from '../../chess/lastMovedPieces.ts';
import { playChessSound } from '../../chess/ranks.ts';
import {
  TIME_CONTROLS,
  type AcademyUser,
  type ColorSide,
  type GameRoomState,
  type RoomColorChoice,
  type RoomSummary,
  type TimeControlId,
} from '../../chess/types.ts';

interface RoomsViewProps {
  user: AcademyUser;
  initialRoomCode?: string | null;
  onClearInitialRoomCode?: () => void;
  onUpdateUser: (updater: (prev: AcademyUser) => AcademyUser, xpGain?: number) => void;
  onReplaceUser: (nextUser: AcademyUser) => void;
}

function formatClock(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function getWsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/rooms`;
}

function getTabClientId(): string {
  try {
    const key = 'gambit_tab_id';
    let id = window.sessionStorage.getItem(key);
    if (!id) {
      id = `tab_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      window.sessionStorage.setItem(key, id);
    }
    return id;
  } catch {
    return `tab_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export const RoomsView: React.FC<RoomsViewProps> = ({
  user,
  initialRoomCode,
  onClearInitialRoomCode,
  onUpdateUser,
  onReplaceUser,
}) => {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [activeRoom, setActiveRoom] = useState<GameRoomState | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Create Room form
  const [roomName, setRoomName] = useState('');
  const [colorChoice, setColorChoice] = useState<RoomColorChoice>('random');
  const [timeControl, setTimeControl] = useState<TimeControlId>('rapid_10_0');
  const [isPrivate, setIsPrivate] = useState(false);

  // Join by code
  const [joinCode, setJoinCode] = useState('');

  // In-room controls
  const [flipped, setFlipped] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [nowTick, setNowTick] = useState<number>(Date.now());
  const [confirmResign, setConfirmResign] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const authedRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const activeCodeRef = useRef<string | null>(null);
  const tabIdRef = useRef<string>(getTabClientId());
  const lastMoveCountRef = useRef<number>(0);
  const awardedKeysRef = useRef<Set<string>>(new Set());
  const clearedCoachKeysRef = useRef<Set<string>>(new Set());
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  activeCodeRef.current = activeRoom?.code ?? null;

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && authedRef.current) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  // Live WebSocket connection with auto-reconnect and state re-sync
  useEffect(() => {
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const token = getAcademyToken();
      if (!token) return;

      const ws = new WebSocket(getWsUrl());
      wsRef.current = ws;
      authedRef.current = false;

      ws.onopen = () => {
        reconnectAttemptRef.current = 0;
        ws.send(JSON.stringify({ type: 'auth', token }));
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        if (msg.type === 'auth:ok') {
          authedRef.current = true;
          setWsConnected(true);
          if (activeCodeRef.current) {
            ws.send(JSON.stringify({ type: 'room:subscribe', code: activeCodeRef.current }));
          } else {
            ws.send(JSON.stringify({ type: 'lobby:subscribe' }));
          }
          return;
        }

        if (msg.type === 'lobby:update' && Array.isArray(msg.rooms)) {
          setRooms(msg.rooms as RoomSummary[]);
          return;
        }

        if (msg.type === 'room:state' && msg.room) {
          const next = msg.room as GameRoomState;
          if (next.moves.length > lastMoveCountRef.current) {
            const c = new Chess(next.fen);
            const lastSan = next.moves[next.moves.length - 1] || '';
            playChessSound(
              c.inCheck() ? 'check' : lastSan.includes('x') ? 'capture' : 'move',
              user.preferences.soundEnabled
            );
          }
          lastMoveCountRef.current = next.moves.length;
          setActiveRoom(next);
          setError(null);
          return;
        }

        if (msg.type === 'room:closed') {
          setActiveRoom(null);
          lastMoveCountRef.current = 0;
          setError('The room host closed this room.');
          ws.send(JSON.stringify({ type: 'lobby:subscribe' }));
          return;
        }

        if (msg.type === 'error' && typeof msg.message === 'string') {
          setError(msg.message);
        }
      };

      ws.onclose = () => {
        authedRef.current = false;
        setWsConnected(false);
        if (disposed) return;
        const delay = Math.min(8000, 600 * Math.pow(1.6, reconnectAttemptRef.current));
        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        // close event will handle reconnect cleanly
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [user.id, user.preferences.soundEnabled]);

  // Initial public lobby load
  useEffect(() => {
    academyApi.getRooms().then((r) => setRooms(r.rooms)).catch(() => {});
  }, []);

  // Live clock tick while active timed game runs
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'playing' || activeRoom.baseMs <= 0) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [activeRoom?.status, activeRoom?.baseMs]);

  // Auto-scroll chat on new messages
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeRoom?.chat.length]);

  // Clear any ended-game Coach context once when a multiplayer match finishes
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'finished') return;
    const roomSessionKey = `room_${activeRoom.id}_${activeRoom.moves.length}_${activeRoom.result || 'done'}`;
    if (clearedCoachKeysRef.current.has(roomSessionKey)) return;
    clearedCoachKeysRef.current.add(roomSessionKey);

    const lowerReason = (activeRoom.resultReason || '').toLowerCase();
    let condition: GameEndCondition = 'automatic_draw';
    if (lowerReason.includes('checkmate')) condition = 'checkmate';
    else if (lowerReason.includes('stalemate')) condition = 'stalemate';
    else if (lowerReason.includes('resign')) condition = 'resignation';
    else if (lowerReason.includes('agreement') || lowerReason.includes('mutual')) condition = 'draw_agreement';
    else if (lowerReason.includes('repetition')) condition = 'threefold_repetition';
    else if (lowerReason.includes('fifty') || lowerReason.includes('50')) condition = 'fifty_move_rule';
    else if (lowerReason.includes('insufficient')) condition = 'insufficient_material';
    else if (lowerReason.includes('time') || lowerReason.includes('flag')) condition = 'timeout';

    clearEndedGameCoachData(roomSessionKey, condition, activeRoom.resultReason || 'Multiplayer match ended');
    if (getAcademyToken()) {
      void academyApi.clearEndedGameCoach(roomSessionKey).catch(() => {});
    }
  }, [activeRoom?.id, activeRoom?.status, activeRoom?.moves.length, activeRoom?.result, activeRoom?.resultReason]);

  // Award XP once per finished multiplayer match
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'finished' || !activeRoom.result) return;
    const myColor: ColorSide | null =
      activeRoom.white?.userId === user.id ? 'w' : activeRoom.black?.userId === user.id ? 'b' : null;
    if (!myColor) return;
    const key = `${activeRoom.id}_${activeRoom.moves.length}_${activeRoom.result}`;
    if (awardedKeysRef.current.has(key)) return;
    awardedKeysRef.current.add(key);

    const won =
      (activeRoom.result === 'white_win' && myColor === 'w') ||
      (activeRoom.result === 'black_win' && myColor === 'b');
    const xp = won ? 80 : activeRoom.result === 'draw' ? 35 : 20;
    onUpdateUser((prev) => prev, xp);
  }, [activeRoom, user.id, onUpdateUser]);

  const enterRoom = useCallback(
    async (code: string) => {
      const normalized = code.trim().toUpperCase();
      if (!normalized) return;
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const res = await academyApi.joinRoom(normalized, tabIdRef.current);
        lastMoveCountRef.current = res.room.moves.length;
        activeCodeRef.current = res.room.code;
        setActiveRoom(res.room);
        setFlipped(res.seat === 'b');
        setConfirmResign(false);
        // Update shareable URL parameter cleanly
        const url = new URL(window.location.href);
        url.searchParams.set('room', res.room.code);
        window.history.replaceState({}, '', url.toString());

        if (res.switchedSession) {
          setAcademyToken(res.switchedSession.token);
          setNotice(`Seated as ${res.switchedSession.user.name} so both players can play.`);
          onReplaceUser(res.switchedSession.user);
        } else {
          sendWs({ type: 'lobby:unsubscribe' });
          sendWs({ type: 'room:subscribe', code: res.room.code });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to join room.');
      } finally {
        setBusy(false);
      }
    },
    [sendWs, onReplaceUser]
  );

  // Auto-join room from URL invite link
  useEffect(() => {
    if (!initialRoomCode) return;
    enterRoom(initialRoomCode);
    onClearInitialRoomCode?.();
  }, [initialRoomCode, enterRoom, onClearInitialRoomCode]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await academyApi.createRoom({
        name: roomName.trim() || `${user.name.split(' ')[0]}'s Match`,
        colorChoice,
        timeControl,
        isPrivate,
        clientId: tabIdRef.current,
      });
      setRoomName('');
      lastMoveCountRef.current = 0;
      activeCodeRef.current = res.room.code;
      setActiveRoom(res.room);
      const seat = res.room.white?.userId === user.id ? 'w' : 'b';
      setFlipped(seat === 'b');
      setConfirmResign(false);

      const url = new URL(window.location.href);
      url.searchParams.set('room', res.room.code);
      window.history.replaceState({}, '', url.toString());

      sendWs({ type: 'lobby:unsubscribe' });
      sendWs({ type: 'room:subscribe', code: res.room.code });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create room.');
    } finally {
      setBusy(false);
    }
  };

  const leaveRoom = () => {
    sendWs({ type: 'room:leave' });
    sendWs({ type: 'lobby:subscribe' });
    activeCodeRef.current = null;
    setActiveRoom(null);
    setNotice(null);
    lastMoveCountRef.current = 0;
    setConfirmResign(false);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  };

  const handleDeleteRoom = async (code: string) => {
    setError(null);
    try {
      await academyApi.deleteRoom(code);
      if (activeRoom?.code === code) leaveRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not close room.');
    }
  };

  const copyText = (kind: 'code' | 'link', text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(kind);
    setTimeout(() => setCopied(null), 1600);
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !activeRoom) return;
    sendWs({
      type: 'room:chat',
      code: activeRoom.code,
      text,
      clientMsgId: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    });
    setChatInput('');
  };

  // Compute live clocks and role for active room
  const liveChess = useMemo(() => {
    try {
      return new Chess(activeRoom?.fen);
    } catch {
      return new Chess();
    }
  }, [activeRoom?.fen]);

  const roomLastMovedPieces = useMemo(
    () => computeLastMovedPiecesFromMoves(activeRoom?.moves || []),
    [activeRoom?.moves]
  );

  const myColor: ColorSide | null = useMemo(() => {
    if (!activeRoom) return null;
    if (activeRoom.white?.userId === user.id) return 'w';
    if (activeRoom.black?.userId === user.id) return 'b';
    return null;
  }, [activeRoom, user.id]);

  const activeTurn = liveChess.turn();
  const isMyTurn = Boolean(activeRoom && activeRoom.status === 'playing' && myColor && activeTurn === myColor);

  const liveWhiteMs = useMemo(() => {
    if (!activeRoom || activeRoom.baseMs <= 0) return 0;
    if (activeRoom.status === 'playing' && activeTurn === 'w' && activeRoom.turnStartedAt) {
      return Math.max(0, activeRoom.whiteTimeMs - (nowTick - activeRoom.turnStartedAt));
    }
    return activeRoom.whiteTimeMs;
  }, [activeRoom, activeTurn, nowTick]);

  const liveBlackMs = useMemo(() => {
    if (!activeRoom || activeRoom.baseMs <= 0) return 0;
    if (activeRoom.status === 'playing' && activeTurn === 'b' && activeRoom.turnStartedAt) {
      return Math.max(0, activeRoom.blackTimeMs - (nowTick - activeRoom.turnStartedAt));
    }
    return activeRoom.blackTimeMs;
  }, [activeRoom, activeTurn, nowTick]);

  const handleRoomMove = (from: string, to: string, promotion?: string): boolean => {
    if (!activeRoom || !isMyTurn) return false;
    const probe = new Chess(activeRoom.fen);
    try {
      const legal = probe.move({ from, to, promotion: promotion || 'q' });
      if (!legal) return false;
    } catch {
      return false;
    }
    sendWs({
      type: 'room:move',
      code: activeRoom.code,
      from,
      to,
      promotion: promotion || 'q',
    });
    return true;
  };

  // ------------------- ACTIVE ROOM VIEW -------------------
  if (activeRoom) {
    const shareUrl = `${window.location.origin}?room=${activeRoom.code}`;
    const topColor: ColorSide = flipped ? 'w' : 'b';
    const bottomColor: ColorSide = flipped ? 'b' : 'w';

    const renderPlayerCard = (color: ColorSide) => {
      const seat = color === 'w' ? activeRoom.white : activeRoom.black;
      const ms = color === 'w' ? liveWhiteMs : liveBlackMs;
      const isActiveClock = activeRoom.status === 'playing' && activeTurn === color;
      const isMe = myColor === color;

      return (
        <div
          className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
            isActiveClock
              ? 'border-[#E5B85C] bg-[#E5B85C]/10'
              : 'border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span
              className={`h-3.5 w-3.5 rounded-sm border ${
                color === 'w'
                  ? 'border-slate-400 bg-[#FFFDF5]'
                  : 'border-slate-500 bg-[#1C2434]'
              }`}
            />
            <div>
              <p className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                <span>{seat ? seat.name : 'Waiting for opponent...'}</span>
                {isMe && (
                  <span className="text-[10px] font-semibold text-[#B7821B] dark:text-[#E5B85C]">
                    (You)
                  </span>
                )}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                {color === 'w' ? 'White' : 'Black'}
                {seat ? ` · ${seat.connected ? 'Online' : 'Reconnecting'}` : ''}
              </p>
            </div>
          </div>

          {activeRoom.baseMs > 0 ? (
            <span
              className={`rounded-lg px-2.5 py-1 font-mono text-sm font-bold tabular-nums ${
                isActiveClock
                  ? 'bg-[#101827] text-[#E5B85C] dark:bg-[#E5B85C] dark:text-[#101827]'
                  : 'bg-slate-100 text-slate-700 dark:bg-[#182235] dark:text-[#AAB7C9]'
              }`}
            >
              {formatClock(ms)}
            </span>
          ) : (
            <span className="text-[11px] font-medium text-slate-400">Untimed</span>
          )}
        </div>
      );
    };

    const incomingDrawOffer =
      activeRoom.status === 'playing' &&
      activeRoom.drawOfferBy &&
      myColor &&
      activeRoom.drawOfferBy !== myColor;

    return (
      <div className="space-y-5">
        {/* Room Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={leaveRoom}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#F8FAFC]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Lobby
            </button>
            <div>
              <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                <span>{activeRoom.name}</span>
                {activeRoom.isPrivate && <Lock className="h-3.5 w-3.5 text-[#E5B85C]" />}
              </h1>
              <p className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#AAB7C9]">
                <span>{TIME_CONTROLS[activeRoom.timeControl]?.label || activeRoom.timeControl}</span>
                <span>·</span>
                <span className="capitalize">{activeRoom.status}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  {wsConnected ? (
                    <>
                      <Wifi className="h-3 w-3 text-[#22C55E]" /> Live
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3 w-3 text-[#EF4444]" /> Reconnecting
                    </>
                  )}
                </span>
                {activeRoom.spectatorsCount > 0 && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Eye className="h-3 w-3" /> {activeRoom.spectatorsCount}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copyText('code', activeRoom.code)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs font-bold text-slate-800 hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#E5B85C]"
            >
              {copied === 'code' ? <Check className="h-3.5 w-3.5 text-[#22C55E]" /> : <Copy className="h-3.5 w-3.5" />}
              {activeRoom.code}
            </button>
            <button
              type="button"
              onClick={() => copyText('link', shareUrl)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5B85C] px-3 py-1.5 text-xs font-semibold text-[#101827] hover:bg-[#f0c975]"
            >
              {copied === 'link' ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
              {copied === 'link' ? 'Link Copied' : 'Copy Invite Link'}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2.5 text-xs font-medium text-slate-900 dark:text-[#F8FAFC]">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 px-4 py-2.5 text-xs font-medium text-slate-900 dark:text-[#F8FAFC]">
            {notice}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Board Column */}
          <div className="min-w-0 space-y-2.5 lg:col-span-7">
            {renderPlayerCard(topColor)}

            <ChessBoard
              fen={activeRoom.fen}
              orientation={flipped ? 'b' : 'w'}
              interactive={isMyTurn}
              onMove={handleRoomMove}
              preferences={user.preferences}
              lastMove={activeRoom.lastMove}
              lastMovedPieces={roomLastMovedPieces}
            />

            {renderPlayerCard(bottomColor)}

            {/* Status / Action Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-700/60 dark:bg-[#202D42]">
              <div className="text-xs font-semibold text-slate-700 dark:text-[#F8FAFC]">
                {activeRoom.status === 'waiting' && 'Share the room code or link so your opponent can join.'}
                {activeRoom.status === 'playing' &&
                  (myColor
                    ? isMyTurn
                      ? 'Your turn to move'
                      : "Waiting for opponent's move..."
                    : `Spectating · ${activeTurn === 'w' ? 'White' : 'Black'} to move`)}
                {activeRoom.status === 'finished' && (
                  <span className="inline-flex items-center gap-1.5 text-[#E5B85C]">
                    <Trophy className="h-3.5 w-3.5" />
                    {activeRoom.result === 'white_win'
                      ? 'White Wins'
                      : activeRoom.result === 'black_win'
                      ? 'Black Wins'
                      : 'Draw'}{' '}
                    — {activeRoom.resultReason}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#E5B85C] sm:min-h-0 dark:border-slate-600/60 dark:text-[#AAB7C9]"
                >
                  <FlipVertical className="h-3.5 w-3.5" /> Flip
                </button>

                {myColor && activeRoom.status === 'playing' && !incomingDrawOffer && (
                  <button
                    type="button"
                    disabled={activeRoom.drawOfferBy === myColor}
                    onClick={() => sendWs({ type: 'room:draw_offer', code: activeRoom.code })}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#E5B85C] disabled:opacity-50 sm:min-h-0 dark:border-slate-600/60 dark:text-[#AAB7C9]"
                  >
                    <Handshake className="h-3.5 w-3.5" />
                    {activeRoom.drawOfferBy === myColor ? 'Draw Offered' : 'Offer Draw'}
                  </button>
                )}

                {myColor && activeRoom.status === 'playing' && (
                  confirmResign ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          sendWs({ type: 'room:resign', code: activeRoom.code });
                          setConfirmResign(false);
                        }}
                        className="rounded-lg bg-[#EF4444] px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        Confirm Resign
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResign(false)}
                        className="rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-600 dark:border-slate-600 dark:text-[#AAB7C9]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmResign(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-300/70 px-2.5 py-1 text-xs font-medium text-[#EF4444] hover:bg-red-500/10"
                    >
                      <Flag className="h-3.5 w-3.5" /> Resign
                    </button>
                  )
                )}

                {myColor && activeRoom.status === 'finished' && activeRoom.white && activeRoom.black && (
                  <button
                    type="button"
                    onClick={() => sendWs({ type: 'room:rematch', code: activeRoom.code })}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#22C55E] px-3 py-1 text-xs font-semibold text-[#101827]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Rematch
                  </button>
                )}

                {activeRoom.hostId === user.id && activeRoom.status !== 'playing' && (
                  <button
                    type="button"
                    onClick={() => handleDeleteRoom(activeRoom.code)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-300/60 px-2.5 py-1 text-xs font-medium text-[#EF4444]"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Close Room
                  </button>
                )}
              </div>
            </div>

            {incomingDrawOffer && (
              <div className="flex items-center justify-between rounded-xl border border-[#E5B85C] bg-[#E5B85C]/15 px-4 py-3 text-xs">
                <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  Your opponent offered a draw.
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => sendWs({ type: 'room:draw_respond', code: activeRoom.code, accept: true })}
                    className="rounded-lg bg-[#22C55E] px-3 py-1 font-semibold text-[#101827]"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => sendWs({ type: 'room:draw_respond', code: activeRoom.code, accept: false })}
                    className="rounded-lg border border-slate-400 px-3 py-1 font-semibold text-slate-800 dark:text-white"
                  >
                    Decline
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Sidebar: Moves + Live Chat */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">Moves</h2>
                <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                  {activeRoom.moves.length} plies
                </span>
              </div>
              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto font-mono text-xs">
                {activeRoom.moves.length === 0 ? (
                  <p className="text-slate-400">Game starts once both seats are filled.</p>
                ) : (
                  activeRoom.moves.map((san, idx) => (
                    <span
                      key={`${san}-${idx}`}
                      className="rounded bg-slate-100 px-2 py-0.5 tabular-nums text-slate-700 dark:bg-[#182235] dark:text-[#AAB7C9]"
                    >
                      {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ''}
                      {san}
                    </span>
                  ))
                )}
              </div>
            </section>

            {/* Room Chat */}
            <section className="flex flex-1 flex-col rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]">
              <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-700/60">
                <MessageSquare className="h-4 w-4 text-[#E5B85C]" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">Room Chat</h2>
              </div>

              <div className="flex max-h-72 min-h-44 flex-1 flex-col gap-2 overflow-y-auto p-4 text-xs">
                {activeRoom.chat.length === 0 ? (
                  <p className="text-slate-400">Say hello to your opponent or spectators.</p>
                ) : (
                  activeRoom.chat.map((m) => {
                    const mine = m.senderId === user.id;
                    return (
                      <div
                        key={m.id}
                        className={`max-w-[85%] rounded-lg px-3 py-2 ${
                          mine
                            ? 'ml-auto bg-[#101827] text-[#F8FAFC] dark:bg-[#E5B85C] dark:text-[#101827]'
                            : 'bg-slate-100 text-slate-800 dark:bg-[#182235] dark:text-[#F8FAFC]'
                        }`}
                      >
                        <p className="mb-0.5 text-[10px] font-semibold opacity-70">{m.senderName}</p>
                        <p className="break-words">{m.text}</p>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              <form
                onSubmit={handleSendChat}
                className="flex items-center gap-2 border-t border-slate-200 p-3 dark:border-slate-700/60"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  maxLength={240}
                  placeholder="Write a message..."
                  className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#E5B85C] focus:outline-none dark:border-slate-600/60 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || !wsConnected}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#E5B85C] text-[#101827] disabled:opacity-40"
                  aria-label="Send chat message"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </section>
          </div>
        </div>
      </div>
    );
  }

  // ------------------- LOBBY VIEW -------------------
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
            Multiplayer Rooms
          </h1>
          <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
            Create a private or public chess room, share the invite link or 6-letter code, and play head-to-head in real time.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-[#AAB7C9]">
          {wsConnected ? (
            <>
              <Wifi className="h-3.5 w-3.5 text-[#22C55E]" /> Lobby synced live
            </>
          ) : (
            <>
              <WifiOff className="h-3.5 w-3.5 text-[#EF4444]" /> Connecting...
            </>
          )}
        </span>
      </div>

      {error && (
        <div className="rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-3 text-xs font-medium text-slate-900 dark:text-[#F8FAFC]">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Create + Join by Code + Player Identity */}
        <div className="space-y-5 lg:col-span-5">
          <form
            onSubmit={handleCreateRoom}
            className="space-y-3.5 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]"
          >
            <div className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-[#E5B85C]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">Create a Room</h2>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-500 uppercase dark:text-[#AAB7C9]">
                Room Name
              </label>
              <input
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                maxLength={60}
                placeholder={`${user.name.split(' ')[0]}'s Match`}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#E5B85C] focus:outline-none dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-500 uppercase dark:text-[#AAB7C9]">
                  Your Color
                </label>
                <select
                  value={colorChoice}
                  onChange={(e) => setColorChoice(e.target.value as RoomColorChoice)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
                >
                  <option value="random">Random</option>
                  <option value="w">White</option>
                  <option value="b">Black</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-500 uppercase dark:text-[#AAB7C9]">
                  Time Control
                </label>
                <select
                  value={timeControl}
                  onChange={(e) => setTimeControl(e.target.value as TimeControlId)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
                >
                  {(Object.keys(TIME_CONTROLS) as TimeControlId[]).map((tcId) => (
                    <option key={tcId} value={tcId}>
                      {TIME_CONTROLS[tcId].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#F8FAFC]">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-[#E5B85C]" />
                Private room (invite code only)
              </span>
              <input
                type="checkbox"
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                className="accent-[#E5B85C]"
              />
            </label>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#E5B85C] py-2.5 text-sm font-semibold text-[#101827] transition hover:bg-[#f0c975] disabled:opacity-50"
            >
              Create &amp; Enter Room
            </button>
          </form>

          {/* Join by Code */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              enterRoom(joinCode);
            }}
            className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]"
          >
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">Join by Room Code</h2>
            <div className="mt-2.5 flex gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={8}
                placeholder="e.g. K7Q2M9"
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm uppercase tracking-wider text-slate-900 focus:border-[#E5B85C] focus:outline-none dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
              />
              <button
                type="submit"
                disabled={busy || joinCode.trim().length < 4}
                className="rounded-lg bg-[#101827] px-4 py-2 text-xs font-semibold text-[#F8FAFC] disabled:opacity-40 dark:bg-[#E5B85C] dark:text-[#101827]"
              >
                Join
              </button>
            </div>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
            <div className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-[#22C55E]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Playing as {user.name}
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#AAB7C9]">
              Share a room code or invite link. Opponents sign in with Google, iCloud, or email to join the board.
            </p>
          </div>
        </div>

        {/* Right Column: Live Public Rooms List */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-700/60 dark:bg-[#202D42]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#E5B85C]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Open Public Rooms ({rooms.length})
              </h2>
            </div>
          </div>

          {rooms.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 py-14 text-center dark:border-slate-700">
              <Users className="h-10 w-10 text-slate-400" />
              <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-[#F8FAFC]">
                No public rooms open yet
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-[#AAB7C9]">
                Create the first room on the left and invite a friend using the generated link or code.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {rooms.map((rm) => {
                const openSeat = !rm.whiteName || !rm.blackName;
                const amHost = rm.hostId === user.id;
                return (
                  <div
                    key={rm.id}
                    className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700/60 dark:bg-[#182235]"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{rm.name}</span>
                        <span className="font-mono text-[11px] font-bold text-[#B7821B] dark:text-[#E5B85C]">
                          {rm.code}
                        </span>
                      </div>
                      <p className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-[#AAB7C9]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" /> {TIME_CONTROLS[rm.timeControl]?.label || rm.timeControl}
                        </span>
                        <span>·</span>
                        <span>
                          {rm.whiteName || 'Open'} vs {rm.blackName || 'Open'}
                        </span>
                        <span>·</span>
                        <span
                          className={`font-semibold capitalize ${
                            rm.status === 'waiting'
                              ? 'text-[#22C55E]'
                              : rm.status === 'playing'
                              ? 'text-[#E5B85C]'
                              : 'text-slate-400'
                          }`}
                        >
                          {rm.status}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {amHost && rm.status !== 'playing' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteRoom(rm.code)}
                          className="rounded-lg border border-red-300/60 p-2 text-[#EF4444]"
                          title="Close room"
                          aria-label="Close room"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => enterRoom(rm.code)}
                        className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                          openSeat && rm.status === 'waiting'
                            ? 'bg-[#E5B85C] text-[#101827] hover:bg-[#f0c975]'
                            : 'border border-slate-300 bg-white text-slate-800 hover:border-[#E5B85C] dark:border-slate-600 dark:bg-[#202D42] dark:text-[#F8FAFC]'
                        }`}
                      >
                        {openSeat && rm.status === 'waiting' ? 'Join Match' : amHost ? 'Rejoin' : 'Watch'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
