import { useEffect, useRef, useState, type ReactNode } from 'react';

export function Key({ children }: { children: string }) {
  return <kbd className="key font-ui">{children}</kbd>;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="text-2xl font-bold">{title}</h2>
        <button className="btn btn-quiet" onClick={() => ref.current?.close()}>Close</button>
      </div>
      {children}
    </dialog>
  );
}

export interface Ask {
  title: string;
  body: string;
  confirm: string;
  run: () => void;
}

export function Confirm({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  return (
    <Modal title={ask.title} onClose={onClose}>
      <p className="mb-5 text-lg">{ask.body}</p>
      <div className="flex justify-end gap-3">
        <button className="btn btn-quiet" onClick={onClose}>Cancel</button>
        <button className="btn btn-stop" onClick={() => { ask.run(); onClose(); }}>{ask.confirm}</button>
      </div>
    </Modal>
  );
}

export function NumberField({ label, value, min, max, step = 1, suffix, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; suffix?: string; onChange: (n: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Number(text);
    const safe = text.trim() === '' || !Number.isFinite(n) ? value : Math.min(max, Math.max(min, Math.round(n)));
    setText(String(safe));
    if (safe !== value) onChange(safe);
  };
  return (
    <label className="block">
      <span className="muted mb-1 block text-sm font-semibold">{label}</span>
      <span className="flex items-center gap-2">
        <input className="field" type="number" inputMode="numeric" min={min} max={max} step={step} value={text}
          onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
        {suffix && <span className="muted text-sm">{suffix}</span>}
      </span>
    </label>
  );
}

export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className="muted mb-1 text-sm font-semibold">{label}</legend>
      <div className="segmented">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>
        ))}
      </div>
    </fieldset>
  );
}

export function openTv(): boolean {
  const url = `${window.location.href.split('#')[0]}#tv`;
  const w = window.open(url, 'parivaar-tv', 'popup,width=1280,height=720');
  w?.focus();
  return !!w;
}

export function OpenTvButton({ online, big = false }: { online: boolean; big?: boolean }) {
  const [blocked, setBlocked] = useState(false);
  const [remoteUrls, setRemoteUrls] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!big) return;
    void fetch('/api/info').then(async (response) => {
      if (!response.headers.get('content-type')?.includes('application/json')) return;
      const info = await response.json() as { tvUrls?: string[] };
      setRemoteUrls(info.tvUrls ?? []);
    }).catch(() => {});
  }, [big]);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button className={`btn ${online ? 'btn-quiet' : 'btn-gold'} ${big ? 'btn-big' : ''}`} onClick={() => setBlocked(!openTv())}>
        {online ? 'TV connected' : 'Open Audience Display'}
        {online && <i className="h-2.5 w-2.5 rounded-full bg-go" />}
      </button>
      {remoteUrls.map((url) => <span key={url} className="muted max-w-[24rem] text-sm">
        Second laptop: <a href={url} className="text-gold underline" target="_blank" rel="noreferrer">{url}</a>{' '}
        <button type="button" className="text-gold underline" onClick={() => { void navigator.clipboard.writeText(url).then(() => setCopied(true)); }}>{copied ? 'Copied' : 'Copy'}</button>
      </span>)}
      {blocked && <span className="text-sm text-gold" role="alert">Your browser blocked the window. Allow pop-ups for this page, then try again.</span>}
    </span>
  );
}
