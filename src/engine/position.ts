import { BAR, CHECKERS, OFF, type Player, type Position } from './types.ts';

/** Index into `Position.board` for a point in `player`'s own numbering (1-24). */
export const boardIndex = (player: Player, point: number): number =>
  player === 0 ? point - 1 : 24 - point;

/** White's absolute point number (1-24) for a point in `player`'s numbering. */
export const absolutePoint = (player: Player, point: number): number =>
  player === 0 ? point : 25 - point;

/** The standard starting position. */
export function initialPosition(): Position {
  const board = new Array<number>(24).fill(0);
  const setup: Array<[number, number]> = [
    [24, 2],
    [13, 5],
    [8, 3],
    [6, 5],
  ];
  for (const [point, count] of setup) {
    board[boardIndex(0, point)] = count;
    board[boardIndex(1, point)] = -count;
  }
  return { board, bar: [0, 0], off: [0, 0] };
}

export const clonePosition = (p: Position): Position => ({
  board: p.board.slice(),
  bar: [p.bar[0], p.bar[1]],
  off: [p.off[0], p.off[1]],
});

/** How many of `player`'s checkers stand on a point in their own numbering. */
export function checkersOn(p: Position, player: Player, point: number): number {
  if (point === BAR) return p.bar[player];
  if (point === OFF) return p.off[player];
  const v = p.board[boardIndex(player, point)];
  return player === 0 ? Math.max(v, 0) : Math.max(-v, 0);
}

/**
 * A position seen from one player's side, used by the move generator and the
 * AI. `me[i]` is the mover's checkers on their own point i, with me[25] the
 * bar and me[0] borne off. `opp[i]` is the opponent's checkers on the mover's
 * point i: opp[0] is the opponent's bar (they enter on the mover's points
 * 1-6) and opp[25] is what the opponent has borne off.
 */
export interface Local {
  me: number[];
  opp: number[];
}

export function toLocal(p: Position, player: Player): Local {
  const me = new Array<number>(26).fill(0);
  const opp = new Array<number>(26).fill(0);
  const other: Player = player === 0 ? 1 : 0;
  for (let i = 1; i <= 24; i++) {
    const v = p.board[boardIndex(player, i)];
    if (player === 0) {
      if (v > 0) me[i] = v;
      else if (v < 0) opp[i] = -v;
    } else {
      if (v < 0) me[i] = -v;
      else if (v > 0) opp[i] = v;
    }
  }
  me[BAR] = p.bar[player];
  me[OFF] = p.off[player];
  opp[0] = p.bar[other];
  opp[25] = p.off[other];
  return { me, opp };
}

export function fromLocal(l: Local, player: Player): Position {
  const board = new Array<number>(24).fill(0);
  const sign = player === 0 ? 1 : -1;
  for (let i = 1; i <= 24; i++) {
    const idx = boardIndex(player, i);
    if (l.me[i]) board[idx] = sign * l.me[i];
    else if (l.opp[i]) board[idx] = -sign * l.opp[i];
  }
  const bar: [number, number] = [0, 0];
  const off: [number, number] = [0, 0];
  const other: Player = player === 0 ? 1 : 0;
  bar[player] = l.me[BAR];
  off[player] = l.me[OFF];
  bar[other] = l.opp[0];
  off[other] = l.opp[25];
  return { board, bar, off };
}

/** Swaps sides: the opponent's view of the same position. */
export function flip(l: Local): Local {
  const me = new Array<number>(26);
  const opp = new Array<number>(26);
  for (let i = 0; i < 26; i++) {
    me[i] = l.opp[25 - i];
    opp[i] = l.me[25 - i];
  }
  return { me, opp };
}

/** Pip count: the total distance `player` still has to move to bear off. */
export function pipCount(p: Position, player: Player): number {
  let pips = p.bar[player] * 25;
  for (let i = 1; i <= 24; i++) pips += checkersOn(p, player, i) * i;
  return pips;
}

/** Sanity check used by tests: 15 checkers each, no shared points. */
export function isValidPosition(p: Position): boolean {
  let white = p.bar[0] + p.off[0];
  let black = p.bar[1] + p.off[1];
  for (const v of p.board) {
    if (v > 0) white += v;
    else black -= v;
  }
  return white === CHECKERS && black === CHECKERS;
}
