import { useState } from 'react';
import { Dialog } from './Dialog.tsx';
import type { AiLevel, Settings } from '../engine/game.ts';

interface Props {
  open: boolean;
  initial: Settings;
  onClose: () => void;
  onStart: (s: Settings) => void;
}

const LEVELS: Array<{ value: AiLevel; label: string; note: string }> = [
  { value: 'easy', label: 'Easy', note: 'Makes plenty of mistakes' },
  { value: 'medium', label: 'Medium', note: 'Sound, with the odd slip' },
  { value: 'hard', label: 'Hard', note: 'Looks a roll ahead on its best ideas' },
  { value: 'expert', label: 'Expert', note: 'Looks a roll ahead on many more plays' },
];

const LENGTHS = [1, 3, 5, 7, 9, 11, 15];

export function NewMatchDialog({ open, initial, onClose, onStart }: Props) {
  const [s, setS] = useState<Settings>(initial);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((old) => ({ ...old, [k]: v }));
  const money = s.matchLength === 0;
  return (
    <Dialog
      open={open}
      title="New match"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={() => onStart(s)}>Start</button>
        </>
      }
    >
      <fieldset className="field">
        <legend>Opponent</legend>
        <div className="seg">
          <button type="button" aria-pressed={s.mode === 'ai'} onClick={() => set('mode', 'ai')}>Computer</button>
          <button type="button" aria-pressed={s.mode === 'local'} onClick={() => set('mode', 'local')}>Two players</button>
        </div>
      </fieldset>

      {s.mode === 'ai' ? (
        <fieldset className="field">
          <legend>Computer strength</legend>
          <div className="choice-list">
            {LEVELS.map((l) => (
              <label key={l.value} className="choice">
                <input type="radio" name="level" checked={s.aiLevel === l.value} onChange={() => set('aiLevel', l.value)} />
                <span><strong>{l.label}</strong> <small>{l.note}</small></span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <fieldset className="field">
        <legend>Match length</legend>
        <div className="seg seg-wrap">
          {LENGTHS.map((n) => (
            <button key={n} type="button" aria-pressed={s.matchLength === n} onClick={() => set('matchLength', n)}>
              {n} pt{n > 1 ? 's' : ''}
            </button>
          ))}
          <button type="button" aria-pressed={money} onClick={() => set('matchLength', 0)}>Money</button>
        </div>
        <p className="help">
          {money
            ? 'Money play: an open-ended session where each game is worth its points.'
            : s.matchLength === 1
              ? 'A single game. The doubling cube is not used.'
              : `First to ${s.matchLength} points wins. The Crawford rule applies.`}
        </p>
      </fieldset>

      <fieldset className="field">
        <legend>Rules</legend>
        <label className="toggle">
          <input type="checkbox" checked={s.cube} disabled={s.matchLength === 1} onChange={(e) => set('cube', e.target.checked)} />
          <span>Doubling cube</span>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={s.jacoby} disabled={!money || !s.cube} onChange={(e) => set('jacoby', e.target.checked)} />
          <span>Jacoby rule <small>(money play: gammons count only after a double)</small></span>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={s.beavers} disabled={!money || !s.cube} onChange={(e) => set('beavers', e.target.checked)} />
          <span>Beavers <small>(money play: redouble at once when doubled)</small></span>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={s.autoDoubles} disabled={!money || !s.cube} onChange={(e) => set('autoDoubles', e.target.checked)} />
          <span>Automatic doubles <small>(money play: a tied opening roll doubles the stakes, once a game)</small></span>
        </label>
      </fieldset>
    </Dialog>
  );
}
