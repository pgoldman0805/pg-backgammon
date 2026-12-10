/**
 * The wire protocol and shared constants for remote play.
 *
 * Types and constants only, no logic, so the browser client and the Worker
 * room both import it. The seat token travels in the WebSocket URL query
 * (`?seat=`), not in `hello`, so the host maps socket to side before any
 * message is parsed.
 */

import type { PlayAction } from '../play/reduce';
import type { Die, MatchState, Player } from '../rules';

/**
 * Bumped whenever an older client could misread the room. v2: display names,
 * the per-turn move clock (msLeft, forfeitBy) and cancelledBy; a v1 client in a
 * timed room would have timed out without ever seeing a countdown.
 */
export const PROTOCOL_VERSION = 2;

export type Side = Player;

export interface RoomConfig {
  readonly length: number;
  /** Seconds a player has for each of their turns; absent or 0 means no clock. */
  readonly moveSeconds?: number;
}

/** The per-turn clock choices offered at creation, in seconds (0 = off). */
export const MOVE_SECONDS_PRESETS = [0, 15, 30, 60, 120] as const;
export const DEFAULT_MOVE_SECONDS = 30;
/**
 * How long past the visible deadline the room still accepts the mover's
 * frame before forfeiting, so a move sent with a second to spare is not lost
 * to network latency. The countdown shows 0 during the grace.
 */
export const MOVE_GRACE_MS = 1000;

export const MAX_NAME_LENGTH = 20;

/** Display names by side; null until that player has set one. */
export interface PlayerNames {
  readonly white: string | null;
  readonly black: string | null;
}

export type RoomStatus = 'waiting' | 'playing' | 'finished' | 'expired';

export interface Presence {
  readonly white: boolean;
  readonly black: boolean;
}

export type RejectReason =
  | 'not-your-turn'
  | 'illegal'
  | 'not-allowed'
  | 'not-playing'
  | 'busy';

export type ClientMessage =
  | { type: 'hello'; version: number; name?: string }
  | { type: 'act'; action: PlayAction }
  | { type: 'resync' };

export type ServerMessage =
  | {
      type: 'snapshot';
      seq: number;
      match: MatchState | null;
      status: RoomStatus;
      presence: Presence;
      /** Newer fields are optional so an older cached client keeps working. */
      names?: PlayerNames;
      /** Ms left on the mover's turn clock, null when there is no running clock. */
      msLeft?: number | null;
      /** The side that ran out of time and forfeited, if any. */
      forfeitBy?: Side | null;
      /** The side that cancelled the game, if it was cancelled. */
      cancelledBy?: Side | null;
    }
  | {
      type: 'applied';
      seq: number;
      side: Side;
      action: PlayAction;
      dice: readonly Die[];
      msLeft?: number | null;
    }
  | { type: 'rejected'; seq: number; reason: RejectReason }
  | { type: 'presence'; presence: Presence }
  | { type: 'names'; names: PlayerNames };

export interface RoomSummary {
  readonly roomId: string;
  readonly config: RoomConfig;
  readonly status: RoomStatus;
  readonly seats: Presence;
  readonly names?: PlayerNames;
  /** Whose decision it is while playing; 'either' between games, else null. */
  readonly toMove?: Side | 'either' | null;
  readonly forfeitBy?: Side | null;
  readonly cancelledBy?: Side | null;
}

export interface CreateRoomResponse {
  readonly roomId: string;
  readonly side: 'white';
  readonly seatToken: string;
}

export interface JoinRoomResponse {
  readonly side: 'black';
  readonly seatToken: string;
}

export const CLOSE_BAD_TOKEN = 4001;
export const CLOSE_VERSION = 4002;
export const CLOSE_EXPIRED = 4003;
export const CLOSE_FULL = 4004;

export const ROOM_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** An invite nobody has accepted lapses sooner than a game in progress. */
export const WAITING_TTL_MS = 24 * 60 * 60 * 1000;
export const FINISHED_TTL_MS = 24 * 60 * 60 * 1000;
