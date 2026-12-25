import { useEffect, useState } from 'react';
import { SOUND_LABELS, clearCustomSound, loadCustomSounds, setCustomSound, unlockAudio, type SoundKey } from '../audio/sfx';
import { store, useHost } from '../sync/store';
import { DEFAULT_SHORTCUTS, SHORTCUT_LABELS, isReserved, keyLabel, type ShortcutId } from './shortcuts';
import { Key, Modal } from './ui';

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const { prefs } = useHost();
  const [editing, setEditing] = useState<ShortcutId | null>(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') return setEditing(null);
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (isReserved(key)) return setNote(`${keyLabel(key)} is reserved. Pick another key.`);
      const clash = (Object.keys(prefs.shortcuts) as ShortcutId[]).find((id) => id !== editing && prefs.shortcuts[id] === key);
      if (clash) return setNote(`${keyLabel(key)} is already used for “${SHORTCUT_LABELS[clash]}”.`);
      store.setPrefs({ shortcuts: { ...prefs.shortcuts, [editing]: key } });
      setNote('');
      setEditing(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [editing, prefs.shortcuts]);

  return (
    <Modal title="Keyboard shortcuts" onClose={onClose}>
      <p className="muted mb-3">Shortcuts work on this window and on the TV window. They pause while you type in a box; press Esc to leave the box.</p>
      <ul className="divide-y divide-line">
        <li className="flex items-center justify-between py-2"><span>Reveal answer 1 to 8</span><span className="flex gap-1"><Key>1</Key><span>to</span><Key>8</Key></span></li>
        {(Object.keys(SHORTCUT_LABELS) as ShortcutId[]).map((id) => (
          <li key={id} className="flex items-center justify-between gap-3 py-2">
            <span>{SHORTCUT_LABELS[id]}</span>
            <button className="btn btn-quiet min-w-24" onClick={() => { setNote(''); setEditing(id); }} aria-label={`Change the key for ${SHORTCUT_LABELS[id]}`}>
              {editing === id ? 'Press a key' : keyLabel(prefs.shortcuts[id])}
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-gold" role="status">{note}</span>
        <button className="btn btn-quiet" onClick={() => store.setPrefs({ shortcuts: DEFAULT_SHORTCUTS })}>Restore defaults</button>
      </div>
    </Modal>
  );
}

export function SoundModal({ onClose }: { onClose: () => void }) {
  const { prefs, tvSound } = useHost();
  const [own, setOwn] = useState<Set<SoundKey>>(new Set());
  const [error, setError] = useState('');
  useEffect(() => { void loadCustomSounds().then((k) => setOwn(new Set(k))); }, []);

  const upload = async (key: SoundKey, file?: File) => {
    if (!file) return;
    try {
      await setCustomSound(key, file);
      setOwn((s) => new Set(s).add(key));
      setError('');
    } catch {
      setError(`“${file.name}” couldn't be read as audio. Try an MP3 or WAV file.`);
    }
  };

  return (
    <Modal title="Sound" onClose={onClose}>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <button className={`btn ${prefs.muted ? 'btn-stop' : 'btn-quiet'}`} onClick={() => store.setPrefs({ muted: !prefs.muted })}>{prefs.muted ? 'Muted' : 'Mute all'}</button>
        <label className="flex flex-1 items-center gap-3">Volume
          <input type="range" min={0} max={1} step={0.05} className="flex-1 accent-gold" value={prefs.volume} onChange={(e) => store.setPrefs({ volume: Number(e.target.value) })} />
        </label>
      </div>
      <p className="muted mb-3">{tvSound ? 'Sound is playing from the TV laptop. Your own files only play on the computer you added them on.' : "Sound plays from this window, so send this computer's audio to the TV. If the audience display is open on another laptop, sound moves there."} The supplied intro plays at the opening and the Round Win clip plays at round payouts and show victories. Change of control still uses the built-in cue until you add that recording. Replace any cue with your own file; your choices stay in this browser.</p>
      {error && <p className="mb-3 text-gold" role="alert">{error}</p>}
      <ul className="divide-y divide-line">
        {(Object.keys(SOUND_LABELS) as SoundKey[]).map((key) => (
          <li key={key} className="flex flex-wrap items-center gap-2 py-2">
            <span className="flex-1">{SOUND_LABELS[key]} {own.has(key) && <span className="text-sm text-gold">your file</span>}</span>
            <button className="btn btn-quiet" onClick={() => { unlockAudio(); store.trySound(key); }}>Play</button>
            <label className="btn btn-quiet cursor-pointer">Replace
              <input type="file" accept="audio/*" className="sr-only" onChange={(e) => { void upload(key, e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            {own.has(key) && (
              <button className="btn btn-quiet" onClick={() => void clearCustomSound(key).then(() => setOwn((s) => { const n = new Set(s); n.delete(key); return n; }))}>Reset</button>
            )}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
