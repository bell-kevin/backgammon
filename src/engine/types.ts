/**
 * Core types for the backgammon rules engine.
 *
 * Player 0 is White and player 1 is Black. White moves from its 24-point
 * down to its 1-point and bears off from points 1 to 6; Black does the same
 * in its own numbering, which is the mirror image of White's.
 */
export type Player = 0 | 1;

/** In a player's own point numbering, 25 is the bar. */
export const BAR = 25;
/** In a player's own point numbering, 0 is "borne off". */
export const OFF = 0;
export const CHECKERS = 15;

/**
 * A position on the board.
 *
 * `board[k]` is White's point k + 1. A positive count is White checkers and a
 * negative count is Black checkers.
 */
export interface Position {
  board: number[];
  bar: [number, number];
  off: [number, number];
}

/**
 * One checker moved by one die, in the mover's own numbering:
 * 25 is the bar and 0 is off the board.
 */
export interface Move {
  from: number;
  to: number;
  die: number;
  hit: boolean;
}

export type Dice = [number, number];
