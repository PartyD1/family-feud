import type { SoundKey } from '../audio/sfx';
import type { Cue } from '../game/types';
import type { AudienceView } from '../game/view';

const CHANNEL = 'parivaar-face-off';
export const VIEW_KEY = 'parivaar.view';

export type Message =
  /** Host → TV: the current audience-safe picture. */
  | { t: 'view'; view: AudienceView }
  /** TV → host: just opened or refreshed, please send the picture. */
  | { t: 'hello' }
  /** TV → host: still here. */
  | { t: 'alive'; fullscreen: boolean; audio?: boolean }
  /** Host → TV: the host is still connected. */
  | { t: 'hostAlive' }
  /** TV → host: a key was pressed while the TV window had focus. */
  | { t: 'key'; key: string }
  /** Host → TV: try to toggle fullscreen. */
  | { t: 'fullscreen' }
  | { t: 'cue'; cue: Cue }
  | { t: 'tick'; urgent: boolean }
  | { t: 'sound'; key: SoundKey }
  | { t: 'volume'; level: number }
  /** Host → other hosts: this window is now in charge. */
  | { t: 'claim'; host: string };

export interface Link {
  send(message: Message): void;
  /** Send only to a TV connected through the local show server. */
  sendNetwork(message: Message): void;
  close(): void;
}

export function openLink(onMessage: (message: Message, network: boolean) => void, onReady?: (network: boolean) => void): Link {
  let closed = false;
  let channel: BroadcastChannel | null = null;
  let events: EventSource | null = null;
  let ready = false;
  let mode: 'pending' | 'local' | 'network' = 'pending';
  const pending: Message[] = [];
  const networkOnly: Message[] = [];
  // This page may be opened over plain HTTP on a private LAN.
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let outbound = Promise.resolve();

  const post = (message: Message) => {
    outbound = outbound.then(async () => {
      const response = await fetch('/api/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, message }),
      });
      if (!response.ok) throw new Error('Show link is unavailable');
    }).catch(() => { if (!closed) pending.push(message); });
  };
  const local = () => {
    if (closed) return;
    mode = 'local';
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (e: MessageEvent<Message>) => onMessage(e.data, false);
    pending.splice(0).forEach((m) => channel?.postMessage(m));
    networkOnly.length = 0;
    onReady?.(false);
  };

  // The show server provides a link between laptops. Vite's local dev/preview
  // servers return HTML here, so they retain the original same-browser link.
  void fetch('/api/transport').then(async (response) => {
    const transportMode = response.headers.get('content-type')?.includes('application/json')
      ? (await response.json() as { mode?: string }).mode : null;
    if (closed) return;
    if (transportMode !== 'network') { local(); return; }
    mode = 'network';
    events = new EventSource(`/api/events?id=${encodeURIComponent(id)}`);
    events.onmessage = (event: MessageEvent<string>) => {
      try {
        const { serverTime, message } = JSON.parse(event.data) as { serverTime: number; message: Message };
        if (message.t !== 'view') { onMessage(message, true); return; }
        // The display laptop may have a different clock. The server runs on the
        // host laptop, so translate host timestamps into the display's clock.
        const offset = Date.now() - serverTime;
        const { view } = message;
        onMessage({ t: 'view', view: {
          ...view,
          timer: { ...view.timer, startedAt: view.timer.startedAt === null ? null : view.timer.startedAt + offset },
          cue: { ...view.cue, at: view.cue.at + offset },
        } }, true);
      } catch { /* Ignore malformed messages. */ }
    };
    events.onopen = () => {
      ready = true;
      pending.splice(0).forEach(post);
      networkOnly.splice(0).forEach(post);
      onReady?.(true);
    };
    events.onerror = () => { ready = false; };
  }).catch(local);

  return {
    send: (message) => {
      if (closed) return;
      if (channel) channel.postMessage(message);
      else if (ready) post(message);
      else pending.push(message);
    },
    sendNetwork: (message) => {
      if (closed || mode === 'local') return;
      if (ready) post(message);
      else networkOnly.push(message);
    },
    close: () => { closed = true; events?.close(); channel?.close(); pending.length = 0; networkOnly.length = 0; },
  };
}
