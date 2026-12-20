/**
 * Legal move generation.
 *
 * Everything here works on a `Local` view (see position.ts), in the mover's
 * own numbering: checkers move from high points to low points, 25 is the bar
 * and 0 is off.
 *
 * The rules this enforces (from the standard rules of backgammon):
 * - A checker on the bar must enter before any other checker moves. It enters
 *   on the opponent's home board, on point 25 - die in the mover's numbering.
 * - A checker may not land on a point held by two or more opposing checkers.
 *   Landing on a single opposing checker (a blot) hits it to the bar.
 * - Bearing off is allowed only once all 15 checkers are in the home board
 *   (points 1-6). A die removes a checker from the matching point. A higher
 *   die may bear off from the highest occupied point when no checker stands
 *   on a higher point than the one it removes from.
 * - Each die is a separate move, doubles are played four times, and a player
 *   must use as many dice as possible. When only one of two different dice can
 *   be used, the larger one must be used if it can be.
 */
import { BAR, CHECKERS, OFF, type Dice, type Move } from './types.ts';
import type { Local } from './position.ts';

const allHome = (me: number[]): boolean => {
  if (me[BAR] > 0) return false;
  for (let i = 7; i <= 24; i++) if (me[i] > 0) return false;
  return true;
};

/** Every legal single move for one die, ignoring the rest of the roll. */
export function singleMoves(me: number[], opp: number[], die: number): Move[] {
  const moves: Move[] = [];
  if (me[BAR] > 0) {
    const to = BAR - die;
    if (opp[to] < 2) moves.push({ from: BAR, to, die, hit: opp[to] === 1 });
    return moves;
  }
  const home = allHome(me);
  for (let from = 24; from >= 1; from--) {
    if (me[from] === 0) continue;
    const to = from - die;
    if (to >= 1) {
      if (opp[to] < 2) moves.push({ from, to, die, hit: opp[to] === 1 });
    } else if (home) {
      if (to === 0) {
        moves.push({ from, to: OFF, die, hit: false });
      } else {
        // Higher die: only from the highest occupied point.
        let higher = false;
        for (let j = from + 1; j <= 6; j++) {
          if (me[j] > 0) {
            higher = true;
            break;
          }
        }
        if (!higher) moves.push({ from, to: OFF, die, hit: false });
      }
    }
  }
  return moves;
}

/** Plays one move in place on a Local view. */
export function applyLocal(me: number[], opp: number[], m: Move): void {
  me[m.from]--;
  if (m.to === OFF) {
    me[OFF]++;
  } else {
    if (m.hit) {
      opp[m.to] = 0;
      opp[0]++;
    }
    me[m.to]++;
  }
}

/** Takes back a move made by applyLocal. */
export function undoLocal(me: number[], opp: number[], m: Move): void {
  if (m.to === OFF) {
    me[OFF]--;
  } else {
    me[m.to]--;
    if (m.hit) {
      opp[0]--;
      opp[m.to] = 1;
    }
  }
  me[m.from]++;
}

/** The dice a roll gives to play: four of a kind for doubles. */
export const diceToPlay = (dice: Dice): number[] =>
  dice[0] === dice[1] ? [dice[0], dice[0], dice[0], dice[0]] : [dice[0], dice[1]];

const without = (dice: number[], k: number): number[] => {
  const r = dice.slice();
  r.splice(k, 1);
  return r;
};

/**
 * How many of `dice` can be played from here. Bearing off the 15th checker
 * ends the game, so it counts as having used every remaining die.
 *
 * With doubles every die is the same, so moves are tried in order of
 * non-increasing starting point (`maxFrom`): any set of moves can be played in
 * that order, which keeps the search small without missing anything.
 */
export function maxDiceUsable(me: number[], opp: number[], dice: number[], maxFrom = BAR): number {
  if (dice.length === 0) return 0;
  if (me[OFF] === CHECKERS) return dice.length;
  const doubles = dice.every((d) => d === dice[0]);
  let best = 0;
  const tried: number[] = [];
  for (let k = 0; k < dice.length; k++) {
    const d = dice[k];
    if (tried.includes(d)) continue;
    tried.push(d);
    const rest = without(dice, k);
    for (const m of singleMoves(me, opp, d)) {
      if (doubles && m.from > maxFrom) continue;
      applyLocal(me, opp, m);
      const used = 1 + maxDiceUsable(me, opp, rest, doubles ? m.from : BAR);
      undoLocal(me, opp, m);
      if (used > best) {
        best = used;
        if (best === dice.length) return best;
      }
    }
  }
  return best;
}

/** A string that identifies a Local position, used to merge equal plays. */
export const localKey = (me: number[], opp: number[]): string => me.join(',') + '|' + opp.join(',');

export interface Play {
  moves: Move[];
  me: number[];
  opp: number[];
}

/**
 * Every legal way to play a roll, one per distinct resulting position. Each
 * play uses as many dice as the rules require, and the larger die when only
 * one of two can be used.
 */
export function legalPlays(local: Local, dice: Dice): Play[] {
  const me = local.me.slice();
  const opp = local.opp.slice();
  const all = diceToPlay(dice);
  const doubles = dice[0] === dice[1];
  const max = maxDiceUsable(me, opp, all);
  if (max === 0) return [];
  const seen = new Map<string, Play>();
  const seq: Move[] = [];

  const walk = (rest: number[], maxFrom: number) => {
    if (seq.length === max || me[OFF] === CHECKERS) {
      if (seq.length === 0) return;
      const key = localKey(me, opp);
      if (!seen.has(key)) seen.set(key, { moves: seq.slice(), me: me.slice(), opp: opp.slice() });
      return;
    }
    const tried: number[] = [];
    for (let k = 0; k < rest.length; k++) {
      const d = rest[k];
      if (tried.includes(d)) continue;
      tried.push(d);
      const next = without(rest, k);
      for (const m of singleMoves(me, opp, d)) {
        if (doubles && m.from > maxFrom) continue;
        applyLocal(me, opp, m);
        // Only follow moves that can still lead to a full-length play.
        if (seq.length + 1 + maxDiceUsable(me, opp, next, doubles ? m.from : BAR) >= max) {
          seq.push(m);
          walk(next, doubles ? m.from : BAR);
          seq.pop();
        }
        undoLocal(me, opp, m);
      }
    }
  };
  walk(all, BAR);

  let plays = [...seen.values()];
  if (!doubles && max === 1) {
    const larger = Math.max(dice[0], dice[1]);
    const withLarger = plays.filter((p) => p.moves[0].die === larger);
    if (withLarger.length > 0) plays = withLarger;
  }
  return plays;
}

/** Number of dice the whole roll must use from the start of the turn. */
export const requiredMoveCount = (local: Local, dice: Dice): number =>
  maxDiceUsable(local.me.slice(), local.opp.slice(), diceToPlay(dice));

/** The dice not yet used, given the moves already made this turn. */
export function remainingDice(dice: Dice, made: Move[]): number[] {
  const rest = diceToPlay(dice);
  for (const m of made) {
    const k = rest.indexOf(m.die);
    if (k >= 0) rest.splice(k, 1);
  }
  return rest;
}

/**
 * The single moves that may be played next, part way through a turn. A move
 * is allowed when the turn can still be finished with as many dice as the
 * rules require (`required`), and with the larger-die rule when only one die
 * of two can be used.
 */
export function nextMoves(local: Local, dice: Dice, made: Move[], required: number): Move[] {
  if (made.length >= required) return [];
  const me = local.me.slice();
  const opp = local.opp.slice();
  if (me[OFF] === CHECKERS) return [];
  const rest = remainingDice(dice, made);
  const need = required - made.length;
  const result: Move[] = [];
  const tried: number[] = [];
  for (let k = 0; k < rest.length; k++) {
    const d = rest[k];
    if (tried.includes(d)) continue;
    tried.push(d);
    const next = without(rest, k);
    for (const m of singleMoves(me, opp, d)) {
      applyLocal(me, opp, m);
      if (1 + maxDiceUsable(me, opp, next) >= need) result.push(m);
      undoLocal(me, opp, m);
    }
  }
  if (required === 1 && dice[0] !== dice[1] && made.length === 0) {
    const larger = Math.max(dice[0], dice[1]);
    if (result.some((m) => m.die === larger)) return result.filter((m) => m.die === larger);
  }
  return result;
}

/** The same move, checked against a list of legal moves (die included). */
export const sameMove = (a: Move, b: Move): boolean =>
  a.from === b.from && a.to === b.to && a.die === b.die;

/**
 * Standard notation for a play, in the mover's numbering: "13/8 6/5*",
 * "bar/22", "6/off". Repeated moves are collapsed as "8/2(2)".
 */
export function formatPlay(moves: Move[]): string {
  if (moves.length === 0) return 'no move';
  const fmt = (n: number) => (n === BAR ? 'bar' : n === OFF ? 'off' : String(n));
  const parts = moves.map((m) => `${fmt(m.from)}/${fmt(m.to)}${m.hit ? '*' : ''}`);
  const counts = new Map<string, number>();
  for (const p of parts) counts.set(p, (counts.get(p) ?? 0) + 1);
  return [...counts.entries()].map(([p, n]) => (n > 1 ? `${p}(${n})` : p)).join(' ');
}
