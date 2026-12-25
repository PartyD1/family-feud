import { RealtimeClient } from '@supabase/realtime-js';
import type { BuzzMessage } from './room';

// Publishable key: safe in the browser. The project only relays messages and stores nothing.
const URL = 'wss://efruzhrnzdmscdavpcck.supabase.co/realtime/v1';
const KEY = 'sb_publishable_5DYVYsnlrLZ5nJNYgxkjPA_0bPbujlw';

export interface Wire {
  /** Dropped silently while offline; both sides repeat themselves. */
  send(message: BuzzMessage): void;
  close(): void;
}

/** Joins a room over the internet, reconnecting for as long as it is open. */
export function openWire(room: string, onMessage: (m: BuzzMessage) => void, onStatus: (online: boolean) => void): Wire {
  let closed = false;
  let online = false;
  let retry: number | undefined;
  let drop = () => {};
  let send = (_: BuzzMessage) => {};

  const connect = () => {
    const client = new RealtimeClient(URL, { params: { apikey: KEY } });
    const channel = client.channel(`buzz:${room}`, { config: { broadcast: { self: false } } });
    let live = true;
    drop = () => {
      live = false;
      void client.removeAllChannels();
      void client.disconnect();
    };
    send = (payload) => { if (online) void channel.send({ type: 'broadcast', event: 'm', payload }); };
    channel
      .on('broadcast', { event: 'm' }, ({ payload }) => { if (live) onMessage(payload as BuzzMessage); })
      .subscribe((status) => {
        if (!live || closed) return;
        online = status === 'SUBSCRIBED';
        onStatus(online);
        if (online) return;
        drop();
        window.clearTimeout(retry);
        retry = window.setTimeout(connect, 1000);
      });
  };
  connect();

  return {
    send: (m) => send(m),
    close: () => {
      closed = true;
      window.clearTimeout(retry);
      drop();
    },
  };
}
