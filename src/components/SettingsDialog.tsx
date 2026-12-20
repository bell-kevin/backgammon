import { Dialog } from './Dialog.tsx';
import type { Prefs } from '../storage.ts';

interface Props {
  open: boolean;
  prefs: Prefs;
  onChange: (p: Prefs) => void;
  onClose: () => void;
}

export function SettingsDialog({ open, prefs, onChange, onClose }: Props) {
  const set = <K extends keyof Prefs>(k: K, v: Prefs[K]) => onChange({ ...prefs, [k]: v });
  return (
    <Dialog open={open} title="Settings" onClose={onClose} footer={<button type="button" className="btn btn-primary" onClick={onClose}>Done</button>}>
      <fieldset className="field">
        <legend>Appearance</legend>
        <div className="seg">
          {(['system', 'light', 'dark'] as const).map((t) => (
            <button key={t} type="button" aria-pressed={prefs.theme === t} onClick={() => set('theme', t)}>
              {t === 'system' ? 'Auto' : t === 'light' ? 'Light' : 'Dark'}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>Board</legend>
        <div className="swatches">
          {(['classic', 'felt', 'midnight'] as const).map((b) => (
            <button key={b} type="button" className={`swatch swatch-${b}`} aria-pressed={prefs.board === b} onClick={() => set('board', b)}>
              <span className="swatch-art" aria-hidden="true" />
              {b === 'classic' ? 'Classic' : b === 'felt' ? 'Green felt' : 'Midnight'}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>Your checkers</legend>
        <div className="seg">
          <button type="button" aria-pressed={prefs.lightIsWhite} onClick={() => set('lightIsWhite', true)}>Light</button>
          <button type="button" aria-pressed={!prefs.lightIsWhite} onClick={() => set('lightIsWhite', false)}>Dark</button>
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>Your home board</legend>
        <div className="seg">
          <button type="button" aria-pressed={!prefs.homeLeft} onClick={() => set('homeLeft', false)}>Bottom right</button>
          <button type="button" aria-pressed={prefs.homeLeft} onClick={() => set('homeLeft', true)}>Bottom left</button>
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>Play</legend>
        <label className="toggle">
          <input type="checkbox" checked={prefs.confirmTurn} onChange={(e) => set('confirmTurn', e.target.checked)} />
          <span>Confirm each turn <small>(tap Done or the dice, so you can undo first)</small></span>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={prefs.showPips} onChange={(e) => set('showPips', e.target.checked)} />
          <span>Show pip counts</span>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={prefs.showNumbers} onChange={(e) => set('showNumbers', e.target.checked)} />
          <span>Show point numbers</span>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={prefs.fast} onChange={(e) => set('fast', e.target.checked)} />
          <span>Faster computer moves</span>
        </label>
      </fieldset>
    </Dialog>
  );
}
