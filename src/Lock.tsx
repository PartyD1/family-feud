import { useEffect, useState, type ReactNode } from 'react';
import { load, save } from './sync/storage';

// SHA-256 of the password. This keeps guests out of the host screens; it is not real security.
const PASSWORD_HASH = '1a96678761d6a58449ba36c880c9bb56ae11437642ddb2b48052f7255aaddf1b';
const KEY = 'parivaar.unlocked';

async function hash(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text.trim().toLowerCase()));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Asks once per browser, then remembers. */
export function Lock({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(() => load<string>(KEY) === PASSWORD_HASH);
  const [checking, setChecking] = useState(true);
  const [text, setText] = useState('');
  const [wrong, setWrong] = useState(false);
  useEffect(() => {
    // npm start checks the password before serving any app files. The old
    // browser-only gate remains for development and externally hosted copies.
    void fetch('/api/transport').then(async (response) => {
      if (response.headers.get('content-type')?.includes('application/json')) {
        const info = await response.json() as { mode?: string };
        if (info.mode === 'network') setOpen(true);
      }
    }).catch(() => {}).finally(() => setChecking(false));
  }, []);
  if (checking) return null;
  if (open) return children;
  return (
    <form className="grid min-h-full place-content-center gap-4 p-6 text-center" onSubmit={async (e) => {
      e.preventDefault();
      const h = await hash(text);
      if (h !== PASSWORD_HASH) return setWrong(true);
      save(KEY, h);
      setOpen(true);
    }}>
      <h1 className="text-3xl font-bold">Host password</h1>
      <input type="password" autoFocus aria-label="Password" className="rounded-lg bg-deck px-4 py-3 text-center text-xl text-cream" value={text} onChange={(e) => { setText(e.target.value); setWrong(false); }} />
      <button className="rounded-lg bg-gold px-4 py-3 text-lg font-bold text-night">Unlock</button>
      <p className="min-h-6 text-gold" role="alert">{wrong && 'That’s not it. Try again.'}</p>
      <a className="text-sky underline" href="#buzz" onClick={() => window.setTimeout(() => window.location.reload())}>Playing on a phone? Go to the buzzer</a>
    </form>
  );
}
