import type { Server as HttpServer } from 'http';
import crypto from 'crypto';
import { Chess } from 'chess.js';
import { WebSocket, WebSocketServer } from 'ws';
import { queryAll, queryOne, runSql } from './chessDb.ts';
import { makeId } from './auth.ts';
import {
  TIME_CONTROLS,
  type GameRoomState,
  type RoomChatMessage,
  type RoomColorChoice,
  type RoomSummary,
  type TimeControlId,
} from '../chess/types.ts';

interface ClientSocket extends WebSocket {
  isAlive?: boolean;
  userId?: string;
  userName?: string;
  roomCode?: string | null;
  inLobby?: boolean;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)];
  }
  return code;
}

function toSummary(room: GameRoomState): RoomSummary {
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    hostId: room.hostId,
    hostName: room.hostName,
    timeControl: room.timeControl,
    status: room.status,
    whiteName: room.white?.name ?? null,
    blackName: room.black?.name ?? null,
    spectatorsCount: room.spectatorsCount,
    moveCount: room.moves.length,
    createdAt: room.createdAt,
  };
}

function sanitizeRoom(room: GameRoomState): GameRoomState {
  return {
    ...room,
    white: room.white ? { userId: room.white.userId, name: room.white.name, connected: room.white.connected } : null,
    black: room.black ? { userId: room.black.userId, name: room.black.name, connected: room.black.connected } : null,
  };
}

class RoomsManager {
  private rooms = new Map<string, GameRoomState>(); // keyed by uppercase code
  private roomClients = new Map<string, Set<ClientSocket>>(); // keyed by uppercase code
  private lobbyClients = new Set<ClientSocket>();
  private wss: WebSocketServer | null = null;
  private clockTimer: ReturnType<typeof setInterval> | null = null;

  loadFromDb(): void {
    const rows = queryAll<{ state_json: string }>(
      'SELECT state_json FROM chess_rooms ORDER BY updated_at DESC LIMIT 100'
    );
    this.rooms.clear();
    for (const row of rows) {
      try {
        const room = JSON.parse(row.state_json) as GameRoomState;
        // Reset transient connection flags on server boot
        if (room.white) room.white.connected = false;
        if (room.black) room.black.connected = false;
        room.spectatorsCount = 0;
        this.rooms.set(room.code.toUpperCase(), room);
      } catch {
        // skip corrupted row
      }
    }
  }

  private persistRoom(room: GameRoomState): void {
    room.updatedAt = new Date().toISOString();
    runSql(
      `INSERT INTO chess_rooms (id, code, is_private, status, state_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         code = excluded.code,
         is_private = excluded.is_private,
         status = excluded.status,
         state_json = excluded.state_json,
         updated_at = excluded.updated_at`,
      [room.id, room.code, room.isPrivate ? 1 : 0, room.status, JSON.stringify(room), room.updatedAt]
    );
  }

  public getPublicSummaries(): RoomSummary[] {
    return Array.from(this.rooms.values())
      .filter((r) => !r.isPrivate)
      .sort((a, b) => {
        const rank = (s: GameRoomState['status']) => (s === 'waiting' ? 0 : s === 'playing' ? 1 : 2);
        const diff = rank(a.status) - rank(b.status);
        if (diff !== 0) return diff;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      })
      .slice(0, 40)
      .map(toSummary);
  }

  public getRoom(code: string): GameRoomState | null {
    return this.rooms.get(code.trim().toUpperCase()) ?? null;
  }

  public createRoom(params: {
    hostId: string;
    hostName: string;
    hostClientId?: string;
    name: string;
    colorChoice: RoomColorChoice;
    timeControl: TimeControlId;
    isPrivate: boolean;
  }): GameRoomState {
    let code = generateRoomCode();
    let tries = 0;
    while (this.rooms.has(code) && tries < 20) {
      code = generateRoomCode();
      tries++;
    }
    const tc = TIME_CONTROLS[params.timeControl] || TIME_CONTROLS.rapid_10_0;
    const assignedColor: 'w' | 'b' =
      params.colorChoice === 'random' ? (crypto.randomInt(0, 2) === 0 ? 'w' : 'b') : params.colorChoice;

    const hostPlayer = {
      userId: params.hostId,
      name: params.hostName,
      connected: false,
      clientId: params.hostClientId,
    };
    const now = new Date().toISOString();

    const room: GameRoomState = {
      id: makeId('rm'),
      code,
      name: params.name.trim().slice(0, 60) || `${params.hostName}'s Room`,
      isPrivate: params.isPrivate,
      hostId: params.hostId,
      hostName: params.hostName,
      timeControl: tc.id,
      baseMs: tc.baseMs,
      incrementMs: tc.incrementMs,
      status: 'waiting',
      fen: new Chess().fen(),
      moves: [],
      lastMove: null,
      white: assignedColor === 'w' ? hostPlayer : null,
      black: assignedColor === 'b' ? hostPlayer : null,
      spectatorsCount: 0,
      whiteTimeMs: tc.baseMs,
      blackTimeMs: tc.baseMs,
      turnStartedAt: null,
      result: null,
      resultReason: null,
      drawOfferBy: null,
      chat: [],
      createdAt: now,
      updatedAt: now,
    };

    this.rooms.set(code, room);
    this.persistRoom(room);
    this.broadcastLobby();
    return room;
  }

  public joinRoomSeat(
    code: string,
    userId: string,
    userName: string,
    clientId?: string
  ):
    | { room: GameRoomState; seat: 'w' | 'b' | 'spectator' }
    | { conflict: true; room: GameRoomState }
    | { error: string; status: number } {
    const room = this.getRoom(code);
    if (!room) return { error: 'Room not found. Check the code and try again.', status: 404 };

    // Already seated in White?
    if (room.white?.userId === userId) {
      // If a DIFFERENT tab/device using the exact same shared account joins while Black is open,
      // signal conflict so the server can give the second player their own real opponent session.
      const differentClient = Boolean(
        clientId && !room.black && ((room.white.clientId && room.white.clientId !== clientId) || (!room.white.clientId && room.white.connected))
      );
      if (differentClient) {
        return { conflict: true, room };
      }
      room.white.name = userName;
      if (clientId && !room.white.clientId) room.white.clientId = clientId;
      this.persistRoom(room);
      this.broadcastRoom(room.code);
      return { room: sanitizeRoom(room), seat: 'w' };
    }
    // Already seated in Black?
    if (room.black?.userId === userId) {
      const differentClient = Boolean(
        clientId && !room.white && ((room.black.clientId && room.black.clientId !== clientId) || (!room.black.clientId && room.black.connected))
      );
      if (differentClient) {
        return { conflict: true, room };
      }
      room.black.name = userName;
      if (clientId && !room.black.clientId) room.black.clientId = clientId;
      this.persistRoom(room);
      this.broadcastRoom(room.code);
      return { room: sanitizeRoom(room), seat: 'b' };
    }

    // Take open seat if available
    let seat: 'w' | 'b' | 'spectator' = 'spectator';
    if (!room.white) {
      room.white = { userId, name: userName, connected: false, clientId };
      seat = 'w';
    } else if (!room.black) {
      room.black = { userId, name: userName, connected: false, clientId };
      seat = 'b';
    }

    // Start the game as soon as both seats are filled while waiting
    if (room.status === 'waiting' && room.white && room.black) {
      room.status = 'playing';
      room.turnStartedAt = Date.now();
    }

    this.persistRoom(room);
    this.broadcastRoom(room.code);
    this.broadcastLobby();
    return { room: sanitizeRoom(room), seat };
  }

  public getPublicRoom(code: string): GameRoomState | null {
    const room = this.getRoom(code);
    return room ? sanitizeRoom(room) : null;
  }

  public deleteRoom(code: string, requesterId: string): { ok: true } | { error: string; status: number } {
    const upper = code.trim().toUpperCase();
    const room = this.rooms.get(upper);
    if (!room) return { error: 'Room not found.', status: 404 };
    if (room.hostId !== requesterId) return { error: 'Only the room host can close this room.', status: 403 };
    if (room.status === 'playing') {
      return { error: 'Cannot delete a room while a game is actively in progress.', status: 400 };
    }
    this.rooms.delete(upper);
    runSql('DELETE FROM chess_rooms WHERE id = ?', [room.id]);

    const clients = this.roomClients.get(upper);
    if (clients) {
      const payload = JSON.stringify({ type: 'room:closed', code: upper });
      for (const c of clients) {
        if (c.readyState === WebSocket.OPEN) c.send(payload);
        c.roomCode = null;
      }
      this.roomClients.delete(upper);
    }
    this.broadcastLobby();
    return { ok: true };
  }

  private resolveAuthFromToken(token: string | undefined): { userId: string; userName: string } | null {
    if (!token) return null;
    const session = queryOne<{ user_id: string; expires_at: string }>(
      'SELECT user_id, expires_at FROM academy_sessions WHERE token = ?',
      [token]
    );
    if (!session || new Date(session.expires_at).getTime() < Date.now()) return null;
    const user = queryOne<{ id: string; name: string }>('SELECT id, name FROM academy_users WHERE id = ?', [
      session.user_id,
    ]);
    if (!user) return null;
    return { userId: user.id, userName: user.name };
  }

  private updatePresence(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    const clients = this.roomClients.get(code) || new Set<ClientSocket>();
    const activeIds = new Set<string>();
    let spectators = 0;
    for (const c of clients) {
      if (c.readyState !== WebSocket.OPEN || !c.userId) continue;
      activeIds.add(c.userId);
      if (room.white?.userId !== c.userId && room.black?.userId !== c.userId) {
        spectators++;
      }
    }
    if (room.white) room.white.connected = activeIds.has(room.white.userId);
    if (room.black) room.black.connected = activeIds.has(room.black.userId);
    room.spectatorsCount = spectators;
  }

  private broadcastRoom(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    this.updatePresence(code);
    const clients = this.roomClients.get(code);
    if (!clients) return;
    const msg = JSON.stringify({ type: 'room:state', room: sanitizeRoom(room) });
    for (const c of clients) {
      if (c.readyState === WebSocket.OPEN) {
        c.send(msg);
      }
    }
  }

  private broadcastLobby(): void {
    if (this.lobbyClients.size === 0) return;
    const msg = JSON.stringify({ type: 'lobby:update', rooms: this.getPublicSummaries() });
    for (const c of this.lobbyClients) {
      if (c.readyState === WebSocket.OPEN) {
        c.send(msg);
      }
    }
  }

  private send(ws: ClientSocket, payload: Record<string, unknown>): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private detachFromRoom(ws: ClientSocket): void {
    if (!ws.roomCode) return;
    const prevCode = ws.roomCode;
    ws.roomCode = null;
    const set = this.roomClients.get(prevCode);
    if (set) {
      set.delete(ws);
      if (set.size === 0) this.roomClients.delete(prevCode);
    }
    this.updatePresence(prevCode);
    this.broadcastRoom(prevCode);
  }

  private applyClockSweep(): void {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (room.status !== 'playing' || room.baseMs <= 0 || room.turnStartedAt === null) continue;
      const chess = new Chess(room.fen);
      const turn = chess.turn();
      const elapsed = Math.max(0, now - room.turnStartedAt);
      const remaining = (turn === 'w' ? room.whiteTimeMs : room.blackTimeMs) - elapsed;
      if (remaining <= 0) {
        if (turn === 'w') {
          room.whiteTimeMs = 0;
          room.result = 'black_win';
          room.resultReason = 'White ran out of time';
        } else {
          room.blackTimeMs = 0;
          room.result = 'white_win';
          room.resultReason = 'Black ran out of time';
        }
        room.status = 'finished';
        room.turnStartedAt = null;
        room.drawOfferBy = null;
        this.persistRoom(room);
        this.broadcastRoom(room.code);
        this.broadcastLobby();
      }
    }
  }

  private handleMove(
    ws: ClientSocket,
    code: string,
    from: string,
    to: string,
    promotion?: string
  ): void {
    const room = this.getRoom(code);
    if (!room) {
      this.send(ws, { type: 'error', message: 'Room not found.' });
      return;
    }
    if (room.status !== 'playing') {
      this.send(ws, { type: 'error', message: 'This game is not actively in progress.' });
      return;
    }
    const chess = new Chess(room.fen);
    const turn = chess.turn();
    const expectedSeat = turn === 'w' ? room.white : room.black;
    if (!expectedSeat || expectedSeat.userId !== ws.userId) {
      this.send(ws, { type: 'error', message: 'It is not your turn.' });
      return;
    }

    // Check timeout before applying move
    const now = Date.now();
    if (room.baseMs > 0 && room.turnStartedAt !== null) {
      const elapsed = Math.max(0, now - room.turnStartedAt);
      const nextTime = (turn === 'w' ? room.whiteTimeMs : room.blackTimeMs) - elapsed;
      if (nextTime <= 0) {
        if (turn === 'w') {
          room.whiteTimeMs = 0;
          room.result = 'black_win';
          room.resultReason = 'White ran out of time';
        } else {
          room.blackTimeMs = 0;
          room.result = 'white_win';
          room.resultReason = 'Black ran out of time';
        }
        room.status = 'finished';
        room.turnStartedAt = null;
        this.persistRoom(room);
        this.broadcastRoom(room.code);
        this.broadcastLobby();
        return;
      }
    }

    let moved;
    try {
      moved = chess.move({ from, to, promotion: promotion || 'q' });
    } catch {
      this.send(ws, { type: 'error', message: 'Illegal move.' });
      return;
    }
    if (!moved) {
      this.send(ws, { type: 'error', message: 'Illegal move.' });
      return;
    }

    // Update clocks with increment
    if (room.baseMs > 0 && room.turnStartedAt !== null) {
      const elapsed = Math.max(0, now - room.turnStartedAt);
      if (turn === 'w') {
        room.whiteTimeMs = Math.max(0, room.whiteTimeMs - elapsed + room.incrementMs);
      } else {
        room.blackTimeMs = Math.max(0, room.blackTimeMs - elapsed + room.incrementMs);
      }
    }

    room.fen = chess.fen();
    room.moves.push(moved.san);
    room.lastMove = { from: moved.from, to: moved.to };
    room.drawOfferBy = null;

    if (chess.isGameOver()) {
      room.status = 'finished';
      room.turnStartedAt = null;
      if (chess.isCheckmate()) {
        room.result = turn === 'w' ? 'white_win' : 'black_win';
        room.resultReason = 'Checkmate';
      } else if (chess.isStalemate()) {
        room.result = 'draw';
        room.resultReason = 'Stalemate';
      } else if (chess.isInsufficientMaterial()) {
        room.result = 'draw';
        room.resultReason = 'Insufficient material';
      } else if (chess.isThreefoldRepetition()) {
        room.result = 'draw';
        room.resultReason = 'Threefold repetition';
      } else {
        room.result = 'draw';
        room.resultReason = 'Draw by rule';
      }
    } else {
      room.turnStartedAt = now;
    }

    this.persistRoom(room);
    this.broadcastRoom(room.code);
    if (room.status === 'finished' || room.moves.length === 1) {
      this.broadcastLobby();
    }
  }

  private getPlayerColor(room: GameRoomState, userId: string | undefined): 'w' | 'b' | null {
    if (!userId) return null;
    if (room.white?.userId === userId) return 'w';
    if (room.black?.userId === userId) return 'b';
    return null;
  }

  public initWebSocket(httpServer: HttpServer): void {
    this.loadFromDb();
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws/rooms' });

    this.wss.on('connection', (ws: ClientSocket) => {
      ws.isAlive = true;
      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('message', (raw) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(raw)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = String(msg.type || '');

        if (type === 'auth') {
          const auth = this.resolveAuthFromToken(typeof msg.token === 'string' ? msg.token : undefined);
          if (!auth) {
            this.send(ws, { type: 'error', message: 'Authentication expired. Please refresh.' });
            return;
          }
          ws.userId = auth.userId;
          ws.userName = auth.userName;
          this.send(ws, { type: 'auth:ok', userId: auth.userId, userName: auth.userName });
          return;
        }

        if (!ws.userId) {
          this.send(ws, { type: 'error', message: 'Authenticate before sending room actions.' });
          return;
        }

        if (type === 'lobby:subscribe') {
          ws.inLobby = true;
          this.lobbyClients.add(ws);
          this.send(ws, { type: 'lobby:update', rooms: this.getPublicSummaries() });
          return;
        }

        if (type === 'lobby:unsubscribe') {
          ws.inLobby = false;
          this.lobbyClients.delete(ws);
          return;
        }

        if (type === 'room:subscribe') {
          const code = String(msg.code || '').trim().toUpperCase();
          const room = this.rooms.get(code);
          if (!room) {
            this.send(ws, { type: 'error', message: 'Room not found.' });
            return;
          }
          this.detachFromRoom(ws);
          ws.roomCode = code;
          if (!this.roomClients.has(code)) this.roomClients.set(code, new Set());
          this.roomClients.get(code)!.add(ws);
          this.broadcastRoom(code);
          return;
        }

        if (type === 'room:leave') {
          this.detachFromRoom(ws);
          return;
        }

        if (type === 'room:move') {
          const code = ws.roomCode || String(msg.code || '').trim().toUpperCase();
          const from = String(msg.from || '');
          const to = String(msg.to || '');
          const promotion = typeof msg.promotion === 'string' ? msg.promotion : undefined;
          this.handleMove(ws, code, from, to, promotion);
          return;
        }

        if (type === 'room:resign') {
          const code = ws.roomCode || String(msg.code || '').trim().toUpperCase();
          const room = this.getRoom(code);
          if (!room || room.status !== 'playing') return;
          const color = this.getPlayerColor(room, ws.userId);
          if (!color) return;
          room.status = 'finished';
          room.turnStartedAt = null;
          room.drawOfferBy = null;
          room.result = color === 'w' ? 'black_win' : 'white_win';
          room.resultReason = `${color === 'w' ? 'White' : 'Black'} resigned`;
          this.persistRoom(room);
          this.broadcastRoom(room.code);
          this.broadcastLobby();
          return;
        }

        if (type === 'room:draw_offer') {
          const code = ws.roomCode || String(msg.code || '').trim().toUpperCase();
          const room = this.getRoom(code);
          if (!room || room.status !== 'playing') return;
          const color = this.getPlayerColor(room, ws.userId);
          if (!color) return;
          room.drawOfferBy = color;
          this.persistRoom(room);
          this.broadcastRoom(room.code);
          return;
        }

        if (type === 'room:draw_respond') {
          const code = ws.roomCode || String(msg.code || '').trim().toUpperCase();
          const room = this.getRoom(code);
          if (!room || room.status !== 'playing' || !room.drawOfferBy) return;
          const color = this.getPlayerColor(room, ws.userId);
          if (!color || color === room.drawOfferBy) return;
          if (Boolean(msg.accept)) {
            room.status = 'finished';
            room.turnStartedAt = null;
            room.result = 'draw';
            room.resultReason = 'Draw by agreement';
            room.drawOfferBy = null;
            this.broadcastLobby();
          } else {
            room.drawOfferBy = null;
          }
          this.persistRoom(room);
          this.broadcastRoom(room.code);
          return;
        }

        if (type === 'room:rematch') {
          const code = ws.roomCode || String(msg.code || '').trim().toUpperCase();
          const room = this.getRoom(code);
          if (!room || room.status !== 'finished') return;
          const color = this.getPlayerColor(room, ws.userId);
          if (!color || !room.white || !room.black) return;
          // Swap colors cleanly for the rematch
          const oldWhite = room.white;
          room.white = room.black;
          room.black = oldWhite;
          room.fen = new Chess().fen();
          room.moves = [];
          room.lastMove = null;
          room.whiteTimeMs = room.baseMs;
          room.blackTimeMs = room.baseMs;
          room.turnStartedAt = Date.now();
          room.status = 'playing';
          room.result = null;
          room.resultReason = null;
          room.drawOfferBy = null;
          this.persistRoom(room);
          this.broadcastRoom(room.code);
          this.broadcastLobby();
          return;
        }

        if (type === 'room:chat') {
          const code = ws.roomCode || String(msg.code || '').trim().toUpperCase();
          const room = this.getRoom(code);
          if (!room) return;
          const text = String(msg.text || '').trim().slice(0, 240);
          if (!text) return;
          const clientMsgId = typeof msg.clientMsgId === 'string' ? msg.clientMsgId.slice(0, 64) : undefined;
          const msgId = clientMsgId || makeId('msg');
          // Idempotent guard against duplicate chat delivery
          if (room.chat.some((m) => m.id === msgId)) return;
          const entry: RoomChatMessage = {
            id: msgId,
            senderId: ws.userId,
            senderName: ws.userName || 'Player',
            text,
            createdAt: new Date().toISOString(),
          };
          room.chat = [...room.chat, entry].slice(-80);
          this.persistRoom(room);
          this.broadcastRoom(room.code);
        }
      });

      ws.on('close', () => {
        this.lobbyClients.delete(ws);
        this.detachFromRoom(ws);
      });
    });

    // Heartbeat & active-clock timeout sweep
    this.clockTimer = setInterval(() => {
      this.applyClockSweep();
      if (!this.wss) return;
      for (const client of this.wss.clients as Set<ClientSocket>) {
        if (client.isAlive === false) {
          client.terminate();
          continue;
        }
        client.isAlive = false;
        client.ping();
      }
    }, 1000);

    this.wss.on('close', () => {
      if (this.clockTimer) clearInterval(this.clockTimer);
    });
  }
}

export const roomsManager = new RoomsManager();
