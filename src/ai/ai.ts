/**
 * The computer opponent: choosing a play, and doubling-cube decisions.
 *
 * Plays are scored with the evaluator in evaluate.ts. The stronger levels also
 * look one roll ahead: for their best few candidate plays they try all 21
 * rolls the opponent could throw, assume the opponent answers each one with
 * its best play, and keep the candidate that holds up best on average.
 */
import { flip, toLocal, type Local } from '../engine/position.ts';
import { legalPlays, type Play } from '../engine/moves.ts';
import type { Dice, Move, Player, Position } from '../engine/types.ts';
import { ALL_ROLLS, evaluate, hasContact, raceWinChance } from './evaluate.ts';
import type { AiLevel } from '../engine/game.ts';

/** Value of a finished game for the winner: 1, 2 for a gammon, 3 for a backgammon. */
function winValue(opp: number[]): number {
  if (opp[25] > 0) return 1;
  for (let i = 0; i <= 6; i++) if (opp[i] > 0) return 3; // bar or my home board
  return 2;
}

/** Score of a play for the side making it, opponent to roll next. */
function scorePlay(p: Play): number {
  if (p.me[0] === 15) return 10 + winValue(p.opp);
  return evaluate(p.me, p.opp);
}

/** Looks one roll ahead: the average of the opponent's best replies. */
function lookAhead(p: Play): number {
  if (p.me[0] === 15) return 10 + winValue(p.opp);
  const theirs = flip({ me: p.me, opp: p.opp });
  let total = 0;
  for (const [a, b, w] of ALL_ROLLS) {
    const replies = legalPlays(theirs, [a, b]);
    let best = -Infinity;
    if (replies.length === 0) best = evaluate(theirs.me, theirs.opp);
    for (const r of replies) {
      const v = scorePlay(r);
      if (v > best) best = v;
      if (best >= 10) break;
    }
    total += -best * w;
  }
  return total / 36;
}

export interface Choice {
  moves: Move[];
  score: number;
}

/** Small seeded random number generator so tests can pin the weak levels down. */
export function makeRng(seed: number): () => number {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

const NOISE: Record<AiLevel, number> = { easy: 0.35, medium: 0.06, hard: 0, expert: 0 };
const LOOKAHEAD: Record<AiLevel, number> = { easy: 0, medium: 0, hard: 4, expert: 14 };

/** Ranks every legal play for `player`, best first. */
export function rankPlays(position: Position, player: Player, dice: Dice, lookahead = 0): Choice[] {
  const plays = legalPlays(toLocal(position, player), dice);
  const ranked = plays
    .map((p) => ({ play: p, score: scorePlay(p) }))
    .sort((a, b) => b.score - a.score);
  const deep = ranked.slice(0, lookahead).map((r) => ({ play: r.play, score: lookAhead(r.play) }));
  deep.sort((a, b) => b.score - a.score);
  const rest = ranked.slice(lookahead).map((r) => ({ play: r.play, score: r.score - 100 }));
  return [...deep, ...rest].map((r) => ({ moves: r.play.moves, score: r.score }));
}

/** The play the computer makes, or an empty list when it cannot move. */
export function choosePlay(
  position: Position,
  player: Player,
  dice: Dice,
  level: AiLevel,
  rng: () => number = Math.random,
): Move[] {
  const plays = legalPlays(toLocal(position, player), dice);
  if (plays.length === 0) return [];
  if (plays.length === 1) return plays[0].moves;
  const noise = NOISE[level];
  if (noise > 0) {
    let best = plays[0];
    let bestScore = -Infinity;
    for (const p of plays) {
      // Never throw away a win.
      const s = scorePlay(p) + (p.me[0] === 15 ? 0 : (rng() - 0.5) * 2 * noise);
      if (s > bestScore) {
        bestScore = s;
        best = p;
      }
    }
    return best.moves;
  }
  return rankPlays(position, player, dice, LOOKAHEAD[level])[0].moves;
}

/**
 * Chance that `player` wins from here when it is their turn to roll. Races use
 * the race formula; other positions average the best play over all 21 rolls.
 */
export function winChanceOnRoll(position: Position, player: Player): number {
  const local: Local = toLocal(position, player);
  if (!hasContact(local.me, local.opp)) {
    const theirs = flip(local).me;
    return raceWinChance(local.me, theirs);
  }
  let total = 0;
  for (const [a, b, w] of ALL_ROLLS) {
    const plays = legalPlays(local, [a, b]);
    let best = plays.length === 0 ? evaluate(local.me, local.opp) : -Infinity;
    for (const p of plays) best = Math.max(best, scorePlay(p) >= 10 ? 1 : scorePlay(p));
    total += best * w;
  }
  const eq = Math.max(-1, Math.min(1, total / 36));
  return (eq + 1) / 2;
}

export interface CubeContext {
  position: Position;
  /** The computer's side. */
  player: Player;
  cubeValue: number;
  /** Points to win the match, 0 for money play. */
  matchLength: number;
  score: [number, number];
  /** Whether the Crawford game has already been played. */
  postCrawford: boolean;
}

const needs = (c: CubeContext, p: Player) => c.matchLength - c.score[p];

/** Should the computer double before rolling? */
export function shouldDouble(c: CubeContext): boolean {
  const opp: Player = c.player === 0 ? 1 : 0;
  if (c.matchLength > 0) {
    const mine = needs(c, c.player);
    const theirs = needs(c, opp);
    // Winning this game at the current stake already wins the match.
    if (c.cubeValue >= mine) return false;
    // Post-Crawford, the trailer doubles at once: the leader needs only one point.
    if (c.postCrawford && theirs === 1) return true;
  }
  const p = winChanceOnRoll(c.position, c.player);
  if (p < 0.68) return false;
  if (p > 0.9) {
    // Too good: keep playing for a gammon when the opponent still has
    // checkers far from home and none borne off.
    const local = toLocal(c.position, c.player);
    const theirs = flip(local).me;
    let back = theirs[25];
    for (let i = 13; i <= 24; i++) back += theirs[i];
    if (theirs[0] === 0 && back >= 3 && hasContact(local.me, local.opp)) return false;
  }
  return true;
}

/** Should the computer take a double? (Otherwise it passes.) */
export function shouldTake(c: CubeContext): boolean {
  const opp: Player = c.player === 0 ? 1 : 0;
  if (c.matchLength > 0) {
    // If passing loses the match anyway, taking can only help.
    if (c.score[opp] + c.cubeValue >= c.matchLength) return true;
  }
  const pOpp = winChanceOnRoll(c.position, opp);
  return 1 - pOpp >= (c.matchLength > 0 ? 0.25 : 0.22);
}

/** Money play with beavers: redouble straight back when clearly the favourite. */
export function shouldBeaver(c: CubeContext): boolean {
  const opp: Player = c.player === 0 ? 1 : 0;
  return 1 - winChanceOnRoll(c.position, opp) >= 0.56;
}
