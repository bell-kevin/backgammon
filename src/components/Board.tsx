import { useRef, useState, type PointerEvent as RPointerEvent, type KeyboardEvent } from 'react';
import type { Player, Position } from '../engine/types.ts';
import { FRAME, Geometry, H, MID, PW, R, STACK, TRAY, BAR_W, W, type Loc } from './geometry.ts';

export interface Anim {
  id: number;
  player: Player;
  from: Loc;
  to: Loc;
}

export interface Arrow {
  from: Loc;
  to: Loc;
}

export interface DiceView {
  values: number[];
  used: boolean[];
  player: Player;
  rollId: number;
}

export interface BoardProps {
  position: Position;
  mirror: boolean;
  /** Which player's checkers are drawn light. */
  lightPlayer: Player;
  showNumbers: boolean;
  /** Point numbers are shown in this player's numbering. */
  numbersFor: Player;
  movable: Set<Loc>;
  selected: Loc | null;
  targets: Set<Loc>;
  arrows: Arrow[];
  hintArrows: Arrow[];
  dice: DiceView | null;
  opening: [number, number] | null;
  /** Shows a "tap to roll" prompt on this player's side. */
  rollPrompt: Player | null;
  /** Shows a confirm prompt on the dice once all moves are made. */
  donePrompt: boolean;
  cube: { value: number; owner: Player | null } | null;
  anims: Anim[];
  onSelect: (loc: Loc | null) => void;
  onMoveTo: (loc: Loc) => void;
  onDrop: (from: Loc, to: Loc) => void;
  onDoubleTap: (loc: Loc) => void;
  onDiceTap: () => void;
  label: string;
}

const PIPS: Record<number, Array<[number, number]>> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

function Die({ x, y, size, value, used, dark, rolling }: { x: number; y: number; size: number; value: number; used: boolean; dark: boolean; rolling: boolean }) {
  const s = size;
  const off = s * 0.26;
  return (
    <g transform={`translate(${x} ${y})`} className={`die${used ? ' die-used' : ''}${rolling ? ' die-roll' : ''}`}>
      <g className="die-inner">
        <rect x={-s / 2 + 2} y={-s / 2 + 4} width={s} height={s} rx={s * 0.18} className="die-shadow" />
        <rect x={-s / 2} y={-s / 2} width={s} height={s} rx={s * 0.18} className={dark ? 'die-face-dark' : 'die-face-light'} />
        {PIPS[value].map(([px, py], i) => (
          <circle key={i} cx={px * off} cy={py * off} r={s * 0.085} className={dark ? 'die-pip-dark' : 'die-pip-light'} />
        ))}
      </g>
    </g>
  );
}

function pointPath(g: Geometry, abs: number): string {
  const { col, top } = g.pointCol(abs);
  const left = g.colLeft(col);
  const tip = STACK * 0.97;
  const x0 = g.x(left);
  const x1 = g.x(left + PW);
  const xm = g.x(left + PW / 2);
  const base = top ? FRAME : H - FRAME;
  const apex = top ? FRAME + tip : H - FRAME - tip;
  return `M${x0} ${base} L${x1} ${base} L${xm} ${apex} Z`;
}

export function Board(props: BoardProps) {
  const {
    position, mirror, lightPlayer, showNumbers, numbersFor, movable, selected, targets,
    arrows, hintArrows, dice, opening, rollPrompt, donePrompt, cube, anims,
    onSelect, onMoveTo, onDrop, onDoubleTap, onDiceTap, label,
  } = props;
  const g = new Geometry(mirror);
  const svgRef = useRef<SVGSVGElement>(null);
  const press = useRef<{ loc: Loc | null; kind: 'target' | 'select' | 'none'; fresh: boolean; x: number; y: number; id: number } | null>(null);
  const lastTap = useRef<{ loc: Loc; t: number } | null>(null);
  const [drag, setDrag] = useState<{ from: Loc; x: number; y: number } | null>(null);

  const toSvg = (e: RPointerEvent): { x: number; y: number } => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return { x: 0, y: 0 };
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: pt.x, y: pt.y };
  };

  const count = (loc: Loc): number => {
    if (loc.startsWith('p')) {
      const v = position.board[Number(loc.slice(1)) - 1];
      return Math.abs(v);
    }
    const p = Number(loc.slice(3)) as Player;
    return loc.startsWith('bar') ? position.bar[p] : position.off[p];
  };
  const ownerOf = (loc: Loc): Player | null => {
    if (loc.startsWith('p')) {
      const v = position.board[Number(loc.slice(1)) - 1];
      return v > 0 ? 0 : v < 0 ? 1 : null;
    }
    return Number(loc.slice(3)) as Player;
  };

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest('[data-dice]')) return;
    if (e.button !== 0) return;
    const { x, y } = toSvg(e);
    const loc = g.hit(x, y);
    let kind: 'target' | 'select' | 'none' = 'none';
    let fresh = false;
    if (loc && selected && loc !== selected && targets.has(loc)) kind = 'target';
    else if (loc && movable.has(loc)) {
      kind = 'select';
      if (loc !== selected) {
        fresh = true;
        onSelect(loc);
      }
    }
    press.current = { loc, kind, fresh, x, y, id: e.pointerId };
    if (kind === 'select') svgRef.current?.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    const p = press.current;
    if (!p || p.kind !== 'select' || !p.loc || p.id !== e.pointerId) return;
    const { x, y } = toSvg(e);
    if (drag || Math.hypot(x - p.x, y - p.y) > 12) setDrag({ from: p.loc, x, y });
  };

  const onPointerUp = (e: RPointerEvent<SVGSVGElement>) => {
    const p = press.current;
    press.current = null;
    if (!p || p.id !== e.pointerId) return;
    if (drag) {
      const { x, y } = toSvg(e);
      const to = g.hit(x, y);
      setDrag(null);
      if (to && to !== drag.from) onDrop(drag.from, to);
      return;
    }
    const now = e.timeStamp;
    if (p.kind === 'target' && p.loc) onMoveTo(p.loc);
    else if (p.kind === 'select' && p.loc) {
      const last = lastTap.current;
      if (last && last.loc === p.loc && now - last.t < 380) {
        lastTap.current = null;
        onDoubleTap(p.loc);
        return;
      }
      if (!p.fresh) onSelect(null);
    } else onSelect(null);
    if (p.loc) lastTap.current = { loc: p.loc, t: now };
  };

  const onPointerCancel = () => {
    press.current = null;
    setDrag(null);
  };

  const keyActivate = (loc: Loc) => (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (selected && loc !== selected && targets.has(loc)) onMoveTo(loc);
    else if (movable.has(loc)) onSelect(loc === selected ? null : loc);
  };

  const animFor = new Map<Loc, Anim>();
  for (const a of anims) animFor.set(a.to, a);

  const checkerClass = (player: Player) => (player === lightPlayer ? 'chk chk-light' : 'chk chk-dark');

  const renderStack = (loc: Loc) => {
    const n = count(loc);
    const owner = ownerOf(loc);
    if (n === 0 || owner === null) return null;
    const out = [];
    const anim = animFor.get(loc);
    for (let i = 0; i < n; i++) {
      const { x, y } = g.checker(loc, i, n);
      const top = i === n - 1;
      let key = `${loc}-${i}`;
      let style: React.CSSProperties | undefined;
      let extra = '';
      if (top && anim) {
        const fromN = ownerOf(anim.from) === anim.player ? count(anim.from) : 0;
        const src = g.checker(anim.from, fromN, fromN + 1);
        key = `${loc}-${i}-a${anim.id}`;
        style = { '--dx': `${src.x - x}px`, '--dy': `${src.y - y}px` } as React.CSSProperties;
        extra = ' fly';
      }
      if (top && drag && drag.from === loc) extra += ' dragging-src';
      if (top && selected === loc) extra += ' selected';
      if (top && !selected && movable.has(loc)) extra += ' movable';
      out.push(
        <g key={key} className={checkerClass(owner) + extra} style={style} transform={`translate(${x} ${y})`}>
          <g className="chk-body">
            <circle r={R} cx={1.5} cy={3} className="chk-shadow" />
            <circle r={R} className="chk-base" />
            <circle r={R * 0.72} className="chk-ring" />
            <circle r={R * 0.5} className="chk-top" />
          </g>
          {top && n > 5 && loc.startsWith('p') ? (
            <text className="chk-count" y={R * 0.36} textAnchor="middle">{n}</text>
          ) : null}
          {top && n > 3 && loc.startsWith('bar') ? (
            <text className="chk-count" y={R * 0.36} textAnchor="middle">{n}</text>
          ) : null}
        </g>,
      );
    }
    return out;
  };

  const renderOff = (player: Player) => {
    const n = position.off[player];
    const out = [];
    const loc: Loc = `off${player}`;
    const anim = animFor.get(loc);
    for (let i = 0; i < n; i++) {
      const { x, y } = g.checker(loc, i, n);
      const top = i === n - 1;
      let key = `${loc}-${i}`;
      let style: React.CSSProperties | undefined;
      let extra = '';
      if (top && anim) {
        const fromN = ownerOf(anim.from) === anim.player ? count(anim.from) : 0;
        const src = g.checker(anim.from, fromN, fromN + 1);
        key = `${loc}-${i}-a${anim.id}`;
        style = { '--dx': `${src.x - x}px`, '--dy': `${src.y - y}px` } as React.CSSProperties;
        extra = ' fly';
      }
      out.push(
        <g key={key} className={(player === lightPlayer ? 'slab slab-light' : 'slab slab-dark') + extra} style={style} transform={`translate(${x} ${y})`}>
          <rect x={-TRAY * 0.4} y={-7} width={TRAY * 0.8} height={14} rx={4} />
        </g>,
      );
    }
    return out;
  };

  const arrowAnchor = (loc: Loc, end: 'from' | 'to') => {
    const n = count(loc);
    if (loc.startsWith('off')) return g.checker(loc, Math.max(n - 1, 0), n);
    const i = end === 'to' ? Math.max(Math.min(n - 1, 4), 0) : Math.min(n, 4);
    return g.checker(loc, i, Math.max(n, i + 1, 5));
  };

  const renderArrows = (list: Arrow[], cls: string) =>
    list.map((a, i) => {
      const s = arrowAnchor(a.from, 'from');
      const t = arrowAnchor(a.to, 'to');
      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const len = Math.hypot(dx, dy) || 1;
      const shorten = R * 0.6;
      const ex = t.x - (dx / len) * shorten;
      const ey = t.y - (dy / len) * shorten;
      const bend = Math.min(80, len * 0.25);
      const mx = (s.x + ex) / 2 - (dy / len) * bend;
      const my = (s.y + ey) / 2 + (dx / len) * bend;
      return <path key={`${cls}-${i}`} className={cls} d={`M${s.x} ${s.y} Q${mx} ${my} ${ex} ${ey}`} markerEnd={`url(#head-${cls})`} />;
    });

  const diceCenterX = (player: Player) => {
    const rightHalf = FRAME + 6 * PW + BAR_W + 3 * PW;
    const leftHalf = FRAME + 3 * PW;
    return g.x(player === 0 ? rightHalf : leftHalf);
  };

  const activateDice = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    onDiceTap();
  };

  const renderDice = () => {
    if (opening && !dice) {
      return (
        <g data-dice>
          <Die x={diceCenterX(0)} y={MID} size={58} value={opening[0]} used={false} dark={lightPlayer !== 0} rolling />
          <Die x={diceCenterX(1)} y={MID} size={58} value={opening[1]} used={false} dark={lightPlayer !== 1} rolling />
        </g>
      );
    }
    if (dice) {
      const n = dice.values.length;
      const size = n === 4 ? 50 : 58;
      const gap = n === 4 ? 58 : 70;
      const cx = diceCenterX(dice.player);
      return (
        <g
          data-dice
          key={`dice-${dice.rollId}`}
          className={donePrompt ? 'dice-tap dice-done' : undefined}
          role={donePrompt ? 'button' : 'img'}
          aria-label={donePrompt ? 'Finish turn' : `Dice: ${dice.values.join(', ')}`}
          tabIndex={donePrompt ? 0 : undefined}
          onClick={donePrompt ? onDiceTap : undefined}
          onKeyDown={donePrompt ? activateDice : undefined}
        >
          <rect x={cx - (gap * n) / 2 - 8} y={MID - size / 2 - 10} width={gap * n + 16} height={size + 20} rx={14} className="dice-hit" />
          {dice.values.map((v, i) => (
            <Die
              key={i}
              x={cx + (i - (n - 1) / 2) * gap}
              y={MID}
              size={size}
              value={v}
              used={dice.used[i]}
              dark={dice.player !== lightPlayer}
              rolling
            />
          ))}
        </g>
      );
    }
    if (rollPrompt !== null) {
      const cx = diceCenterX(rollPrompt);
      return (
        <g data-dice onClick={onDiceTap} onKeyDown={activateDice} tabIndex={0} className="dice-tap roll-prompt" role="button" aria-label="Roll the dice">
          <rect x={cx - 90} y={MID - 34} width={180} height={68} rx={34} className="roll-pill" />
          <text x={cx} y={MID + 9} textAnchor="middle" className="roll-pill-text">Roll</text>
        </g>
      );
    }
    return null;
  };

  const renderCube = () => {
    if (!cube) return null;
    const y = cube.owner === null ? MID : cube.owner === 0 ? MID + 64 : MID - 64;
    const s = 50;
    return (
      <g transform={`translate(${g.trayX()} ${y})`} className="cube">
        <rect x={-s / 2 + 2} y={-s / 2 + 4} width={s} height={s} rx={9} className="die-shadow" />
        <rect x={-s / 2} y={-s / 2} width={s} height={s} rx={9} className="cube-face" />
        <text y={9} textAnchor="middle" className="cube-text">{cube.value === 1 ? 64 : cube.value}</text>
      </g>
    );
  };

  const numberLabel = (abs: number) => (numbersFor === 0 ? abs : 25 - abs);

  const points = [];
  for (let abs = 1; abs <= 24; abs++) {
    const loc: Loc = `p${abs}`;
    const { col, top } = g.pointCol(abs);
    const dark = (col + (top ? 0 : 1)) % 2 === 0;
    points.push(<path key={`tri-${abs}`} d={pointPath(g, abs)} className={dark ? 'point-a' : 'point-b'} />);
    if (targets.has(loc)) points.push(<path key={`tgt-${abs}`} d={pointPath(g, abs)} className="point-target" />);
  }

  const hitAreas = [];
  const describe = (loc: Loc): string => {
    const n = count(loc);
    const owner = ownerOf(loc);
    const who = owner === null || n === 0 ? '' : `, ${n} ${owner === lightPlayer ? 'light' : 'dark'} checker${n > 1 ? 's' : ''}`;
    if (loc.startsWith('p')) return `Point ${numberLabel(Number(loc.slice(1)))}${who || ', empty'}`;
    if (loc.startsWith('bar')) return `Bar${who}`;
    return `Borne off${who}`;
  };
  for (let abs = 1; abs <= 24; abs++) {
    const loc: Loc = `p${abs}`;
    const { col, top } = g.pointCol(abs);
    const left = g.colLeft(col);
    const x = mirror ? W - left - PW : left;
    const interactive = movable.has(loc) || (selected !== null && targets.has(loc));
    hitAreas.push(
      <rect
        key={`hit-${abs}`}
        x={x}
        y={top ? FRAME : MID}
        width={PW}
        height={MID - FRAME}
        className="hit-area"
        tabIndex={interactive ? 0 : -1}
        role={interactive ? 'button' : 'img'}
        aria-label={describe(loc) + (targets.has(loc) ? ', move here' : movable.has(loc) ? ', can move' : '')}
        onKeyDown={keyActivate(loc)}
      />,
    );
  }
  for (const p of [0, 1] as const) {
    const bar: Loc = `bar${p}`;
    if (movable.has(bar)) {
      const bx = g.barX() - BAR_W / 2;
      hitAreas.push(
        <rect key={`hit-bar${p}`} x={bx} y={p === 0 ? MID : FRAME} width={BAR_W} height={MID - FRAME} className="hit-area" tabIndex={0} role="button" aria-label={describe(bar) + ', can move'} onKeyDown={keyActivate(bar)} />,
      );
    }
    const off: Loc = `off${p}`;
    if (targets.has(off)) {
      const tx = g.trayX() - TRAY / 2;
      hitAreas.push(
        <rect key={`hit-off${p}`} x={tx} y={p === 0 ? MID : FRAME} width={TRAY} height={MID - FRAME} className="hit-area" tabIndex={0} role="button" aria-label="Bear off here" onKeyDown={keyActivate(off)} />,
      );
    }
  }

  const trayLeft = mirror ? FRAME : W - FRAME - TRAY;
  const barRectX = g.barX() - BAR_W / 2;

  return (
    <svg
      ref={svgRef}
      className={`board${drag ? ' is-dragging' : ''}`}
      viewBox={`0 0 ${W} ${H}`}
      role="group"
      aria-label={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      <defs>
        <radialGradient id="g-light" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="var(--chk-light-hi)" />
          <stop offset="100%" stopColor="var(--chk-light)" />
        </radialGradient>
        <radialGradient id="g-dark" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="var(--chk-dark-hi)" />
          <stop offset="100%" stopColor="var(--chk-dark)" />
        </radialGradient>
        <linearGradient id="g-frame" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--frame-hi)" />
          <stop offset="100%" stopColor="var(--frame)" />
        </linearGradient>
        {['arrow-last', 'arrow-hint'].map((c) => (
          <marker key={c} id={`head-${c}`} viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" className={`${c}-head`} />
          </marker>
        ))}
      </defs>

      <rect x={0} y={0} width={W} height={H} rx={18} fill="url(#g-frame)" />
      <rect x={FRAME} y={FRAME} width={12 * PW + BAR_W} height={H - 2 * FRAME} className="felt" transform={mirror ? `translate(${W - 2 * FRAME - 12 * PW - BAR_W} 0)` : undefined} />
      <rect x={barRectX} y={FRAME} width={BAR_W} height={H - 2 * FRAME} className="bar" />
      <rect x={trayLeft} y={FRAME} width={TRAY} height={H - 2 * FRAME} rx={6} className={`tray${targets.has('off0') || targets.has('off1') ? ' tray-target' : ''}`} />
      <line x1={trayLeft + 8} x2={trayLeft + TRAY - 8} y1={MID} y2={MID} className="tray-line" />

      {points}

      {showNumbers
        ? Array.from({ length: 24 }, (_, k) => {
            const abs = k + 1;
            const { top } = g.pointCol(abs);
            return (
              <text key={`num-${abs}`} x={g.pointCenterX(abs)} y={top ? FRAME - 6 : H - 6} textAnchor="middle" className="point-num">
                {numberLabel(abs)}
              </text>
            );
          })
        : null}

      {renderArrows(arrows, 'arrow-last')}

      <g>
        {Array.from({ length: 24 }, (_, k) => renderStack(`p${k + 1}`))}
        {renderStack('bar0')}
        {renderStack('bar1')}
      </g>
      {renderOff(0)}
      {renderOff(1)}

      {[...targets].map((loc) => {
        if (loc.startsWith('off')) {
          const p = Number(loc.slice(3)) as Player;
          const n = position.off[p];
          const { x, y } = g.checker(loc, n, n + 1);
          return <rect key={`dot-${loc}`} x={x - TRAY * 0.4} y={y - 7} width={TRAY * 0.8} height={14} rx={4} className="target-slab" />;
        }
        const n = count(loc);
        // Landing on a blot of the other colour hits it, so the checker lands at the edge.
        const landIndex = n === 1 && ownerOf(loc) !== selectedOwner(selected, position) ? 0 : n;
        const { x, y } = g.checker(loc, landIndex, Math.max(landIndex + 1, n));
        return <circle key={`dot-${loc}`} cx={x} cy={y} r={R * 0.86} className="target-ring" />;
      })}

      {renderArrows(hintArrows, 'arrow-hint')}
      {renderCube()}
      {hitAreas}
      {/* The point hit areas span the center line. Paint the dice last so taps reach them. */}
      {renderDice()}

      {drag ? (
        <g className={`${checkerClass(ownerOf(drag.from) ?? 0)} ghost`} transform={`translate(${drag.x} ${drag.y})`} pointerEvents="none">
          <circle r={R * 1.08} className="chk-base" />
          <circle r={R * 0.78} className="chk-ring" />
          <circle r={R * 0.54} className="chk-top" />
        </g>
      ) : null}
    </svg>
  );
}

function selectedOwner(selected: Loc | null, position: Position): Player | null {
  if (!selected) return null;
  if (selected.startsWith('bar')) return Number(selected.slice(3)) as Player;
  const v = position.board[Number(selected.slice(1)) - 1];
  return v > 0 ? 0 : v < 0 ? 1 : null;
}
