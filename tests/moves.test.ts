import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialPosition, isValidPosition, pipCount, toLocal, fromLocal, flip } from '../src/engine/position.ts';
import { legalPlays, nextMoves, requiredMoveCount, formatPlay } from '../src/engine/moves.ts';
import type { Dice, Position } from '../src/engine/types.ts';
import { makePosition } from './helpers.ts';

const plays = (p: Position, player: 0 | 1, dice: Dice) =>
  legalPlays(toLocal(p, player), dice).map((pl) => formatPlay(pl.moves)).sort();

test('the starting position has 15 checkers each and 167 pips', () => {
  const p = initialPosition();
  assert.ok(isValidPosition(p));
  assert.equal(pipCount(p, 0), 167);
  assert.equal(pipCount(p, 1), 167);
  // White: 2 on 24, 5 on 13, 3 on 8, 5 on 6. Black mirrors it.
  assert.equal(p.board[23], 2);
  assert.equal(p.board[12], 5);
  assert.equal(p.board[7], 3);
  assert.equal(p.board[5], 5);
  assert.equal(p.board[0], -2);
  assert.equal(p.board[11], -5);
  assert.equal(p.board[16], -3);
  assert.equal(p.board[18], -5);
});

test('local views round-trip and flip', () => {
  const p = initialPosition();
  for (const pl of [0, 1] as const) assert.deepEqual(fromLocal(toLocal(p, pl), pl), p);
  assert.deepEqual(flip(toLocal(p, 0)), toLocal(p, 1));
});

test('opening 3-1 includes making the 5-point', () => {
  const list = plays(initialPosition(), 0, [3, 1]);
  assert.ok(list.includes('8/5 6/5'));
  // Every play uses both dice.
  for (const pl of legalPlays(toLocal(initialPosition(), 0), [3, 1])) assert.equal(pl.moves.length, 2);
});

test('a checker may not land on a point held by two or more opponents', () => {
  // White on 13 with a 1: Black holds White's 12 (Black's 13), so 13/12 is out.
  const list = plays(initialPosition(), 0, [1, 2]);
  assert.ok(!list.some((s) => s.includes('13/12')));
});

test('both dice must be used when that is possible', () => {
  // A lone White checker on 10 with 6-1 ends on 3 either way.
  const open = legalPlays(toLocal(makePosition({ 10: 1 }, { 12: 2 }), 0), [6, 1]);
  assert.equal(open.length, 1);
  assert.equal(open[0].me[3], 1);
  // Black holds White's 4-point (Black's 21), so the 1 must be played first.
  const q = makePosition({ 10: 1 }, { 21: 2 });
  assert.deepEqual(plays(q, 0, [6, 1]), ['10/9 9/3']);
});

test('when only one of two dice can be played, it must be the larger one', () => {
  // White's checkers on 24 are stuck: Black holds White 21 and 18 (its 4 and
  // 7). The checker on 9 can play 9/3 or 9/6, but not both dice, because it
  // can't bear off while the others are out of the home board.
  const p = makePosition({ 9: 1, 24: 2 }, { 4: 2, 7: 2 });
  assert.deepEqual(plays(p, 0, [6, 3]), ['9/3']);
  const local = toLocal(p, 0);
  const required = requiredMoveCount(local, [6, 3]);
  assert.equal(required, 1);
  assert.deepEqual(nextMoves(local, [6, 3], [], required).map((m) => m.die), [6]);
  // With the 6 blocked too (Black on White's 3), the 3 is played instead.
  const q = makePosition({ 9: 1, 24: 2 }, { 4: 2, 7: 2, 22: 2 });
  assert.deepEqual(plays(q, 0, [6, 3]), ['9/6']);
});

test('doubles are played four times, or as many times as possible', () => {
  const p = makePosition({ 13: 2 }, { 24: 2 });
  const list = legalPlays(toLocal(p, 0), [2, 2]);
  assert.ok(list.every((pl) => pl.moves.length === 4));
  // Block 7 (Black 18) so each checker can only go 13/11/9.
  const q = makePosition({ 13: 1 }, { 18: 2 });
  const l2 = legalPlays(toLocal(q, 0), [2, 2]);
  assert.equal(l2.length, 1);
  assert.equal(formatPlay(l2[0].moves), '13/11 11/9');
});

test('a hit sends the blot to the bar', () => {
  const p = makePosition({ 13: 2, 24: 2 }, { 15: 1, 6: 3 });
  // Black 15 is White 10: 13/10 hits with a 3.
  const pl = legalPlays(toLocal(p, 0), [3, 1]).find((x) => formatPlay(x.moves).includes('13/10*'));
  assert.ok(pl);
  const after = fromLocal({ me: pl.me, opp: pl.opp }, 0);
  assert.equal(after.bar[1], 1);
  assert.ok(isValidPosition(after));
});

test('a checker on the bar must enter before anything else moves', () => {
  const p = makePosition({ 13: 5, 6: 5, 8: 3, 24: 1 }, { 24: 2, 13: 5, 8: 3, 6: 5 }, [1, 0]);
  for (const pl of legalPlays(toLocal(p, 0), [5, 3])) assert.equal(pl.moves[0].from, 25);
  // Entering with a 6 is blocked by Black's 6-point (White 19).
  const list = plays(p, 0, [6, 6]);
  assert.deepEqual(list, []);
});

test('a closed board means no move at all', () => {
  const p = makePosition({ 13: 14 }, { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 3 }, [1, 0]);
  assert.deepEqual(plays(p, 0, [6, 5]), []);
});

test('bearing off: exact dice, higher dice from the highest point, and not before all are home', () => {
  const home = makePosition({ 6: 1, 4: 2, 1: 1 }, { 12: 2 });
  assert.ok(plays(home, 0, [6, 5]).includes('6/off 4/off'));
  // With 5-5 the 5 must move 6/1 first (6 is above 5), then bear off from 4.
  for (const pl of legalPlays(toLocal(home, 0), [5, 5])) {
    assert.equal(pl.moves.length, 4);
    assert.equal(formatPlay([pl.moves[0]]), '6/1');
  }
  const highest = makePosition({ 3: 2, 1: 1 }, { 12: 2 });
  assert.deepEqual(plays(highest, 0, [6, 5]), ['3/off(2)']);
  const notHome = makePosition({ 7: 1, 2: 2 }, { 12: 2 });
  const l = legalPlays(toLocal(notHome, 0), [6, 5]);
  assert.ok(l.length > 0);
  for (const pl of l) assert.notEqual(pl.moves[0].to, 0, 'cannot bear off before 7 comes home');
  assert.ok(l.some((pl) => pl.me[0] === 13 || pl.me[0] === 12));
});

test('bearing off is not forced when another move uses the die', () => {
  const p = makePosition({ 6: 2, 3: 1 }, { 12: 2 });
  const list = plays(p, 0, [3, 1]);
  assert.ok(list.includes('6/3 6/5'));
  assert.ok(list.includes('3/off 6/5') || list.includes('6/5 3/off'));
});

test('bearing off the last checker ends the roll early', () => {
  const p = makePosition({ 2: 1 }, { 12: 2 });
  const list = legalPlays(toLocal(p, 0), [6, 5]);
  assert.equal(list.length, 1);
  assert.equal(list[0].moves.length, 1);
  assert.equal(list[0].me[0], 15);
});

test('Black moves in its own numbering too', () => {
  const list = legalPlays(toLocal(initialPosition(), 1), [6, 5]);
  // Running a back checker 24/13 puts six on Black's 13-point.
  assert.ok(list.some((pl) => pl.me[24] === 1 && pl.me[13] === 6));
});

test('nextMoves only allows moves that can lead to a full play', () => {
  // Black blocks White 4 (Black 21): 10/9 then 9/3 works, 10/4 does not.
  const q = makePosition({ 10: 1 }, { 21: 2 });
  const local = toLocal(q, 0);
  const req = requiredMoveCount(local, [6, 1]);
  assert.equal(req, 2);
  const first = nextMoves(local, [6, 1], [], req);
  assert.deepEqual(first.map((m) => `${m.from}/${m.to}`), ['10/9']);
});
