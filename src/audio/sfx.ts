import type { Cue } from '../game/types';
import { T } from '../timing';
import { deleteFile, getFile, listFiles, putFile } from './idb';

/* Bundled answer cues and original browser cues. The host can replace any cue. */

export const SOUND_LABELS = {
  theme: 'Opening music',
  transition: 'Transition whoosh',
  faceoff: 'Face-off question reveal',
  round: 'Round introduction',
  buzzer: 'Buzz-in',
  correct: 'Correct answer',
  top: 'Number-one answer',
  wrong: 'Wrong answer (X)',
  control: 'Change of control (face-off or pass)',
  steal: 'Steal announcement',
  award: 'Round win / points awarded',
  tick: 'Countdown tick',
  timeup: "Time's up",
  suspense: 'Finale answer reveal (You said)',
  points: 'Finale points / tile reveal',
  duplicate: 'Duplicate answer',
  celebrate: 'Victory celebration',
  lose: 'Finale falls short',
} as const;
export type SoundKey = keyof typeof SOUND_LABELS;
const MUSIC_KEYS: ReadonlySet<SoundKey> = new Set(['theme', 'control', 'award', 'celebrate']);

let ctx: AudioContext | null = null;
let master: GainNode;
let room: ConvolverNode;
let level = 0.8;
const custom = new Map<SoundKey, AudioBuffer>();
const bundled = new Map<SoundKey, AudioBuffer>();
let bundledReady: Promise<void> | null = null;
let musicSource: AudioBufferSourceNode | null = null;

function loadBundledSounds(): Promise<void> {
  if (bundledReady) return bundledReady;
  bundledReady = Promise.all(([
    ['theme', 'intro.mp3'],
    ['control', 'control.mp3'],
    ['award', 'round-win.mp3'],
    ['celebrate', 'round-win.mp3'],
    ['correct', 'correct.mp3'],
    ['top', 'correct.mp3'],
    ['wrong', 'wrong.mp3'],
    ['suspense', 'you-said.mp3'],
  ] as const).map(async ([key, file]) => {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}sounds/${file}`);
      if (!response.ok) return;
      bundled.set(key, await audio().decodeAudioData(await response.arrayBuffer()));
    } catch { /* Fall back to the original cue if a file cannot load. */ }
  })).then(() => undefined);
  return bundledReady;
}

function audio(): AudioContext {
  if (ctx) return ctx;
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = level;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.ratio.value = 8;
  master.connect(limiter).connect(ctx.destination);

  // A short synthetic "studio" reverb.
  const length = Math.floor(ctx.sampleRate * 1.6);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = impulse.getChannelData(c);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  }
  room = ctx.createConvolver();
  room.buffer = impulse;
  const wet = ctx.createGain();
  wet.gain.value = 0.22;
  room.connect(wet).connect(master);
  return ctx;
}

export function setOutput(volume: number) {
  level = volume;
  if (ctx) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.01);
}

/** Browsers keep audio locked until the first click or key press. */
export function unlockAudio() {
  const a = audio();
  if (a.state === 'suspended') void a.resume();
}

/** False until this window has been clicked or typed in. */
export const audioReady = () => ctx?.state === 'running';

interface Tone {
  f: number;
  to?: number;
  at?: number;
  dur: number;
  type?: OscillatorType;
  vol?: number;
  attack?: number;
  cutoff?: number;
}

function tone(t0: number, { f, to, at = 0, dur, type = 'triangle', vol = 0.3, attack = 0.005, cutoff }: Tone) {
  const a = audio();
  const start = t0 + at;
  const osc = a.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f, start);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, start + dur);
  const gain = a.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  let node: AudioNode = osc;
  if (cutoff) {
    const lp = a.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(cutoff, start);
    lp.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff / 4), start + dur);
    node = node.connect(lp);
  }
  node.connect(gain);
  gain.connect(master);
  gain.connect(room);
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

let noiseBuffer: AudioBuffer | null = null;
function noise(t0: number, o: { at?: number; dur: number; from: number; to?: number; q?: number; vol?: number; attack?: number; type?: BiquadFilterType }) {
  const a = audio();
  if (!noiseBuffer) {
    noiseBuffer = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const start = t0 + (o.at ?? 0);
  const src = a.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;
  const filter = a.createBiquadFilter();
  filter.type = o.type ?? 'bandpass';
  filter.Q.value = o.q ?? 1;
  filter.frequency.setValueAtTime(o.from, start);
  if (o.to) filter.frequency.exponentialRampToValueAtTime(o.to, start + o.dur);
  const gain = a.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(o.vol ?? 0.3, start + (o.attack ?? 0.005));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + o.dur);
  src.connect(filter).connect(gain);
  gain.connect(master);
  gain.connect(room);
  src.start(start);
  src.stop(start + o.dur + 0.05);
}

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);
const brass = (t: number, notes: number[], at: number, dur: number, vol = 0.13) =>
  notes.forEach((n) => {
    tone(t, { f: midi(n), at, dur, type: 'sawtooth', vol, attack: 0.02, cutoff: 3400 });
    tone(t, { f: midi(n) * 1.005, at, dur, type: 'sawtooth', vol: vol * 0.7, attack: 0.02, cutoff: 2600 });
  });
const bell = (t: number, n: number, at: number, dur = 0.9, vol = 0.22) => {
  tone(t, { f: midi(n), at, dur, type: 'sine', vol });
  tone(t, { f: midi(n) * 2.01, at, dur: dur * 0.6, type: 'sine', vol: vol * 0.45 });
  tone(t, { f: midi(n) * 3.02, at, dur: dur * 0.3, type: 'sine', vol: vol * 0.2 });
};
/** Two-headed drum: a low thump and a sharp slap. */
const dhol = (t: number, at: number, low = true, vol = 0.5) => {
  if (low) tone(t, { f: 130, to: 46, at, dur: 0.26, type: 'sine', vol });
  else {
    tone(t, { f: 420, to: 240, at, dur: 0.09, type: 'triangle', vol: vol * 0.4 });
    noise(t, { at, dur: 0.07, from: 2600, q: 0.8, vol: vol * 0.45 });
  }
};

const SYNTH: Record<SoundKey, (t: number, soft?: boolean) => void> = {
  theme(t) {
    noise(t, { dur: 1.6, from: 200, to: 5000, vol: 0.18, attack: 1.4 });
    const beat = 60 / 132;
    for (let bar = 0; bar < 4; bar++) {
      const b = 1.5 + bar * 4 * beat;
      [0, 1.5, 2, 3.5].forEach((x) => dhol(t, b + x * beat));
      [0.5, 1, 1.25, 2.5, 3, 3.25].forEach((x) => dhol(t, b + x * beat, false));
    }
    const line: [number, number, number][] = [
      [62, 0, 0.5], [63, 0.5, 0.5], [66, 1, 1], [67, 2, 0.5], [69, 2.5, 1.5],
      [70, 4, 0.5], [69, 4.5, 0.5], [67, 5, 0.5], [66, 5.5, 1], [63, 6.5, 0.5], [62, 7, 1],
      [69, 8, 0.5], [70, 8.5, 0.5], [74, 9, 1.5], [72, 10.5, 0.5], [70, 11, 0.5], [69, 11.5, 0.5],
    ];
    line.forEach(([n, at, d]) => brass(t, [n, n + 12], 1.5 + at * beat, d * beat * 1.1, 0.1));
    brass(t, [50, 57, 62, 66, 69], 1.5 + 12 * beat, 2.6, 0.12);
    bell(t, 86, 1.5 + 12 * beat, 2.4);
    dhol(t, 1.5 + 12 * beat, true, 0.8);
  },
  transition: (t) => noise(t, { dur: 0.7, from: 300, to: 4200, vol: 0.22, attack: 0.35 }),
  faceoff: (t) => SYNTH.transition(t),
  round(t) {
    noise(t, { dur: 0.6, from: 300, to: 5000, vol: 0.2, attack: 0.5 });
    [0.55, 0.75, 0.95].forEach((x) => dhol(t, x));
    brass(t, [50, 57, 62], 0.55, 0.18);
    brass(t, [51, 58, 63], 0.75, 0.18);
    brass(t, [54, 62, 66, 69], 0.95, 1.5);
    bell(t, 86, 0.95, 1.6);
  },
  buzzer(t) {
    tone(t, { f: 660, dur: 0.12, type: 'square', vol: 0.16 });
    tone(t, { f: 990, at: 0.1, dur: 0.35, type: 'square', vol: 0.16 });
  },
  correct(t) {
    noise(t, { dur: 0.25, from: 900, to: 5000, vol: 0.12, attack: 0.15 });
    bell(t, 79, 0.22);
    bell(t, 86, 0.32, 1.1);
  },
  top(t) {
    noise(t, { dur: 0.25, from: 900, to: 5000, vol: 0.12, attack: 0.15 });
    [74, 78, 81, 86, 90].forEach((n, i) => bell(t, n, 0.2 + i * 0.08, 1.2));
  },
  wrong(t) {
    tone(t, { f: 155, dur: 0.75, type: 'sawtooth', vol: 0.32, cutoff: 1400 });
    tone(t, { f: 164, dur: 0.75, type: 'square', vol: 0.18, cutoff: 1100 });
    dhol(t, 0, true, 0.7);
  },
  control(t) {
    [0, 0.16, 0.32].forEach((x) => dhol(t, x));
    brass(t, [57, 62], 0, 0.14);
    brass(t, [58, 63], 0.16, 0.14);
    brass(t, [62, 66, 69], 0.32, 1.1);
  },
  steal(t) {
    tone(t, { f: 70, to: 210, dur: 0.9, type: 'sawtooth', vol: 0.2, attack: 0.6, cutoff: 900 });
    for (let i = 0; i < 10; i++) dhol(t, i * 0.09, i % 2 === 0, 0.2 + i * 0.03);
    brass(t, [51, 57, 63], 0.92, 1.4, 0.15);
    dhol(t, 0.92, true, 0.9);
  },
  award(t) {
    [62, 66, 69, 74].forEach((n, i) => brass(t, [n], i * 0.11, 0.2));
    brass(t, [62, 69, 74, 78], 0.46, 1.4);
    bell(t, 90, 0.46, 1.5);
    dhol(t, 0.46, true, 0.8);
  },
  tick: (t, soft) => {
    tone(t, { f: soft ? 880 : 1320, dur: 0.06, type: 'square', vol: soft ? 0.06 : 0.14 });
  },
  timeup(t) {
    [0, 0.2, 0.4].forEach((x) => tone(t, { f: 392, at: x, dur: 0.16, type: 'square', vol: 0.2, cutoff: 2400 }));
    tone(t, { f: 262, at: 0.6, dur: 0.8, type: 'sawtooth', vol: 0.28, cutoff: 1600 });
  },
  suspense(t) {
    for (let i = 0; i < 16; i++) noise(t, { at: i * 0.05, dur: 0.06, from: 1800, vol: 0.05 + i * 0.008 });
    tone(t, { f: 110, dur: 1, type: 'sine', vol: 0.25, attack: 0.5 });
    dhol(t, 0.82, true, 0.7);
  },
  points(t) {
    bell(t, 81, 0, 0.6, 0.2);
    bell(t, 88, 0.07, 0.8, 0.2);
  },
  duplicate(t) {
    tone(t, { f: 233, dur: 0.18, type: 'square', vol: 0.2, cutoff: 1800 });
    tone(t, { f: 220, at: 0.24, dur: 0.35, type: 'square', vol: 0.2, cutoff: 1600 });
  },
  celebrate(t) {
    SYNTH.award(t);
    const b = 0.227;
    for (let i = 0; i < 24; i++) dhol(t, 1 + i * b, i % 4 === 0 || i % 4 === 3, 0.45);
    [[74, 0], [78, 2], [81, 4], [86, 6], [83, 8], [81, 10], [78, 12], [81, 14], [86, 16]].forEach(([n, x]) =>
      brass(t, [n, n - 12], 1 + x * b, 0.42, 0.1));
    brass(t, [62, 66, 69, 74, 86], 1 + 20 * b, 2.4, 0.11);
    for (let i = 0; i < 14; i++) bell(t, 86 + [0, 4, 7, 12][i % 4], 1 + i * 0.36, 0.7, 0.07);
    noise(t, { at: 0.4, dur: 5.5, from: 2400, q: 0.4, vol: 0.09, attack: 1 });
  },
  lose(t) {
    brass(t, [69, 65], 0, 0.45);
    brass(t, [67, 63], 0.45, 0.45);
    brass(t, [62, 57], 0.9, 1.5);
  },
};

export function stopMusic() {
  if (!musicSource) return;
  try { musicSource.stop(); } catch { /* The source may have already ended. */ }
  musicSource.disconnect();
  musicSource = null;
}

export function play(key: SoundKey, delay = 0, soft = false) {
  if (level === 0 && !ctx) return;
  const a = audio();
  // While audio is locked, scheduled notes would pile up and all sound at once later.
  if (a.state !== 'running') {
    void a.resume();
    if (!navigator.userActivation?.hasBeenActive) return;
  }
  const t = a.currentTime + 0.02 + delay;
  if (MUSIC_KEYS.has(key)) stopMusic();
  const buffer = custom.get(key) ?? bundled.get(key);
  if (!buffer) {
    SYNTH[key](t, soft);
    return;
  }
  const src = a.createBufferSource();
  src.buffer = buffer;
  src.connect(master);
  if (MUSIC_KEYS.has(key)) {
    musicSource = src;
    src.onended = () => { if (musicSource === src) musicSource = null; };
  }
  src.start(t);
}

export const playTick = (urgent: boolean) => play('tick', 0, !urgent);

export function playCue(cue: Cue) {
  switch (cue.type) {
    case 'none': return;
    case 'opening': return play('theme');
    case 'teamIntro': stopMusic(); return play('transition');
    case 'roundIntro': stopMusic(); return play('round');
    case 'faceoffOpen': stopMusic(); return play('faceoff');
    case 'transition': case 'finaleIntro': stopMusic(); return play('transition');
    case 'timerStart': return play('transition');
    case 'buzz': return play('buzzer');
    case 'correct': return play('correct');
    case 'topAnswer': return play('top');
    case 'miss': case 'strike': return play('wrong');
    case 'duplicate': case 'finaleDuplicate': return play('duplicate');
    case 'control':
      play(cue.text === 'miss' ? 'wrong' : cue.n === 0 ? 'top' : 'correct');
      return play('control', T.beat);
    case 'play': return play('transition');
    case 'pass': return play('control');
    case 'stealReady': return play('steal');
    case 'stealWin': case 'clear':
      play('correct');
      return play('award', T.beat);
    case 'stealFail':
      play('wrong');
      return play('award', T.beat);
    case 'revealAll':
      for (let i = 0; i < (cue.n ?? 1); i++) play('points', i * T.tileStep);
      return;
    case 'timeUp': return play('timeup');
    case 'winner': return play('celebrate');
    case 'finaleAnswer': return play('suspense');
    case 'finalePoints': return play('points');
    case 'finaleZero': return play('duplicate');
    case 'finaleWin':
      play('points');
      return play('celebrate', T.finaleBeat);
    case 'finaleLose': return play('lose');
  }
}

/* ---- the host's own files ---- */

export async function loadCustomSounds(): Promise<SoundKey[]> {
  await loadBundledSounds();
  const keys = (await listFiles().catch(() => [])) as SoundKey[];
  await Promise.all(keys.map(async (key) => {
    const file = await getFile(key);
    if (!file) return;
    try {
      custom.set(key, await audio().decodeAudioData(await file.arrayBuffer()));
    } catch {
      custom.delete(key);
    }
  }));
  return [...custom.keys()];
}

export async function setCustomSound(key: SoundKey, file: File): Promise<void> {
  const buffer = await audio().decodeAudioData(await file.arrayBuffer());
  await putFile(key, file);
  custom.set(key, buffer);
}

export async function clearCustomSound(key: SoundKey): Promise<void> {
  await deleteFile(key);
  custom.delete(key);
}
