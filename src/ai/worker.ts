/**
 * Runs the computer player off the main thread so the board stays smooth
 * while it thinks.
 */
import { choosePlay, rankPlays, shouldBeaver, shouldDouble, shouldTake } from './ai.ts';
import type { AiRequest } from './client.ts';

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<{ id: number; req: AiRequest }>) => void) | null;
  postMessage: (m: unknown) => void;
};

ctx.onmessage = (e) => {
  const { id, req } = e.data;
  let result: unknown;
  switch (req.kind) {
    case 'play':
      result = choosePlay(req.position, req.player, req.dice, req.level);
      break;
    case 'hint':
      result = rankPlays(req.position, req.player, req.dice, 14)[0]?.moves ?? [];
      break;
    case 'double':
      result = shouldDouble(req.cube);
      break;
    case 'take':
      result = shouldTake(req.cube);
      break;
    case 'beaver':
      result = shouldBeaver(req.cube);
      break;
  }
  ctx.postMessage({ id, result });
};
