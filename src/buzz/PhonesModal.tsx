import { useEffect, useState } from 'react';
import { store, useHost } from '../sync/store';
import { Modal } from '../host/ui';
import { joinQr, joinUrl, tvUrl } from './link';

export function PhonesButton({ onClick, big = false }: { onClick: () => void; big?: boolean }) {
  const { phones } = useHost();
  const ready = phones[0] && phones[1];
  return (
    <button className={`btn btn-quiet ${big ? 'btn-big' : ''}`} onClick={onClick}>
      Phone buzzers <i className={`h-2.5 w-2.5 rounded-full ${ready ? 'bg-go' : 'bg-gold'}`} />
      <span className="sr-only">{ready ? 'both teams connected' : 'waiting for phones'}</span>
    </button>
  );
}

export function PhonesModal({ onClose }: { onClose: () => void }) {
  const { game, room, phones, buzzOnline } = useHost();
  const [localTv, setLocalTv] = useState<string | null>(null);
  useEffect(() => {
    void fetch('/api/info').then(async (response) => {
      if (!response.headers.get('content-type')?.includes('application/json')) return;
      const info = await response.json() as { tvUrls?: string[] };
      setLocalTv(info.tvUrls?.[0] ?? null);
    }).catch(() => {});
  }, []);
  return (
    <Modal title="Phone buzzers" onClose={onClose}>
      <p className="muted mb-4">Scan this with one phone per team, then tap the team’s name. Each team can only have one. You can still choose who buzzed yourself at any time.</p>
      <div className="flex flex-wrap items-center gap-6">
        <img src={joinQr(room)} alt="QR code to open the buzzer" className="h-56 w-56 rounded-lg bg-white" />
        <div>
          <p className="muted text-sm">Room code</p>
          <p className="font-sign text-6xl font-bold tracking-widest" data-testid="room">{room}</p>
          <ul className="mt-3 space-y-1">
            {([0, 1] as const).map((t) => (
              <li key={t} className="flex items-center gap-2" data-testid={`phones-${t}`}>
                <i className={`h-2.5 w-2.5 rounded-full ${phones[t] ? 'bg-go' : 'bg-gold'}`} />
                <b>{game.config.teams[t].name}</b> {phones[t] ? 'Phone ready' : 'No phone yet'}
                {phones[t] && <button className="btn btn-quiet min-h-8 px-2 py-0 text-sm" aria-label={`Remove phone for ${game.config.teams[t].name}`} onClick={() => store.removePhone(t)}>Remove</button>}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="mt-4 break-all text-sm">{joinUrl(room)}</p>
      <h3 className="mt-5 text-lg font-bold">Audience display on another laptop</h3>
      <p className="muted">Open this address there and enter the show password. Sound plays from that laptop after you click the display.</p>
      <p className="mt-1 break-all text-sm" data-testid="tv-url">{localTv ?? tvUrl(room)}</p>
      {!buzzOnline && <p className="mt-3 text-gold" role="alert">Phone buzzers are offline. Check the internet connection. Choosing who buzzed by hand still works.</p>}
    </Modal>
  );
}
