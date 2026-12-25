import { RealtimeClient } from '@supabase/realtime-js';

// Publishable key: safe in the browser. The project only relays messages and stores nothing.
const URL = 'wss://efruzhrnzdmscdavpcck.supabase.co/realtime/v1';
const KEY = 'sb_publishable_5DYVYsnlrLZ5nJNYgxkjPA_0bPbujlw';

export interface Wire<M> {
  /** Dropped silently while offline; both sides repeat themselves. */
  send(message: M): void;
  close(): void;
}

/** Joins a topic over the internet, reconnecting for as long as it is open. */
export function openWire<M extends object>(topic: string, onMessage: (m: M) => void, onStatus: (online: boolean) => void): Wire<M> {
  let closed = false;
  let online = false;
  let retry: number | undefined;
  let drop = () => {};
  let send = (_: M) => {};

  const connect = () => {
    const client = new RealtimeClient(URL, { params: { apikey: KEY } });
    const channel = client.channel(topic, { config: { broadcast: { self: false } } });
    let live = true;
    drop = () => {
      live = false;
      void client.removeAllChannels();
      void client.disconnect();
    };
    send = (payload) => { if (online) void channel.send({ type: 'broadcast', event: 'm', payload }); };
    channel
      .on('broadcast', { event: 'm' }, ({ payload }) => { if (live) onMessage(payload as M); })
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
