import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canBeaver,
  canDouble,
  defaultSettings,
  legalNextMoves,
  newMatch,
  reduce,
  type Action,
  type GameState,
  type Settings,
} from '../src/engine/game.ts';
import { pipCount } from '../src/engine/position.ts';
import { makePosition } from './helpers.ts';

const run = (s: GameState, ...actions: Action[]) => actions.reduce(reduce, s);
const match = (over: Partial<Settings> = {}) => newMatch({ ...defaultSettings, mode: 'local', ...over });

/** Plays the first legal move until the turn is complete, then ends it. */
function playTurn(s: GameState): GameState {
  while (s.phase === 'moving' && s.moves.length < s.required) {
    const [m] = legalNextMoves(s);
    s = reduce(s, { type: 'move', move: m });
  }
  return s.phase === 'moving' ? reduce(s, { type: 'endTurn' }) : s;
}

test('the higher opening die moves first, using both opening dice', () => {
  let s = run(match(), { type: 'openingRoll', dice: [2, 5] });
  assert.equal(s.turn, 1);
  assert.equal(s.phase, 'moving');
  assert.deepEqual(s.dice, [5, 2]);
  s = run(match(), { type: 'openingRoll', dice: [6, 1] });
  assert.equal(s.turn, 0);
  assert.deepEqual(s.dice, [6, 1]);
});

test('a tied opening roll is rolled again, or doubles the stakes with automatic doubles', () => {
  let s = run(match(), { type: 'openingRoll', dice: [4, 4] });
  assert.equal(s.phase, 'opening');
  assert.equal(s.cube.value, 1);
  s = run(match({ matchLength: 0, autoDoubles: true }), { type: 'openingRoll', dice: [4, 4] }, { type: 'openingRoll', dice: [3, 3] });
  assert.equal(s.cube.value, 2, 'only one automatic double per game');
  assert.equal(s.cube.owner, null);
  // Automatic doubles are a money-play option only.
  s = run(match({ matchLength: 5, autoDoubles: true }), { type: 'openingRoll', dice: [4, 4] });
  assert.equal(s.cube.value, 1);
});

test('moves can be undone within the turn, and the turn ends only when complete', () => {
  let s = run(match(), { type: 'openingRoll', dice: [3, 1] });
  const start = s.position;
  const [m] = legalNextMoves(s);
  s = reduce(s, { type: 'move', move: m });
  assert.equal(reduce(s, { type: 'endTurn' }), s, 'cannot end with a die unused');
  s = reduce(s, { type: 'undo' });
  assert.deepEqual(s.position, start);
  assert.equal(s.moves.length, 0);
  s = playTurn(s);
  assert.equal(s.phase, 'roll');
  assert.equal(s.turn, 1);
  assert.equal(pipCount(s.position, 0), 163);
});

test('an illegal move is ignored', () => {
  const s = run(match(), { type: 'openingRoll', dice: [3, 1] });
  // 13/12 lands on Black's 13-point.
  assert.equal(reduce(s, { type: 'move', move: { from: 13, to: 12, die: 1, hit: false } }), s);
});

test('doubling: only before rolling, only the cube owner, take and pass', () => {
  let s = playTurn(run(match(), { type: 'openingRoll', dice: [3, 1] }));
  assert.ok(canDouble(s));
  s = reduce(s, { type: 'double' });
  assert.equal(s.phase, 'doubled');
  const taken = reduce(s, { type: 'take' });
  assert.equal(taken.cube.value, 2);
  assert.equal(taken.cube.owner, 0, 'the taker owns the cube');
  assert.equal(taken.phase, 'roll');
  assert.equal(taken.turn, 1);
  assert.ok(!canDouble(taken), 'Black gave the cube away');
  // White, who owns it, can redouble on a later turn.
  let later = playTurn(reduce(taken, { type: 'roll', dice: [6, 5] }));
  assert.ok(canDouble(later));
  later = run(later, { type: 'roll', dice: [2, 1] });
  assert.ok(!canDouble(later), 'not after rolling');

  const passed = reduce(s, { type: 'pass' });
  assert.equal(passed.phase, 'gameover');
  assert.deepEqual(passed.result, { winner: 1, points: 1, kind: 'drop' });
  assert.deepEqual(passed.score, [0, 1]);
});

test('beavers: money play only, the beaverer keeps the cube', () => {
  let s = playTurn(run(match({ matchLength: 0, beavers: true }), { type: 'openingRoll', dice: [3, 1] }));
  s = reduce(s, { type: 'double' });
  assert.ok(canBeaver(s));
  s = reduce(s, { type: 'beaver' });
  assert.equal(s.offer?.from, 0);
  assert.equal(s.cube.value, 2);
  const take = reduce(s, { type: 'take' });
  assert.equal(take.cube.value, 4);
  assert.equal(take.cube.owner, 0);
  const pass = reduce(s, { type: 'pass' });
  assert.deepEqual(pass.result, { winner: 0, points: 2, kind: 'drop' });

  let m = playTurn(run(match({ matchLength: 5, beavers: true }), { type: 'openingRoll', dice: [3, 1] }));
  m = reduce(m, { type: 'double' });
  assert.ok(!canBeaver(m));
});

function bearOffState(settings: Partial<Settings>, white: Record<number, number>, black: Record<number, number>, bar: [number, number] = [0, 0], off?: [number, number]): GameState {
  const s = match(settings);
  const position = makePosition(white, black, bar, off);
  return { ...s, position, turnStart: position, phase: 'roll', turn: 0 };
}

test('single game, gammon and backgammon, times the cube', () => {
  // White bears off its last checker with any roll.
  let s = bearOffState({}, { 1: 1 }, { 6: 5 }, [0, 0], [14, 10]);
  s = playTurn(reduce(s, { type: 'roll', dice: [2, 1] }));
  assert.deepEqual(s.result, { winner: 0, points: 1, kind: 'single' });

  s = bearOffState({}, { 1: 1 }, { 6: 15 }, [0, 0], [14, 0]);
  s = { ...s, cube: { value: 2, owner: 1 } };
  s = playTurn(reduce(s, { type: 'roll', dice: [2, 1] }));
  assert.deepEqual(s.result, { winner: 0, points: 4, kind: 'gammon' });

  // A Black checker still in White's home board (Black's 20) is a backgammon.
  s = bearOffState({}, { 1: 1 }, { 6: 14, 20: 1 }, [0, 0], [14, 0]);
  s = playTurn(reduce(s, { type: 'roll', dice: [2, 1] }));
  assert.deepEqual(s.result, { winner: 0, points: 3, kind: 'backgammon' });

  // So is one on the bar.
  s = bearOffState({}, { 1: 1 }, { 6: 14 }, [0, 1], [14, 0]);
  s = playTurn(reduce(s, { type: 'roll', dice: [2, 1] }));
  assert.equal(s.result?.kind, 'backgammon');
});

test('the Jacoby rule: in money play a gammon counts single until the cube is turned', () => {
  let s = bearOffState({ matchLength: 0, jacoby: true }, { 1: 1 }, { 6: 15 }, [0, 0], [14, 0]);
  s = playTurn(reduce(s, { type: 'roll', dice: [2, 1] }));
  assert.equal(s.result?.points, 1);
  assert.equal(s.result?.kind, 'gammon');

  s = bearOffState({ matchLength: 0, jacoby: true }, { 1: 1 }, { 6: 15 }, [0, 0], [14, 0]);
  s = run(s, { type: 'double' }, { type: 'take' });
  s = playTurn(reduce(s, { type: 'roll', dice: [2, 1] }));
  assert.equal(s.result?.points, 4);

  // Jacoby does not apply in match play.
  s = bearOffState({ matchLength: 5, jacoby: true }, { 1: 1 }, { 6: 15 }, [0, 0], [14, 0]);
  s = playTurn(reduce(s, { type: 'roll', dice: [2, 1] }));
  assert.equal(s.result?.points, 2);
});

test('match play: the Crawford game has no doubling, later games do', () => {
  let s = bearOffState({ matchLength: 3 }, { 1: 1 }, { 6: 5 }, [0, 0], [14, 10]);
  s = { ...s, score: [1, 0] };
  s = playTurn(reduce(s, { type: 'roll', dice: [2, 1] }));
  assert.deepEqual(s.score, [2, 0]);
  assert.ok(!s.matchOver);
  s = reduce(s, { type: 'nextGame' });
  assert.ok(s.crawford, 'White is one point from winning, so this is the Crawford game');
  s = playTurn(run(s, { type: 'openingRoll', dice: [1, 3] }));
  assert.equal(s.phase, 'roll');
  assert.ok(!canDouble(s));

  // Black wins the Crawford game; the next game is post-Crawford.
  s = run(s, { type: 'resign', player: 0, kind: 'single' });
  assert.deepEqual(s.score, [2, 1]);
  s = reduce(s, { type: 'nextGame' });
  assert.ok(!s.crawford);
  s = playTurn(run(s, { type: 'openingRoll', dice: [1, 3] }));
  assert.ok(canDouble(s));
});

test('the match ends when a player reaches the match length', () => {
  let s = bearOffState({ matchLength: 3 }, { 1: 1 }, { 6: 15 }, [0, 0], [14, 0]);
  s = { ...s, score: [1, 2] };
  s = playTurn(reduce(s, { type: 'roll', dice: [2, 1] }));
  assert.deepEqual(s.score, [3, 2]);
  assert.ok(s.matchOver);
  assert.equal(reduce(s, { type: 'nextGame' }), s);
});

test('a one-point match has no cube', () => {
  const s = playTurn(run(match({ matchLength: 1 }), { type: 'openingRoll', dice: [3, 1] }));
  assert.ok(!canDouble(s));
});

test('when there is no legal move the turn can be ended at once', () => {
  let s = bearOffState({}, { 13: 14 }, { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 3 }, [1, 0]);
  s = reduce(s, { type: 'roll', dice: [6, 5] });
  assert.equal(s.required, 0);
  s = reduce(s, { type: 'endTurn' });
  assert.equal(s.turn, 1);
});

test('a whole game between two random players stays legal and ends', () => {
  let seed = 7;
  const die = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return 1 + (seed % 6);
  };
  let s = match({ matchLength: 0, cube: false });
  for (let guard = 0; guard < 5000 && s.phase !== 'gameover'; guard++) {
    if (s.phase === 'opening') s = reduce(s, { type: 'openingRoll', dice: [die(), die()] });
    else if (s.phase === 'roll') s = reduce(s, { type: 'roll', dice: [die(), die()] });
    else if (s.phase === 'moving') {
      const legal = legalNextMoves(s);
      if (legal.length === 0) s = reduce(s, { type: 'endTurn' });
      else s = reduce(s, { type: 'move', move: legal[Math.floor((die() - 1) * legal.length / 6)] });
    }
    const white = s.position.board.reduce((a, v) => a + Math.max(v, 0), 0) + s.position.bar[0] + s.position.off[0];
    assert.equal(white, 15);
  }
  assert.equal(s.phase, 'gameover');
});
