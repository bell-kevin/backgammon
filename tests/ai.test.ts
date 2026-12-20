import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choosePlay, makeRng, shouldDouble, shouldTake, winChanceOnRoll } from '../src/ai/ai.ts';
import { formatPlay, legalPlays } from '../src/engine/moves.ts';
import { initialPosition, toLocal } from '../src/engine/position.ts';
import { defaultSettings, legalNextMoves, newMatch, reduce, type GameState } from '../src/engine/game.ts';
import { makePosition } from './helpers.ts';

test('it makes the 5-point with an opening 3-1', () => {
  for (const level of ['medium', 'hard', 'expert'] as const) {
    assert.equal(formatPlay(choosePlay(initialPosition(), 0, [3, 1], level, makeRng(1))), '8/5 6/5', level);
  }
});

test('it makes its bar point with an opening 6-1', () => {
  assert.equal(formatPlay(choosePlay(initialPosition(), 0, [6, 1], 'expert')), '13/7 8/7');
});

test('every level plays a legal play', () => {
  const plays = legalPlays(toLocal(initialPosition(), 1), [5, 5]).map((p) => formatPlay(p.moves));
  for (const level of ['easy', 'medium', 'hard', 'expert'] as const) {
    assert.ok(plays.includes(formatPlay(choosePlay(initialPosition(), 1, [5, 5], level, makeRng(3)))));
  }
});

test('it hits a blot in its home board when it can', () => {
  // Black blot on White's 4 (Black's 21); White can hit with 6/4.
  const p = makePosition({ 6: 4, 8: 4, 13: 4, 24: 2, 5: 1 }, { 21: 1, 13: 5, 8: 4, 6: 5 });
  const play = formatPlay(choosePlay(p, 0, [2, 1], 'expert'));
  assert.match(play, /\*/);
});

test('it bears off the last checkers to win rather than moving them around', () => {
  const p = makePosition({ 2: 1, 1: 1 }, { 6: 5 }, [0, 0], [13, 10]);
  const moves = choosePlay(p, 0, [2, 1], 'hard');
  assert.ok(moves.every((m) => m.to === 0));
});

test('cube decisions: a big racing lead doubles, a hopeless race passes', () => {
  // White 40 pips behind in a race far from finished.
  const ahead = makePosition({ 6: 5, 5: 5, 4: 5 }, { 13: 5, 12: 5, 10: 5 }, [0, 0], [0, 0]);
  const ctx = { position: ahead, player: 0 as const, cubeValue: 1, matchLength: 0, score: [0, 0] as [number, number], postCrawford: false };
  assert.ok(winChanceOnRoll(ahead, 0) > 0.9);
  // So far ahead it might be too good, but the opponent has no checkers back,
  // so it doubles (the opponent should pass).
  assert.ok(shouldDouble(ctx));
  assert.ok(!shouldTake({ ...ctx, player: 1 }));
  // An even race: no double, and a take.
  const even = makePosition({ 6: 5, 5: 5, 4: 5 }, { 6: 5, 5: 5, 4: 5 });
  assert.ok(!shouldDouble({ ...ctx, position: even }));
  assert.ok(shouldTake({ ...ctx, position: even, player: 1 }));
});

test('match play: no double when the game already wins the match, and post-Crawford the trailer doubles', () => {
  const even = makePosition({ 6: 5, 5: 5, 4: 5 }, { 6: 5, 5: 5, 4: 5 });
  const base = { position: even, player: 0 as const, cubeValue: 1, matchLength: 5, postCrawford: false };
  assert.ok(!shouldDouble({ ...base, score: [4, 0] }));
  assert.ok(shouldDouble({ ...base, score: [0, 4], postCrawford: true }));
  // Passing would lose the match, so it takes anything.
  assert.ok(shouldTake({ ...base, player: 1, score: [4, 0], position: makePosition({ 1: 15 }, { 13: 15 }) }));
});

test('two computer players finish a game in reasonable time', () => {
  let seed = 11;
  const die = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return 1 + (seed % 6);
  };
  let s: GameState = newMatch({ ...defaultSettings, matchLength: 0, cube: false });
  const started = Date.now();
  let slowest = 0;
  while (s.phase !== 'gameover') {
    if (s.phase === 'opening') s = reduce(s, { type: 'openingRoll', dice: [die(), die()] });
    else if (s.phase === 'roll') s = reduce(s, { type: 'roll', dice: [die(), die()] });
    else {
      const t = Date.now();
      const play = choosePlay(s.position, s.turn, s.dice!, s.turn === 0 ? 'expert' : 'medium');
      slowest = Math.max(slowest, Date.now() - t);
      for (const m of play) {
        assert.ok(legalNextMoves(s).some((x) => x.from === m.from && x.to === m.to && x.die === m.die));
        s = reduce(s, { type: 'move', move: m });
      }
      if (s.phase === 'moving') s = reduce(s, { type: 'endTurn' });
    }
  }
  console.log(`game took ${Date.now() - started} ms, slowest expert move ${slowest} ms, winner ${s.result?.winner}`);
  assert.ok(slowest < 4000);
});
