import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  canBeaver,
  canDouble,
  legalNextMoves,
  newMatch,
  other,
  reduce,
  responder,
  turnComplete,
  type Action,
  type GameState,
  type Settings,
} from './engine/game.ts';
import { diceToPlay, formatPlay } from './engine/moves.ts';
import { pipCount } from './engine/position.ts';
import type { Move, Player } from './engine/types.ts';
import { askCube, askMoves } from './ai/client.ts';
import { rollDice } from './random.ts';
import { Board, type Anim, type Arrow, type DiceView } from './components/Board.tsx';
import { locFor, ownFor, type Loc } from './components/geometry.ts';
import { NewMatchDialog } from './components/NewMatchDialog.tsx';
import { SettingsDialog } from './components/SettingsDialog.tsx';
import { RulesDialog } from './components/RulesDialog.tsx';
import { Dialog } from './components/Dialog.tsx';
import { hasSeenRules, loadGame, loadPrefs, loadSettings, markRulesSeen, saveGame, savePrefs, saveSettings, type Prefs } from './storage.ts';
import { Icon } from './components/Icon.tsx';

const AI: Player = 1;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Where a selected checker can go, with the moves that take it there. */
function destinations(s: GameState, from: number): Map<number, Move[]> {
  const best = new Map<number, { path: Move[]; score: number[] }>();
  const better = (a: number[], b: number[]) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
    return false;
  };
  const walk = (st: GameState, at: number, path: Move[], midHits: number) => {
    for (const m of legalNextMoves(st)) {
      if (m.from !== at) continue;
      const p = [...path, m];
      const score = [p.length, midHits, p.reduce((t, x) => t + x.die, 0)];
      const cur = best.get(m.to);
      if (!cur || better(score, cur.score)) best.set(m.to, { path: p, score });
      if (m.to !== 0 && st.moves.length + 1 < st.required) {
        walk(reduce(st, { type: 'move', move: m }), m.to, p, midHits + (m.hit ? 1 : 0));
      }
    }
  };
  walk(s, from, [], 0);
  return new Map([...best.entries()].map(([k, v]) => [k, v.path]));
}

/** Which dice of the roll are used up by the moves made so far. */
function usedDice(values: number[], moves: Move[]): boolean[] {
  const used = values.map(() => false);
  for (const m of moves) {
    const i = values.findIndex((v, k) => v === m.die && !used[k]);
    if (i >= 0) used[i] = true;
  }
  return used;
}

/** Whether an action was made by a person (not the computer) in this state. */
function isHumanAction(s: GameState, a: Action): boolean {
  if (s.settings.mode === 'local') return true;
  if (a.type === 'take' || a.type === 'pass' || a.type === 'beaver') return responder(s) !== AI;
  if (a.type === 'nextGame' || a.type === 'newMatch' || a.type === 'openingRoll' || a.type === 'resign') return true;
  return s.turn !== AI;
}

const resultWords = (kind: string) =>
  kind === 'gammon' ? 'a gammon' : kind === 'backgammon' ? 'a backgammon' : kind === 'drop' ? 'on a pass' : kind === 'resign' ? 'by resignation' : 'a single game';

export default function App() {
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const [state, setState] = useState<GameState>(() => {
    const saved = loadGame();
    if (!saved) return newMatch(loadSettings());
    // A computer turn cut off by a reload starts again from its first move.
    if (saved.phase === 'moving' && saved.settings.mode === 'ai' && saved.turn === AI) {
      return { ...saved, position: saved.turnStart, moves: [] };
    }
    return saved;
  });
  const stateRef = useRef(state);
  const [anims, setAnims] = useState<Anim[]>([]);
  const animId = useRef(0);
  const [rollId, setRollId] = useState(0);
  const [selected, setSelected] = useState<Loc | null>(null);
  const [hint, setHint] = useState<{ moves: Move[]; forRoll: number } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'new' | 'settings' | 'rules' | 'resign' | null>(() =>
    hasSeenRules() ? null : 'rules',
  );
  const [aiTick, setAiTick] = useState(0);
  const [overlayHidden, setOverlayHidden] = useState<number | null>(null);
  const aiBusy = useRef(false);
  const humanBusy = useRef(false);
  const [busy, setBusy] = useState(false);
  const epoch = useRef(0);

  const setPrefs = (p: Prefs) => {
    setPrefsState(p);
    savePrefs(p);
  };

  useEffect(() => {
    saveGame(state);
  }, [state]);

  // Light or dark page chrome.
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', prefs.theme);
  }, [prefs.theme]);

  const isHuman = useCallback((p: Player) => state.settings.mode === 'local' || p !== AI, [state.settings.mode]);

  /** Applies an action, recording checker animations for moves. */
  const dispatch = useCallback((a: Action): boolean => {
    const cur = stateRef.current;
    const next = reduce(cur, a);
    if (next === cur) return false;
    if (a.type === 'move') {
      const made = next.phase === 'gameover' ? next.lastPlay?.moves ?? [] : next.moves;
      const m = made[made.length - 1];
      if (m) {
        const list: Anim[] = [{ id: ++animId.current, player: cur.turn, from: locFor(cur.turn, m.from), to: locFor(cur.turn, m.to) }];
        if (m.hit) list.push({ id: ++animId.current, player: other(cur.turn), from: locFor(cur.turn, m.to), to: `bar${other(cur.turn)}` });
        setAnims(list);
      }
    } else if (a.type === 'roll' || a.type === 'openingRoll') {
      setRollId((r) => r + 1);
      setAnims([]);
    } else {
      setAnims([]);
    }
    if (a.type !== 'move') setHint(null);
    if (isHumanAction(cur, a)) setNotice(null);
    stateRef.current = next;
    setState(next);
    return true;
  }, []);

  const fastRef = useRef(prefs.fast);
  useEffect(() => {
    fastRef.current = prefs.fast;
  }, [prefs.fast]);

  // ---- The computer's turns -------------------------------------------------
  useEffect(() => {
    const s = state;
    if (s.settings.mode !== 'ai' || aiBusy.current) return;
    const needed =
      (s.phase === 'roll' && s.turn === AI) ||
      (s.phase === 'doubled' && responder(s) === AI) ||
      (s.phase === 'moving' && s.turn === AI);
    if (!needed) return;
    aiBusy.current = true;
    const my = epoch.current;
    const alive = () => epoch.current === my;
    const cubeCtx = (g: GameState, player: Player) => ({
      position: g.position,
      player,
      cubeValue: g.cube.value,
      matchLength: g.settings.matchLength,
      score: g.score,
      postCrawford: g.crawfordDone && !g.crawford,
    });
    const run = async () => {
      const sp = (ms: number) => (fastRef.current ? ms * 0.45 : ms);
      if (s.phase === 'roll') {
        setThinking(true);
        const dbl = canDouble(s, AI) ? await askCube({ kind: 'double', cube: cubeCtx(s, AI) }) : false;
        await sleep(sp(650));
        if (!alive()) return;
        setThinking(false);
        if (dbl) dispatch({ type: 'double' });
        else dispatch({ type: 'roll', dice: rollDice() });
      } else if (s.phase === 'doubled') {
        setThinking(true);
        if (canBeaver(s) && (await askCube({ kind: 'beaver', cube: cubeCtx(s, AI) }))) {
          await sleep(sp(900));
          if (!alive()) return;
          setThinking(false);
          dispatch({ type: 'beaver' });
          return;
        }
        const take = await askCube({ kind: 'take', cube: cubeCtx(s, AI) });
        await sleep(sp(900));
        if (!alive()) return;
        setThinking(false);
        dispatch({ type: take ? 'take' : 'pass' });
        setNotice(take ? `The computer takes. The cube is on ${s.cube.value * 2}.` : 'The computer passes.');
      } else if (s.phase === 'moving' && s.dice) {
        if (s.required === 0 || s.moves.length > 0) {
          await sleep(sp(1100));
          if (alive() && stateRef.current.phase === 'moving' && stateRef.current.turn === AI) {
            // Finish a partly played turn the same way (only after a reload).
            if (stateRef.current.moves.length < stateRef.current.required) {
              const rest = legalNextMoves(stateRef.current);
              if (rest[0]) dispatch({ type: 'move', move: rest[0] });
            } else dispatch({ type: 'endTurn' });
          }
          return;
        }
        setThinking(true);
        const [moves] = await Promise.all([
          askMoves({ kind: 'play', position: s.position, player: AI, dice: s.dice, level: s.settings.aiLevel }),
          sleep(sp(550)),
        ]);
        setThinking(false);
        for (const m of moves) {
          if (!alive()) return;
          dispatch({ type: 'move', move: m });
          await sleep(sp(520));
        }
        if (alive() && stateRef.current.phase === 'moving') {
          await sleep(sp(150));
          dispatch({ type: 'endTurn' });
        }
      }
    };
    run().finally(() => {
      if (epoch.current === my) {
        aiBusy.current = false;
        setThinking(false);
        setAiTick((t) => t + 1);
      }
    });
  }, [state, aiTick, dispatch]);

  // ---- The human player's turn ----------------------------------------------
  const humanMoving = state.phase === 'moving' && isHuman(state.turn) && !!state.dice;
  const legal = useMemo(() => (humanMoving ? legalNextMoves(state) : []), [state, humanMoving]);
  const movable = useMemo(() => new Set<Loc>(legal.map((m) => locFor(state.turn, m.from))), [legal, state.turn]);
  const complete = humanMoving && turnComplete(state);

  // When only one checker can move (for example from the bar), pick it up.
  const effectiveSelected: Loc | null = selected && movable.has(selected) ? selected : movable.size === 1 ? [...movable][0] : null;
  const dests = useMemo(() => {
    if (!effectiveSelected || !humanMoving) return new Map<number, Move[]>();
    const own = ownFor(state.turn, effectiveSelected);
    return own === null ? new Map<number, Move[]>() : destinations(state, own);
  }, [effectiveSelected, humanMoving, state]);
  const targets = useMemo(() => new Set<Loc>([...dests.keys()].map((k) => locFor(state.turn, k))), [dests, state.turn]);

  const playPath = useCallback(
    async (path: Move[]) => {
      if (humanBusy.current) return;
      humanBusy.current = true;
      setBusy(true);
      setSelected(null);
      for (let i = 0; i < path.length; i++) {
        dispatch({ type: 'move', move: path[i] });
        if (i < path.length - 1) await sleep(170);
      }
      humanBusy.current = false;
      setBusy(false);
    },
    [dispatch],
  );

  const moveTo = (loc: Loc) => {
    const own = ownFor(state.turn, loc);
    if (own === null) return;
    const path = dests.get(own);
    if (path) void playPath(path);
  };

  const onDrop = (from: Loc, to: Loc) => {
    const own = ownFor(state.turn, from);
    const dest = ownFor(state.turn, to);
    if (own === null || dest === null) return;
    const path = destinations(state, own).get(dest);
    if (path) void playPath(path);
    else setSelected(from);
  };

  const onDoubleTap = (loc: Loc) => {
    const own = ownFor(state.turn, loc);
    const options = legal.filter((m) => m.from === own).sort((a, b) => b.die - a.die);
    if (options[0]) void playPath([options[0]]);
  };

  const roll = useCallback(() => {
    const s = stateRef.current;
    setNotice(null);
    if (s.phase === 'opening') dispatch({ type: 'openingRoll', dice: rollDice() });
    else if (s.phase === 'roll' && isHuman(s.turn)) dispatch({ type: 'roll', dice: rollDice() });
  }, [dispatch, isHuman]);

  const finishTurn = useCallback(() => {
    if (humanBusy.current) return;
    setSelected(null);
    dispatch({ type: 'endTurn' });
  }, [dispatch]);

  const undo = useCallback(() => {
    if (humanBusy.current || !isHuman(stateRef.current.turn)) return;
    setSelected(null);
    dispatch({ type: 'undo' });
  }, [dispatch, isHuman]);

  const offerDouble = useCallback(() => {
    setNotice(null);
    dispatch({ type: 'double' });
  }, [dispatch]);

  // No legal move, or (with confirmation off) a finished turn, passes by itself.
  useEffect(() => {
    if (!humanMoving) return;
    if (state.required === 0) {
      const t = setTimeout(() => dispatch({ type: 'endTurn' }), 1700);
      return () => clearTimeout(t);
    }
    if (complete && !prefs.confirmTurn) {
      const t = setTimeout(() => dispatch({ type: 'endTurn' }), 350);
      return () => clearTimeout(t);
    }
  }, [humanMoving, complete, state.required, prefs.confirmTurn, dispatch, state]);

  // Opening roll ties are rolled again after a moment.
  useEffect(() => {
    if (state.phase === 'opening' && state.opening && state.opening[0] === state.opening[1]) {
      const t = setTimeout(() => dispatch({ type: 'openingRoll', dice: rollDice() }), 1400);
      return () => clearTimeout(t);
    }
  }, [state.phase, state.opening, dispatch]);

  const showHint = async () => {
    if (!state.dice) return;
    const moves = await askMoves({ kind: 'hint', position: state.turnStart, player: state.turn, dice: state.dice });
    setHint({ moves, forRoll: rollId });
  };

  const playHint = async () => {
    if (!hint) return;
    while (stateRef.current.moves.length > 0) dispatch({ type: 'undo' });
    const moves = hint.moves;
    setHint(null);
    await sleep(120);
    void playPath(moves);
  };

  const startMatch = (s: Settings) => {
    saveSettings(s);
    setOverlayHidden(null);
    epoch.current++;
    aiBusy.current = false;
    humanBusy.current = false;
    setBusy(false);
    setSelected(null);
    setHint(null);
    setNotice(null);
    setThinking(false);
    setDialog(null);
    stateRef.current = newMatch(s);
    setAnims([]);
    setState(stateRef.current);
  };

  const nextGame = () => {
    setNotice(null);
    dispatch({ type: 'nextGame' });
  };

  const resign = (kind: 'single' | 'gammon' | 'backgammon') => {
    setDialog(null);
    const me: Player = state.settings.mode === 'ai' ? 0 : state.turn;
    if (state.settings.mode === 'ai') {
      const need = expectedLoss(state, me);
      const rank = { single: 1, gammon: 2, backgammon: 3 };
      if (rank[kind] < rank[need]) {
        setNotice(`The computer declines: it is playing for ${need === 'gammon' ? 'a gammon' : 'a backgammon'}.`);
        return;
      }
    }
    dispatch({ type: 'resign', player: me, kind });
  };

  // ---- Keyboard ---------------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialog || e.metaKey || e.altKey || e.defaultPrevented) return;
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (tag === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return;
      const s = stateRef.current;
      const k = e.key.toLowerCase();
      if ((k === 'z' && e.ctrlKey) || (k === 'u' && !e.ctrlKey) || k === 'backspace') {
        undo();
        e.preventDefault();
      } else if (e.ctrlKey) return;
      else if (k === 'r' || (k === ' ' && (s.phase === 'roll' || s.phase === 'opening'))) {
        roll();
        e.preventDefault();
      } else if (k === 'enter' && s.phase === 'moving' && turnComplete(s) && isHuman(s.turn)) {
        finishTurn();
        e.preventDefault();
      } else if (k === 'd' && canDouble(s) && isHuman(s.turn)) offerDouble();
      else if (k === 'h' && s.phase === 'moving' && isHuman(s.turn)) void showHint();
      else if (k === 'escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---- What to show -------------------------------------------------------------
  const lightPlayer: Player = prefs.lightIsWhite ? 0 : 1;
  const names: [string, string] =
    state.settings.mode === 'ai'
      ? ['You', 'Computer']
      : prefs.lightIsWhite
        ? ['White', 'Black']
        : ['Black', 'White'];
  const name = (p: Player) => names[p];

  const diceView: DiceView | null =
    state.phase === 'moving' && state.dice
      ? (() => {
          const values = diceToPlay(state.dice);
          return { values, used: usedDice(values, state.moves), player: state.turn, rollId };
        })()
      : null;

  const arrows: Arrow[] =
    state.lastPlay &&
    state.lastPlay.player !== state.turn &&
    (state.phase === 'roll' || (state.phase === 'moving' && state.moves.length === 0) || state.phase === 'doubled')
      ? state.lastPlay.moves.map((m) => ({ from: locFor(state.lastPlay!.player, m.from), to: locFor(state.lastPlay!.player, m.to) }))
      : state.phase === 'gameover' && state.lastPlay
        ? state.lastPlay.moves.map((m) => ({ from: locFor(state.lastPlay!.player, m.from), to: locFor(state.lastPlay!.player, m.to) }))
        : [];

  const hintArrows: Arrow[] =
    hint && hint.forRoll === rollId && humanMoving
      ? hint.moves.map((m) => ({ from: locFor(state.turn, m.from), to: locFor(state.turn, m.to) }))
      : [];

  const humanCanRoll = (state.phase === 'roll' && isHuman(state.turn)) || state.phase === 'opening';
  const openingTie = state.phase === 'opening' && state.opening && state.opening[0] === state.opening[1];
  const rollPrompt: Player | null = humanCanRoll && !openingTie ? (state.phase === 'opening' ? 0 : state.turn) : null;

  const pips: [number, number] = [pipCount(state.position, 0), pipCount(state.position, 1)];
  const doubledBy = state.phase === 'doubled' && state.offer ? state.offer.from : null;
  const humanResponds = state.phase === 'doubled' && responder(state) !== null && isHuman(responder(state)!);

  const status = (() => {
    const s = state;
    if (s.phase === 'opening') {
      if (s.opening && s.opening[0] === s.opening[1]) return `Both rolled ${s.opening[0]}. Rolling again…`;
      return state.settings.mode === 'ai' ? 'Roll to see who goes first.' : 'Roll to see who goes first: White rolls the right die, Black the left.';
    }
    if (s.phase === 'gameover' && s.result) {
      const w = s.result.winner;
      const pts = `${s.result.points} point${s.result.points > 1 ? 's' : ''}`;
      return `${name(w)} ${state.settings.mode === 'ai' && w === 0 ? 'win' : 'wins'} ${resultWords(s.result.kind)} (${pts}).`;
    }
    if (s.phase === 'doubled' && s.offer) {
      const to = s.offer.beaver ? s.cube.value * 2 : s.cube.value * 2;
      if (humanResponds) return `${name(s.offer.from)} ${state.settings.mode === 'ai' ? 'doubles' : 'doubles'} to ${to}. ${state.settings.mode === 'ai' ? 'Take or pass?' : `${name(other(s.offer.from))}: take or pass?`}`;
      return `Waiting for ${name(other(s.offer.from)).toLowerCase() === 'computer' ? 'the computer' : name(other(s.offer.from))} to answer the double…`;
    }
    if (thinking) return 'The computer is thinking…';
    if (s.phase === 'roll') {
      if (!isHuman(s.turn)) return "The computer's turn.";
      return state.settings.mode === 'ai' ? (canDouble(s) ? 'Your turn: roll, or double first.' : 'Your turn: roll the dice.') : `${name(s.turn)} to roll.`;
    }
    if (s.phase === 'moving' && s.dice) {
      const who = state.settings.mode === 'ai' ? (s.turn === 0 ? 'You' : 'The computer') : name(s.turn);
      const opening = s.moves.length === 0 && s.lastPlay === null && s.opening ? ` ${who === 'You' ? 'You go' : `${who} goes`} first.` : '';
      if (s.required === 0) return `${who} rolled ${s.dice[0]}-${s.dice[1]} and can't move.`;
      if (!isHuman(s.turn)) return `The computer rolled ${s.dice[0]}-${s.dice[1]}.${opening}`;
      if (turnComplete(s)) return prefs.confirmTurn ? 'Tap Done or the dice to finish your turn, or Undo.' : 'Turn complete.';
      const left = s.required - s.moves.length;
      return `${state.settings.mode === 'ai' ? 'You' : name(s.turn)} rolled ${s.dice[0]}-${s.dice[1]}.${opening} ${left} move${left > 1 ? 's' : ''} to play.`;
    }
    return '';
  })();

  const lastAiPlay =
    state.settings.mode === 'ai' && state.lastPlay && state.lastPlay.player === AI && state.turn === 0 && state.phase !== 'gameover'
      ? formatPlay(state.lastPlay.moves)
      : null;

  const matchLine = (() => {
    const L = state.settings.matchLength;
    const parts = [L === 0 ? 'Money play' : L === 1 ? 'One-point match' : `Match to ${L}`];
    parts.push(`Game ${state.gameNumber}`);
    if (state.crawford) parts.push('Crawford game');
    else if (state.crawfordDone && L > 1) parts.push('Post-Crawford');
    return parts.join(' · ');
  })();

  const cubeShown = state.settings.cube && state.settings.matchLength !== 1;

  const boardLabel = `Backgammon board. ${status}`;

  const closeRules = () => {
    markRulesSeen();
    setDialog(null);
  };

  const playerCard = (p: Player) => {
    const active = state.phase !== 'gameover' && state.phase !== 'opening' && (state.phase === 'doubled' ? responder(state) === p : state.turn === p);
    return (
      <div className={`player${active ? ' player-active' : ''}`} aria-current={active ? 'true' : undefined}>
        <span className={`chip ${p === lightPlayer ? 'chip-light' : 'chip-dark'}`} aria-hidden="true" />
        <span className="player-name">
          {name(p)}
          {state.settings.mode === 'ai' && p === AI ? <small className="level">{state.settings.aiLevel}</small> : null}
        </span>
        {prefs.showPips ? <span className="pips" title="Pip count">{pips[p]}<small> pips</small></span> : null}
        <span className="score" aria-label={`${state.score[p]} points`}>
          {state.score[p]}
          {state.settings.matchLength > 0 ? <small>/{state.settings.matchLength}</small> : null}
        </span>
        {state.cube.owner === p && cubeShown ? <span className="cube-badge" title="Owns the cube">{state.cube.value}</span> : null}
      </div>
    );
  };

  const humanTurnRoll = state.phase === 'roll' && isHuman(state.turn);

  return (
    <div className={`app board-${prefs.board}`}>
      <header className="topbar">
        <h1 className="brand">
          <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true" className="brand-mark">
            <rect x="2" y="2" width="28" height="28" rx="6" />
            <path d="M6 6 L10 18 L14 6 Z M18 26 L22 14 L26 26 Z" />
          </svg>
          Backgammon
        </h1>
        <nav className="top-actions" aria-label="Game menu">
          <button type="button" className="icon-btn" onClick={() => setDialog('new')} title="New match">
            <Icon name="plus" /> <span className="label">New</span>
          </button>
          <button type="button" className="icon-btn" onClick={() => setDialog('rules')} title="How to play">
            <Icon name="help" /> <span className="label">Rules</span>
          </button>
          <button type="button" className="icon-btn" onClick={() => setDialog('settings')} title="Settings">
            <Icon name="gear" /> <span className="label">Settings</span>
          </button>
        </nav>
      </header>

      <main className="layout">
        <section className="board-area" aria-label="Game">
          <div className="players">
            {playerCard(1)}
            <div className="match-line">{matchLine}</div>
            {playerCard(0)}
          </div>

          <div className="board-wrap">
            <Board
              position={state.position}
              mirror={prefs.homeLeft}
              lightPlayer={lightPlayer}
              showNumbers={prefs.showNumbers}
              numbersFor={state.settings.mode === 'local' && state.turn === 1 && state.phase !== 'opening' ? 1 : 0}
              movable={busy ? new Set() : movable}
              selected={effectiveSelected}
              targets={targets}
              arrows={arrows}
              hintArrows={hintArrows}
              dice={diceView}
              opening={state.phase === 'opening' ? state.opening : null}
              rollPrompt={rollPrompt}
              donePrompt={complete && prefs.confirmTurn}
              cube={cubeShown ? state.cube : null}
              anims={anims}
              onSelect={setSelected}
              onMoveTo={moveTo}
              onDrop={onDrop}
              onDoubleTap={onDoubleTap}
              onDiceTap={() => {
                if (humanCanRoll) roll();
                else if (complete) finishTurn();
              }}
              label={boardLabel}
            />

            {state.phase === 'gameover' && state.result && overlayHidden !== state.gameNumber ? (
              <div className="overlay overlay-soft" role="dialog" aria-label="Game over" onClick={(e) => e.target === e.currentTarget && setOverlayHidden(state.gameNumber)}>
                <div className="overlay-card">
                  <p className="overlay-kicker">{state.matchOver ? 'Match over' : `Game ${state.gameNumber}`}</p>
                  <p className="overlay-title">
                    {state.matchOver
                      ? `${name(state.result.winner)} ${state.settings.mode === 'ai' && state.result.winner === 0 ? 'win' : 'wins'} the match!`
                      : `${name(state.result.winner)} ${state.settings.mode === 'ai' && state.result.winner === 0 ? 'win' : 'wins'} ${resultWords(state.result.kind)}.`}
                  </p>
                  <p className="overlay-text">
                    +{state.result.points} point{state.result.points > 1 ? 's' : ''}. Score {name(0)} {state.score[0]}, {name(1)} {state.score[1]}
                    {state.settings.matchLength > 0 ? ` (to ${state.settings.matchLength})` : ''}.
                  </p>
                  <div className="overlay-actions">
                    <button type="button" className="btn" onClick={() => setOverlayHidden(state.gameNumber)}>View board</button>
                    {state.matchOver ? (
                      <button type="button" className="btn btn-primary" onClick={() => setDialog('new')}>New match</button>
                    ) : (
                      <button type="button" className="btn btn-primary" onClick={nextGame} autoFocus>Next game</button>
                    )}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {doubledBy !== null && humanResponds ? (
            <div className="offer" role="alertdialog" aria-label="Double offered">
              <div className="overlay-cube">{state.cube.value * 2}</div>
              <div className="offer-text">
                <p className="offer-title">
                  {state.offer?.beaver ? `${name(doubledBy)} beavered.` : `${name(doubledBy)} ${state.settings.mode === 'ai' && doubledBy === 0 ? 'double' : 'doubles'}.`}
                </p>
                <p className="offer-sub">
                  Take: play on for {state.cube.value * 2}. {state.offer?.beaver ? `${name(doubledBy)} keeps the cube.` : 'You own the cube.'} Pass: give up {state.cube.value} point{state.cube.value > 1 ? 's' : ''}.
                </p>
              </div>
              <div className="offer-actions">
                <button type="button" className="btn" onClick={() => dispatch({ type: 'pass' })}>Pass</button>
                {canBeaver(state) ? <button type="button" className="btn" onClick={() => dispatch({ type: 'beaver' })}>Beaver</button> : null}
                <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'take' })}>Take</button>
              </div>
            </div>
          ) : null}

          <div className="statusbar" aria-live="polite">
            <p className="status">{notice ? <strong>{notice} </strong> : null}{status}</p>
            {lastAiPlay && !notice ? <p className="status-sub">Computer played {lastAiPlay}</p> : null}
            {hintArrows.length > 0 && hint ? <p className="status-sub">Hint: {formatPlay(hint.moves)}</p> : null}
          </div>
        </section>

        <aside className="controls" aria-label="Controls">
          <p className="status-copy" aria-hidden="true">{notice ? `${notice} ` : ''}{status}</p>
          <div className="control-row">
            <button type="button" className="btn btn-icon" onClick={undo} disabled={!humanMoving || state.moves.length === 0} title="Undo (U)">
              <Icon name="undo" /> <span>Undo</span>
            </button>
            {humanCanRoll ? (
              <button type="button" className="btn btn-primary btn-main" onClick={roll} disabled={!!openingTie}>
                <Icon name="dice" /> <span>{state.phase === 'opening' ? 'Roll to start' : 'Roll'}</span>
              </button>
            ) : humanMoving ? (
              <button type="button" className="btn btn-primary btn-main" onClick={finishTurn} disabled={!complete}>
                <Icon name="check" /> <span>{state.required === 0 ? 'No moves' : 'Done'}</span>
              </button>
            ) : state.phase === 'gameover' ? (
              state.matchOver ? (
                <button type="button" className="btn btn-primary btn-main" onClick={() => setDialog('new')}>New match</button>
              ) : (
                <button type="button" className="btn btn-primary btn-main" onClick={nextGame}>Next game</button>
              )
            ) : (
              <button type="button" className="btn btn-primary btn-main" disabled>
                <span className={thinking ? 'spinner' : ''} aria-hidden="true" /> <span>{state.phase === 'doubled' && humanResponds ? 'Your answer' : 'Waiting'}</span>
              </button>
            )}
            {cubeShown ? (
              <button type="button" className="btn btn-icon" onClick={offerDouble} disabled={!humanTurnRoll || !canDouble(state)} title="Double (D)">
                <Icon name="cube" /> <span>Double</span>
              </button>
            ) : (
              <button type="button" className="btn btn-icon" onClick={() => void showHint()} disabled={!humanMoving || state.required === 0} title="Hint (H)">
                <Icon name="bulb" /> <span>Hint</span>
              </button>
            )}
          </div>
          <div className="control-row control-row-secondary">
            {cubeShown ? (
              <button type="button" className="btn btn-quiet" onClick={() => void showHint()} disabled={!humanMoving || state.required === 0}>
                <Icon name="bulb" /> Hint
              </button>
            ) : null}
            {hint && hintArrows.length > 0 ? (
              <button type="button" className="btn btn-quiet" onClick={() => void playHint()}>
                <Icon name="play" /> Play hint
              </button>
            ) : null}
            <button type="button" className="btn btn-quiet" onClick={() => setDialog('resign')} disabled={state.phase === 'gameover' || state.phase === 'opening'}>
              <Icon name="flag" /> Resign
            </button>
          </div>

          <details className="log" open={typeof window !== 'undefined' && window.innerWidth >= 1100}>
            <summary>Game record</summary>
            <ol>
              {state.log.length === 0 ? <li className="log-empty">Moves will appear here.</li> : null}
              {state.log.slice(-60).map((e, i) => (
                <li key={i}>
                  {e.player !== null ? <span className={`chip chip-sm ${e.player === lightPlayer ? 'chip-light' : 'chip-dark'}`} aria-label={name(e.player)} /> : null}
                  {e.text}
                </li>
              ))}
            </ol>
          </details>
          <p className="footer-note">
            Free software under the <a href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank" rel="noreferrer">AGPL-3.0</a>.{' '}
            <a href="https://github.com/bell-kevin/backgammon" target="_blank" rel="noreferrer">Source code</a>
          </p>
        </aside>
      </main>

      <NewMatchDialog key={dialog === 'new' ? 'open' : 'closed'} open={dialog === 'new'} initial={state.settings} onClose={() => setDialog(null)} onStart={startMatch} />
      <SettingsDialog open={dialog === 'settings'} prefs={prefs} onChange={setPrefs} onClose={() => setDialog(null)} />
      <RulesDialog open={dialog === 'rules'} onClose={closeRules} />
      <Dialog open={dialog === 'resign'} title="Resign this game?" onClose={() => setDialog(null)}>
        <p>
          Give up the game at the current cube value ({state.cube.value}).
          {state.settings.mode === 'ai' ? ' The computer accepts only if it would not expect to win more.' : ''}
        </p>
        <div className="resign-actions">
          <button type="button" className="btn" onClick={() => resign('single')}>Single ({state.cube.value})</button>
          <button type="button" className="btn" onClick={() => resign('gammon')}>Gammon ({state.cube.value * 2})</button>
          <button type="button" className="btn" onClick={() => resign('backgammon')}>Backgammon ({state.cube.value * 3})</button>
        </div>
      </Dialog>
    </div>
  );
}

/** What the computer expects to win if the human gives up now. */
function expectedLoss(s: GameState, loser: Player): 'single' | 'gammon' | 'backgammon' {
  if (s.position.off[loser] > 0) return 'single';
  const winner = other(loser);
  const loserPips = pipCount(s.position, loser);
  const winnerPips = pipCount(s.position, winner);
  // Checkers of the loser still in the winner's home board, or on the bar.
  let deep = s.position.bar[loser];
  for (let i = 1; i <= 6; i++) {
    const v = s.position.board[winner === 0 ? i - 1 : 24 - i];
    if ((loser === 1 && v < 0) || (loser === 0 && v > 0)) deep += Math.abs(v);
  }
  if (deep > 0 && winnerPips < 25) return 'backgammon';
  if (loserPips - winnerPips > 60 || (deep > 0 && winnerPips < 60)) return 'gammon';
  return 'single';
}
