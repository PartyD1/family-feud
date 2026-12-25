export const SHORTCUT_LABELS = {
  wrong: 'Wrong answer (X)',
  teamA: 'Team 1: buzz in / make active',
  teamB: 'Team 2: buzz in / make active',
  timer: 'Start or pause the timer',
  steal: 'Begin the steal attempt',
  next: 'Next step / next round',
  undo: 'Undo last action',
  redo: 'Redo',
  reveal: 'Reveal remaining answers',
  fullscreen: 'Toggle TV fullscreen',
  mute: 'Mute or unmute all sound',
  pause: 'Pause or resume the show',
  search: 'Jump to the answer box',
} as const;

export type ShortcutId = keyof typeof SHORTCUT_LABELS;
export type Shortcuts = Record<ShortcutId, string>;

export const DEFAULT_SHORTCUTS: Shortcuts = {
  wrong: 'x',
  teamA: 'a',
  teamB: 'b',
  timer: ' ',
  steal: 's',
  next: 'n',
  undo: 'u',
  redo: 'y',
  reveal: 'r',
  fullscreen: 'f',
  mute: 'm',
  pause: 'p',
  search: '/',
};

export const keyLabel = (key: string) => (key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key);

/** 1–8 always flip tiles, and these keys belong to the browser or the forms. */
export const isReserved = (key: string) => /^[1-8]$/.test(key) || ['Escape', 'Tab', 'Enter', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(key);

export function shortcutFor(shortcuts: Shortcuts, key: string): ShortcutId | null {
  const k = key.length === 1 ? key.toLowerCase() : key;
  return (Object.keys(shortcuts) as ShortcutId[]).find((id) => shortcuts[id] === k) ?? null;
}
