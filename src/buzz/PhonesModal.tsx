import { useHost } from '../sync/store';
import { Modal } from '../host/ui';
import { joinQr, joinUrl } from './link';

const count = (n: number) => (n === 0 ? 'No phone yet' : n === 1 ? '1 phone ready' : `${n} phones ready`);

export function PhonesButton({ onClick, big = false }: { onClick: () => void; big?: boolean }) {
  const { phones } = useHost();
  const ready = phones[0] > 0 && phones[1] > 0;
  return (
    <button className={`btn btn-quiet ${big ? 'btn-big' : ''}`} onClick={onClick}>
      Phone buzzers <i className={`h-2.5 w-2.5 rounded-full ${ready ? 'bg-go' : 'bg-gold'}`} />
      <span className="sr-only">{ready ? 'both teams connected' : 'waiting for phones'}</span>
    </button>
  );
}

export function PhonesModal({ onClose }: { onClose: () => void }) {
  const { game, room, phones, buzzOnline } = useHost();
  return (
    <Modal title="Phone buzzers" onClose={onClose}>
      <p className="muted mb-4">Scan this with one phone per team, then tap the team’s name. You can still choose who buzzed yourself at any time.</p>
      <div className="flex flex-wrap items-center gap-6">
        <img src={joinQr(room)} alt="QR code to open the buzzer" className="h-56 w-56 rounded-lg bg-white" />
        <div>
          <p className="muted text-sm">Room code</p>
          <p className="font-sign text-6xl font-bold tracking-widest" data-testid="room">{room}</p>
          <ul className="mt-3 space-y-1">
            {([0, 1] as const).map((t) => (
              <li key={t} className="flex items-center gap-2" data-testid={`phones-${t}`}>
                <i className={`h-2.5 w-2.5 rounded-full ${phones[t] ? 'bg-go' : 'bg-gold'}`} />
                <b>{game.config.teams[t].name}</b> {count(phones[t])}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="mt-4 break-all text-sm">{joinUrl(room)}</p>
      {!buzzOnline && <p className="mt-3 text-gold" role="alert">Phone buzzers are offline. Check the internet connection. Choosing who buzzed by hand still works.</p>}
    </Modal>
  );
}
