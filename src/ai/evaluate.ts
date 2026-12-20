/**
 * A hand-tuned position evaluator.
 *
 * `evaluate(me, opp)` scores a position for the side that has just moved,
 * with the opponent about to roll. The result is an equity estimate between
 * about -1 (a sure loss) and +1 (a sure win), so racing and contact positions
 * can be compared with each other.
 */
const ROLLS: Array<[number, number, number]> = [];
for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) ROLLS.push([a, b, a === b ? 1 : 2]);
/** The 21 different rolls, with how many of the 36 ways each comes up. */
export const ALL_ROLLS = ROLLS;

/** Standard normal cumulative distribution (Zelen and Severo approximation). */
export function normalCdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

export function pips(side: number[]): number {
  let total = 0;
  for (let i = 1; i <= 25; i++) total += side[i] * i;
  return total;
}

/** Whether either side still has checkers to pass the other's. */
export function hasContact(me: number[], opp: number[]): boolean {
  let myBack = 0;
  for (let i = 25; i >= 1; i--) {
    if (me[i] > 0) {
      myBack = i;
      break;
    }
  }
  let oppBack = 25;
  for (let j = 0; j <= 24; j++) {
    if (opp[j] > 0) {
      oppBack = j;
      break;
    }
  }
  return myBack > oppBack;
}

/** Pip count plus a little for wasted pips when bearing off. */
function effectivePips(side: number[]): number {
  let raw = pips(side);
  const left = 15 - side[0];
  raw += side[1] * 1 + side[2] * 0.6 + side[3] * 0.3;
  // Each roll bears off at most two checkers (four with doubles).
  return Math.max(raw, left * 4.4);
}

/**
 * Chance that the player on roll wins a pure race, from a Kleinman-style
 * formula on effective pip counts.
 */
export function raceWinChance(onRoll: number[], other: number[]): number {
  const a = effectivePips(onRoll);
  const b = effectivePips(other);
  const d = b - a + 4; // being on roll is worth about four pips
  const s = Math.max(a + b - 4, 8);
  return normalCdf(d / Math.sqrt(2 * s));
}

const madeHome = (side: number[], from: number, to: number) => {
  let n = 0;
  for (let i = from; i <= to; i++) if (side[i] >= 2) n++;
  return n;
};

const POINT_VALUE = [0, 0.02, 0.035, 0.055, 0.085, 0.11, 0.1, 0.08, 0.045, 0.03, 0.02, 0.015, 0.01];
const PRIME_VALUE = [0, 0, 0.02, 0.06, 0.12, 0.2, 0.32];

/** How well a side is placed, apart from pips and blots. */
function structure(side: number[], other: number[]): number {
  let score = 0;
  for (let i = 1; i <= 12; i++) if (side[i] >= 2) score += POINT_VALUE[i];

  // The longest run of made points, worth most with enemy checkers behind it.
  // `other` is in this side's numbering: its checkers move from low to high.
  let best = 0;
  let bestLow = 0;
  let run = 0;
  for (let i = 1; i <= 24; i++) {
    if (side[i] >= 2) {
      run++;
      if (run > best) {
        best = run;
        bestLow = i - run + 1;
      }
    } else run = 0;
  }
  if (best >= 2) {
    let trapped = 0;
    for (let j = 0; j < bestLow; j++) trapped += other[j];
    score += PRIME_VALUE[Math.min(best, 6)] * (trapped > 0 ? 1 : 0.3);
  }

  // Anchors in the opponent's home board.
  for (let i = 19; i <= 24; i++) if (side[i] >= 2) score += i === 20 || i === 21 ? 0.06 : 0.035;

  // `other`'s home board is this side's points 19-24.
  const theirHome = madeHome(other, 19, 24);
  // Checkers left back are a liability when the other side's board is strong.
  let back = 0;
  for (let i = 19; i <= 24; i++) back += side[i];
  score -= back * 0.006 * theirHome;
  // Checkers on the bar.
  score -= side[25] * (0.12 + 0.035 * theirHome);

  // Heavy stacks waste checkers.
  for (let i = 1; i <= 24; i++) if (side[i] > 3) score -= 0.01 * (side[i] - 3);
  return score;
}

/**
 * The chance that the opponent (to roll) hits one of my blots, weighted by
 * how much each hit costs. `opp` is in my numbering, so an opponent checker on
 * my point j hits my blot on point i (j < i) with a total of i - j.
 */
export function blotRisk(me: number[], opp: number[]): number {
  const blots: number[] = [];
  for (let i = 1; i <= 24; i++) if (me[i] === 1) blots.push(i);
  if (blots.length === 0) return 0;
  let oppHome = 0; // opponent's home board is my points 19-24
  for (let i = 19; i <= 24; i++) if (opp[i] >= 2) oppHome++;
  const shooters: number[] = [];
  for (let j = 0; j <= 23; j++) if (opp[j] > 0) shooters.push(j);
  const onBar = opp[0];
  const open = (p: number) => p >= 1 && p <= 24 && me[p] < 2;
  const loss = (i: number) => 0.1 + (25 - i) * 0.011 + oppHome * 0.035;

  let total = 0;
  for (const [a, b, w] of ROLLS) {
    let worst = 0;
    for (const i of blots) {
      const cost = loss(i);
      if (cost <= worst) continue;
      let hit = false;
      for (const j of shooters) {
        const n = i - j;
        if (n <= 0) continue;
        if (a !== b) {
          if (j === 0) {
            if (n === a || n === b) hit = true;
            else if (n === a + b && (open(a) || open(b))) hit = true;
          } else if (onBar === 0) {
            if (n === a || n === b) hit = true;
            else if (n === a + b && (open(j + a) || open(j + b))) hit = true;
          } else if (onBar === 1) {
            // One die enters, the other hits.
            if ((n === a && open(b)) || (n === b && open(a))) hit = true;
          }
        } else {
          let steps = 4;
          if (j === 0) {
            if (!open(a)) continue;
          } else if (onBar > 0) {
            steps = open(a) ? 4 - onBar : 0;
          }
          for (let k = 1; k <= steps; k++) {
            if (!open(j + k * a) && j + k * a !== i) break;
            if (j + k * a === i) {
              hit = true;
              break;
            }
          }
        }
        if (hit) break;
      }
      if (hit) worst = cost;
    }
    total += worst * w;
  }
  return total / 36;
}

/** Equity for the side that just moved, the opponent to roll. */
export function evaluate(me: number[], opp: number[]): number {
  if (me[0] === 15) return 1;
  if (opp[25] === 15) return -1;
  if (!hasContact(me, opp)) {
    // `opp` in my numbering: flip it to the opponent's own numbering.
    const theirs = new Array<number>(26);
    for (let i = 0; i < 26; i++) theirs[i] = opp[25 - i];
    const pOpp = raceWinChance(theirs, me);
    let eq = 1 - 2 * pOpp;
    // Gammon chances once a side is far behind and has borne nothing off.
    if (theirs[0] === 0 && pOpp < 0.1) eq += gammonRisk(theirs, me) * 0.8;
    if (me[0] === 0 && pOpp > 0.9) eq -= gammonRisk(me, theirs) * 0.8;
    return Math.max(-3, Math.min(3, eq));
  }
  // In opp's own numbering for structure().
  const theirs = new Array<number>(26);
  for (let i = 0; i < 26; i++) theirs[i] = opp[25 - i];
  const mine = me;
  let score = 0;
  score += (pips(theirs) - pips(mine)) * 0.011;
  score += structure(mine, opp);
  score -= structure(theirs, flipOther(me));
  score -= blotRisk(me, opp);
  score -= 0.06; // the opponent is on roll
  const p = 1 / (1 + Math.exp(-score * 3.2));
  let eq = 2 * p - 1;
  // Gammonish: an opponent with many checkers on the bar or trapped back.
  const oppTrouble = theirs[25] + (theirs[0] === 0 ? countBack(theirs) * 0.3 : 0);
  if (p > 0.7 && theirs[0] === 0) eq += Math.min(0.4, oppTrouble * 0.05) * (p - 0.5);
  return eq;
}

function countBack(side: number[]): number {
  let n = 0;
  for (let i = 19; i <= 25; i++) n += side[i];
  return n;
}

/** `me` seen from the opponent's numbering. */
function flipOther(me: number[]): number[] {
  const r = new Array<number>(26);
  for (let i = 0; i < 26; i++) r[i] = me[25 - i];
  return r;
}

/** Rough chance that a side with nothing off gets gammoned in a race. */
function gammonRisk(loser: number[], winner: number[]): number {
  // Pips the loser needs just to get every checker home.
  let toHome = 0;
  for (let i = 7; i <= 25; i++) toHome += loser[i] * (i - 6);
  const winnerRolls = Math.max(1, effectivePips(winner) / 8.17);
  const loserRolls = toHome / 8.17 + 1; // plus a roll to bear one off
  return Math.max(0, Math.min(1, (loserRolls - winnerRolls + 1) / 3));
}
