/**
 * The game and match state machine: opening roll, turns, the doubling cube,
 * scoring and match play with the Crawford rule.
 *
 * `reduce` is a pure function. Dice values come in with the actions, so the
 * same sequence of actions always gives the same game, which is what the tests
 * rely on.
 */
import { BAR, CHECKERS, type Dice, type Move, type Player, type Position } from './types.ts';
import { clonePosition, fromLocal, initialPosition, toLocal } from './position.ts';
import { applyLocal, formatPlay, nextMoves, requiredMoveCount, sameMove } from './moves.ts';

export type Mode = 'ai' | 'local';
export type AiLevel = 'easy' | 'medium' | 'hard' | 'expert';

export interface Settings {
  mode: Mode;
  aiLevel: AiLevel;
  /** Points needed to win the match. 0 means an open-ended money session. */
  matchLength: number;
  /** Whether the doubling cube is in play. */
  cube: boolean;
  /** Money play only: gammons count single unless the cube was turned. */
  jacoby: boolean;
  /** Money play only: a doubled player may redouble at once and keep the cube. */
  beavers: boolean;
  /** Money play only: a tied opening roll doubles the stakes (once a game). */
  autoDoubles: boolean;
}

export const defaultSettings: Settings = {
  mode: 'ai',
  aiLevel: 'hard',
  matchLength: 5,
  cube: true,
  jacoby: true,
  beavers: false,
  autoDoubles: false,
};

export type Phase = 'opening' | 'roll' | 'moving' | 'doubled' | 'gameover';

export type ResultKind = 'single' | 'gammon' | 'backgammon' | 'drop' | 'resign';

export interface GameResult {
  winner: Player;
  points: number;
  kind: ResultKind;
}

export interface Cube {
  value: number;
  /** null while the cube is in the middle and either player may double. */
  owner: Player | null;
}

export interface Offer {
  from: Player;
  /** True for the redouble a beaver makes back to the original doubler. */
  beaver: boolean;
}

export interface LogEntry {
  player: Player | null;
  text: string;
}

export interface GameState {
  settings: Settings;
  position: Position;
  turn: Player;
  phase: Phase;
  /** The dice of the turn being played, or null before the roll. */
  dice: Dice | null;
  /** The last opening roll: White's die, then Black's. */
  opening: Dice | null;
  /** The position when the current turn's dice were rolled. */
  turnStart: Position;
  /** Moves made so far this turn, in order. */
  moves: Move[];
  /** How many moves this turn must contain. */
  required: number;
  cube: Cube;
  offer: Offer | null;
  /** Whether anyone offered a double this game (for the Jacoby rule). */
  doubledThisGame: boolean;
  autoDoublesUsed: number;
  score: [number, number];
  /** True during the Crawford game, when nobody may double. */
  crawford: boolean;
  crawfordDone: boolean;
  result: GameResult | null;
  matchOver: boolean;
  gameNumber: number;
  log: LogEntry[];
  lastPlay: { player: Player; moves: Move[] } | null;
}

export type Action =
  | { type: 'openingRoll'; dice: Dice }
  | { type: 'roll'; dice: Dice }
  | { type: 'double' }
  | { type: 'take' }
  | { type: 'pass' }
  | { type: 'beaver' }
  | { type: 'move'; move: Move }
  | { type: 'undo' }
  | { type: 'endTurn' }
  | { type: 'resign'; player: Player; kind: 'single' | 'gammon' | 'backgammon' }
  | { type: 'nextGame' }
  | { type: 'newMatch'; settings: Settings };

export const other = (p: Player): Player => (p === 0 ? 1 : 0);

export const isMoney = (s: Settings): boolean => s.matchLength === 0;

/** A one-point match makes the cube pointless, so it is switched off there. */
export const cubeInPlay = (s: Settings): boolean => s.cube && s.matchLength !== 1;

export function newMatch(settings: Settings): GameState {
  const position = initialPosition();
  return {
    settings,
    position,
    turn: 0,
    phase: 'opening',
    dice: null,
    opening: null,
    turnStart: position,
    moves: [],
    required: 0,
    cube: { value: 1, owner: null },
    offer: null,
    doubledThisGame: false,
    autoDoublesUsed: 0,
    score: [0, 0],
    crawford: false,
    crawfordDone: false,
    result: null,
    matchOver: false,
    gameNumber: 1,
    log: [],
    lastPlay: null,
  };
}

/** Whether `player` may offer a double now (it must be their turn, before rolling). */
export function canDouble(s: GameState, player: Player = s.turn): boolean {
  return (
    s.phase === 'roll' &&
    s.turn === player &&
    cubeInPlay(s.settings) &&
    !s.crawford &&
    (s.cube.owner === null || s.cube.owner === player) &&
    s.cube.value < 64
  );
}

/** The player who must answer the double on offer. */
export const responder = (s: GameState): Player | null => (s.offer ? other(s.offer.from) : null);

export const canBeaver = (s: GameState): boolean =>
  s.phase === 'doubled' &&
  !!s.offer &&
  !s.offer.beaver &&
  isMoney(s.settings) &&
  s.settings.beavers;

/** The legal moves for the next checker of the current turn. */
export function legalNextMoves(s: GameState): Move[] {
  if (s.phase !== 'moving' || !s.dice) return [];
  return nextMoves(toLocal(s.position, s.turn), s.dice, s.moves, s.required);
}

/** Whether the turn's moves are complete and may be confirmed. */
export const turnComplete = (s: GameState): boolean =>
  s.phase === 'moving' && s.moves.length >= s.required;

/**
 * Scores a finished game for the winner: single, gammon (loser has borne off
 * nothing) or backgammon (and still has a checker on the bar or in the
 * winner's home board), times the cube.
 */
export function scoreGame(position: Position, winner: Player, s: GameState): GameResult {
  const loser = other(winner);
  let kind: ResultKind = 'single';
  if (position.off[loser] === 0) {
    kind = 'gammon';
    // The winner's home board is the loser's points 19-24.
    const loserLocal = toLocal(position, loser).me;
    let inWinnersHome = loserLocal[BAR] > 0;
    for (let i = 19; i <= 24; i++) if (loserLocal[i] > 0) inWinnersHome = true;
    if (inWinnersHome) kind = 'backgammon';
  }
  let multiplier = kind === 'backgammon' ? 3 : kind === 'gammon' ? 2 : 1;
  if (isMoney(s.settings) && s.settings.jacoby && !s.doubledThisGame) multiplier = 1;
  return { winner, points: s.cube.value * multiplier, kind };
}

const finishGame = (s: GameState, result: GameResult, logText: string): GameState => {
  const score: [number, number] = [s.score[0], s.score[1]];
  score[result.winner] += result.points;
  const matchOver = !isMoney(s.settings) && score[result.winner] >= s.settings.matchLength;
  return {
    ...s,
    phase: 'gameover',
    offer: null,
    result,
    score,
    matchOver,
    log: [...s.log, { player: result.winner, text: logText }],
  };
};

const startTurnMoving = (s: GameState, player: Player, dice: Dice): GameState => {
  const required = requiredMoveCount(toLocal(s.position, player), dice);
  return {
    ...s,
    turn: player,
    phase: 'moving',
    dice,
    turnStart: clonePosition(s.position),
    moves: [],
    required,
  };
};

const validDie = (n: number) => Number.isInteger(n) && n >= 1 && n <= 6;

export function reduce(s: GameState, a: Action): GameState {
  switch (a.type) {
    case 'newMatch':
      return newMatch(a.settings);

    case 'openingRoll': {
      if (s.phase !== 'opening' || !validDie(a.dice[0]) || !validDie(a.dice[1])) return s;
      const [w, b] = a.dice;
      if (w === b) {
        const auto =
          isMoney(s.settings) && s.settings.autoDoubles && cubeInPlay(s.settings) && s.autoDoublesUsed < 1;
        return {
          ...s,
          opening: a.dice,
          cube: auto ? { value: s.cube.value * 2, owner: null } : s.cube,
          autoDoublesUsed: auto ? s.autoDoublesUsed + 1 : s.autoDoublesUsed,
          log: [
            ...s.log,
            { player: null, text: auto ? `Opening tie (${w}-${b}): stakes double to ${s.cube.value * 2}` : `Opening tie (${w}-${b}): roll again` },
          ],
        };
      }
      const first: Player = w > b ? 0 : 1;
      const dice: Dice = first === 0 ? [w, b] : [b, w];
      return startTurnMoving({ ...s, opening: a.dice }, first, dice);
    }

    case 'roll': {
      if (s.phase !== 'roll' || !validDie(a.dice[0]) || !validDie(a.dice[1])) return s;
      return startTurnMoving(s, s.turn, a.dice);
    }

    case 'double': {
      if (!canDouble(s)) return s;
      return {
        ...s,
        phase: 'doubled',
        offer: { from: s.turn, beaver: false },
        doubledThisGame: true,
        log: [...s.log, { player: s.turn, text: `Doubles to ${s.cube.value * 2}` }],
      };
    }

    case 'take': {
      if (s.phase !== 'doubled' || !s.offer) return s;
      const taker = other(s.offer.from);
      const owner = s.offer.beaver ? s.offer.from : taker;
      return {
        ...s,
        phase: 'roll',
        offer: null,
        cube: { value: s.cube.value * 2, owner },
        log: [...s.log, { player: taker, text: `Takes (cube at ${s.cube.value * 2})` }],
      };
    }

    case 'beaver': {
      if (!canBeaver(s) || !s.offer) return s;
      const beaverer = other(s.offer.from);
      return {
        ...s,
        cube: { value: s.cube.value * 2, owner: beaverer },
        offer: { from: beaverer, beaver: true },
        log: [...s.log, { player: beaverer, text: `Beavers (redoubles to ${s.cube.value * 4})` }],
      };
    }

    case 'pass': {
      if (s.phase !== 'doubled' || !s.offer) return s;
      const winner = s.offer.from;
      const result: GameResult = { winner, points: s.cube.value, kind: 'drop' };
      return finishGame(s, result, `${other(winner) === 0 ? 'White' : 'Black'} passes`);
    }

    case 'move': {
      if (s.phase !== 'moving' || !s.dice) return s;
      const legal = legalNextMoves(s);
      const move = legal.find((m) => sameMove(m, a.move));
      if (!move) return s;
      const local = toLocal(s.position, s.turn);
      applyLocal(local.me, local.opp, move);
      const position = fromLocal(local, s.turn);
      const moves = [...s.moves, move];
      const next = { ...s, position, moves };
      if (position.off[s.turn] === CHECKERS) {
        const result = scoreGame(position, s.turn, next);
        const done = {
          ...next,
          lastPlay: { player: s.turn, moves },
          log: [...s.log, { player: s.turn, text: `${s.dice[0]}-${s.dice[1]}: ${formatPlay(moves)}` }],
        };
        return finishGame(done, result, `Wins ${result.kind === 'single' ? 'a single game' : `a ${result.kind}`} (${result.points} point${result.points > 1 ? 's' : ''})`);
      }
      return next;
    }

    case 'undo': {
      if (s.phase !== 'moving' || s.moves.length === 0) return s;
      // Replay all but the last move from the start of the turn.
      let state: GameState = { ...s, position: clonePosition(s.turnStart), moves: [] };
      for (const m of s.moves.slice(0, -1)) state = reduce(state, { type: 'move', move: m });
      return state;
    }

    case 'endTurn': {
      if (!turnComplete(s) || !s.dice) return s;
      return {
        ...s,
        phase: 'roll',
        turn: other(s.turn),
        dice: null,
        moves: [],
        required: 0,
        lastPlay: { player: s.turn, moves: s.moves },
        log: [...s.log, { player: s.turn, text: `${s.dice[0]}-${s.dice[1]}: ${formatPlay(s.moves)}` }],
      };
    }

    case 'resign': {
      if (s.phase === 'gameover') return s;
      const winner = other(a.player);
      const mult = a.kind === 'backgammon' ? 3 : a.kind === 'gammon' ? 2 : 1;
      const jacoby = isMoney(s.settings) && s.settings.jacoby && !s.doubledThisGame;
      const result: GameResult = { winner, points: s.cube.value * (jacoby ? 1 : mult), kind: 'resign' };
      return finishGame(s, result, `${a.player === 0 ? 'White' : 'Black'} resigns`);
    }

    case 'nextGame': {
      if (s.phase !== 'gameover' || s.matchOver) return s;
      const L = s.settings.matchLength;
      const crawfordNow =
        L > 1 && !s.crawfordDone && (s.score[0] === L - 1 || s.score[1] === L - 1);
      const position = initialPosition();
      return {
        ...s,
        position,
        turn: 0,
        phase: 'opening',
        dice: null,
        opening: null,
        turnStart: position,
        moves: [],
        required: 0,
        cube: { value: 1, owner: null },
        offer: null,
        doubledThisGame: false,
        autoDoublesUsed: 0,
        crawford: crawfordNow,
        crawfordDone: s.crawfordDone || crawfordNow,
        result: null,
        gameNumber: s.gameNumber + 1,
        lastPlay: null,
        log: [
          ...s.log,
          { player: null, text: `Game ${s.gameNumber + 1}${crawfordNow ? ' (Crawford game: no doubling)' : ''}` },
        ],
      };
    }
  }
}
