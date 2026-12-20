/**
 * Board layout in SVG units. The board is drawn with White's home board at the
 * bottom right (or bottom left when mirrored) and the bear-off tray beside it.
 *
 * Locations are named from White's side: "p1".."p24" for points, "bar0" and
 * "bar1" for each player's checkers on the bar, "off0" and "off1" for the
 * checkers each has borne off.
 */
import type { Player } from '../engine/types.ts';

export const W = 1000;
export const H = 760;
export const FRAME = 22;
export const TRAY = 78;
export const BAR_W = 64;
export const PW = (W - 3 * FRAME - TRAY - BAR_W) / 12; // point width
export const R = PW * 0.46; // checker radius
export const STACK = (H - 2 * FRAME - 100) / 2; // length of a point's stack area
export const MID = H / 2;

export type Loc = `p${number}` | `bar${Player}` | `off${Player}`;

export const locFor = (player: Player, own: number): Loc =>
  own === 25 ? `bar${player}` : own === 0 ? `off${player}` : `p${player === 0 ? own : 25 - own}`;

/** A player's own point number for a location, or null if it is not theirs. */
export function ownFor(player: Player, loc: Loc): number | null {
  if (loc.startsWith('bar')) return loc === `bar${player}` ? 25 : null;
  if (loc.startsWith('off')) return loc === `off${player}` ? 0 : null;
  const abs = Number(loc.slice(1));
  return player === 0 ? abs : 25 - abs;
}

export class Geometry {
  constructor(public mirror: boolean) {}

  /** Flips an x position when the home board is on the left. */
  x(x: number): number {
    return this.mirror ? W - x : x;
  }

  /** Left edge (unmirrored) of the column a point sits in: 0-11 left to right. */
  colLeft(col: number): number {
    return FRAME + col * PW + (col >= 6 ? BAR_W : 0);
  }

  /** Column (0-11, left to right before mirroring) and row of White's point. */
  pointCol(abs: number): { col: number; top: boolean } {
    return abs <= 12 ? { col: 12 - abs, top: false } : { col: abs - 13, top: true };
  }

  pointCenterX(abs: number): number {
    const { col } = this.pointCol(abs);
    return this.x(this.colLeft(col) + PW / 2);
  }

  barX(): number {
    return this.x(FRAME + 6 * PW + BAR_W / 2);
  }

  trayX(): number {
    return this.x(W - FRAME - TRAY / 2);
  }

  /** Centre of the i-th checker (0 = nearest the edge) in a stack of n. */
  checker(loc: Loc, i: number, n: number): { x: number; y: number } {
    if (loc.startsWith('p')) {
      const abs = Number(loc.slice(1));
      const { top } = this.pointCol(abs);
      const step = n <= 5 ? 2 * R : (STACK - 2 * R) / (n - 1);
      const y = top ? FRAME + R + i * step : H - FRAME - R - i * step;
      return { x: this.pointCenterX(abs), y };
    }
    if (loc.startsWith('bar')) {
      const player = Number(loc.slice(3));
      const step = n <= 3 ? 2 * R * 0.95 : (STACK - 120) / Math.max(n - 1, 1);
      const off = 58 + R + i * Math.min(step, 2 * R * 0.95);
      return { x: this.barX(), y: player === 0 ? MID + off : MID - off };
    }
    // Borne-off checkers are drawn as slabs in the tray.
    const player = Number(loc.slice(3));
    const y = player === 0 ? H - FRAME - 14 - i * 17 : FRAME + 14 + i * 17;
    return { x: this.trayX(), y };
  }

  /** The location under an SVG point, for drag and drop. */
  hit(px: number, py: number): Loc | null {
    const x = this.mirror ? W - px : px;
    if (x >= W - FRAME - TRAY - FRAME / 2) return py >= MID ? 'off0' : 'off1';
    const barLeft = FRAME + 6 * PW;
    if (x >= barLeft && x <= barLeft + BAR_W) return py >= MID ? 'bar0' : 'bar1';
    if (x < FRAME || x > FRAME + 12 * PW + BAR_W) return null;
    const col = x < barLeft ? Math.floor((x - FRAME) / PW) : 6 + Math.floor((x - barLeft - BAR_W) / PW);
    if (col < 0 || col > 11) return null;
    const top = py < MID;
    const abs = top ? col + 13 : 12 - col;
    return `p${abs}`;
  }
}
