import type { Dice, Move, Player, Position } from '../engine/types.ts';
import type { AiLevel } from '../engine/game.ts';
import type { CubeContext } from './ai.ts';

export type AiRequest =
  | { kind: 'play'; position: Position; player: Player; dice: Dice; level: AiLevel }
  | { kind: 'hint'; position: Position; player: Player; dice: Dice }
  | { kind: 'double' | 'take' | 'beaver'; cube: CubeContext };

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, (v: unknown) => void>();

function getWorker(): Worker | null {
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; result: unknown }>) => {
      pending.get(e.data.id)?.(e.data.result);
      pending.delete(e.data.id);
    };
    worker.onerror = () => {
      worker = null;
    };
  } catch {
    worker = null;
  }
  return worker;
}

/** Runs the request in local code when workers are not available. */
async function direct(req: AiRequest): Promise<unknown> {
  const ai = await import('./ai.ts');
  switch (req.kind) {
    case 'play':
      return ai.choosePlay(req.position, req.player, req.dice, req.level);
    case 'hint':
      return ai.rankPlays(req.position, req.player, req.dice, 14)[0]?.moves ?? [];
    case 'double':
      return ai.shouldDouble(req.cube);
    case 'take':
      return ai.shouldTake(req.cube);
    case 'beaver':
      return ai.shouldBeaver(req.cube);
  }
}

function ask(req: AiRequest): Promise<unknown> {
  const w = getWorker();
  if (!w) return direct(req);
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    w.postMessage({ id, req });
  });
}

/** The computer's play, or the best play as a hint. */
export const askMoves = (req: Extract<AiRequest, { kind: 'play' | 'hint' }>) => ask(req) as Promise<Move[]>;

/** A doubling-cube decision. */
export const askCube = (req: Extract<AiRequest, { kind: 'double' | 'take' | 'beaver' }>) => ask(req) as Promise<boolean>;
