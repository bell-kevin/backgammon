import type { Position } from '../src/engine/types.ts';

/**
 * Builds a position from White's and Black's checkers, each given in that
 * player's own point numbering, e.g. white({6: 2, 5: 3}).
 * 'bar' and 'off' are given separately; missing checkers default to off.
 */
export function makePosition(
  white: Record<number, number>,
  black: Record<number, number>,
  bar: [number, number] = [0, 0],
  off?: [number, number],
): Position {
  const board = new Array<number>(24).fill(0);
  let w = bar[0];
  let b = bar[1];
  for (const [p, n] of Object.entries(white)) {
    board[Number(p) - 1] += n;
    w += n;
  }
  for (const [p, n] of Object.entries(black)) {
    if (board[24 - Number(p)] !== 0) throw new Error(`point ${p} shared`);
    board[24 - Number(p)] -= n;
    b += n;
  }
  return { board, bar, off: off ?? [15 - w, 15 - b] };
}
