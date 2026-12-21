import { defaultSettings, type GameState, type Settings } from './engine/game.ts';
import { isValidPosition } from './engine/position.ts';

export interface Prefs {
  theme: 'system' | 'light' | 'dark';
  board: 'classic' | 'felt' | 'midnight';
  homeLeft: boolean;
  /** True when your (White's) checkers are drawn light. */
  lightIsWhite: boolean;
  showPips: boolean;
  showNumbers: boolean;
  /** Ask for a tap on Done (or the dice) before the turn passes. */
  confirmTurn: boolean;
  fast: boolean;
}

export const defaultPrefs: Prefs = {
  theme: 'system',
  board: 'classic',
  homeLeft: false,
  lightIsWhite: true,
  showPips: true,
  showNumbers: true,
  confirmTurn: true,
  fast: false,
};

const KEYS = {
  game: 'backgammon.game.v1',
  settings: 'backgammon.settings.v1',
  prefs: 'backgammon.prefs.v1',
  seenRules: 'backgammon.seenRules',
};

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked (private windows); the game still works.
  }
}

export const loadPrefs = (): Prefs => ({ ...defaultPrefs, ...(read<Partial<Prefs>>(KEYS.prefs) ?? {}) });
export const savePrefs = (p: Prefs) => write(KEYS.prefs, p);

export const loadSettings = (): Settings => ({ ...defaultSettings, ...(read<Partial<Settings>>(KEYS.settings) ?? {}) });
export const saveSettings = (s: Settings) => write(KEYS.settings, s);

export const hasSeenRules = (): boolean => read<number>(KEYS.seenRules) === 1;
export const markRulesSeen = () => write(KEYS.seenRules, 1);

/** The saved game, if it looks sound. */
export function loadGame(): GameState | null {
  const g = read<GameState>(KEYS.game);
  if (!g || !g.position || !isValidPosition(g.position) || !g.settings || !Array.isArray(g.log)) return null;
  return { ...g, settings: { ...defaultSettings, ...g.settings } };
}

export const saveGame = (g: GameState) => write(KEYS.game, g);
