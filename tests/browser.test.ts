import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { askCube, askMoves } from '../src/ai/client.ts';
import { initialPosition } from '../src/engine/position.ts';
import { hasSeenRules, markRulesSeen } from '../src/storage.ts';

function replaceGlobal(t: TestContext, name: string, descriptor: PropertyDescriptor) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, ...descriptor });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, name, original);
    else Reflect.deleteProperty(globalThis, name);
  });
}

test('the first-run rules dialog can open and close when storage is blocked', (t) => {
  replaceGlobal(t, 'localStorage', { get() { throw new Error('Storage blocked'); } });
  assert.equal(hasSeenRules(), false);
  assert.doesNotThrow(markRulesSeen);
});

test('opening the rules preserves the existing storage flag', (t) => {
  const data = new Map<string, string>();
  replaceGlobal(t, 'localStorage', { value: { getItem: data.get.bind(data), setItem: data.set.bind(data) } });
  assert.equal(hasSeenRules(), false);
  markRulesSeen();
  assert.equal(data.get('backgammon.seenRules'), '1');
  assert.equal(hasSeenRules(), true);
});

test('a worker load failure retries all pending AI requests locally', async (t) => {
  let terminated = 0;
  class BrokenWorker {
    onerror?: () => void;
    postMessage() { queueMicrotask(() => this.onerror?.()); }
    terminate() { terminated++; }
  }
  replaceGlobal(t, 'Worker', { value: BrokenWorker });
  const position = initialPosition();
  const [moves, double] = await Promise.all([
    askMoves({ kind: 'play', position, player: 1, dice: [3, 1], level: 'easy' }),
    askCube({ kind: 'double', cube: { position, player: 1, cubeValue: 1, matchLength: 1, score: [0, 0], postCrawford: false } }),
  ]);
  assert.equal(moves.length, 2);
  assert.equal(double, false);
  assert.equal(terminated, 1);
});
