import type { AudienceView } from '../game/view';
import { openWire } from '../buzz/wire';
import type { Link, Message } from './channel';

/** What travels between a host and a display on another computer. `now` is the host's clock. */
export type TvMessage = { m: Message; now?: number };
export const tvTopic = (room: string) => `tv:${room}`;

/** Two laptops rarely agree on the time, so host times are moved onto this one's clock. */
export function shiftView(view: AudienceView, offset: number): AudienceView {
  const { cue, timer } = view;
  return {
    ...view,
    cue: { ...cue, at: cue.at + offset },
    timer: { ...timer, startedAt: timer.startedAt === null ? null : timer.startedAt + offset },
  };
}

/** The display's link to a host on another computer. Same shape as the same-browser link. */
export function openRemoteLink(room: string, onMessage: (m: Message) => void): Link {
  let offset = Infinity;
  let last = '';
  let heard = Date.now();
  const connect = () => openWire<TvMessage>(tvTopic(room), ({ m, now }) => {
    if (now === undefined) return;
    heard = Date.now();
    // The quickest delivery gives the truest difference between the clocks.
    offset = Math.min(offset, Date.now() - now);
    if (m.t !== 'view') return onMessage(m);
    const raw = JSON.stringify(m.view);
    if (raw === last) return onMessage({ t: 'hostAlive' });
    last = raw;
    onMessage({ t: 'view', view: shiftView(m.view, offset) });
  }, (online) => { if (online) wire.send({ m: { t: 'hello' } }); });
  let wire = connect();
  const watch = window.setInterval(() => {
    if (Date.now() - heard < 12000) return;
    heard = Date.now();
    wire.close();
    wire = connect();
  }, 1000);
  return {
    send: (m) => wire.send({ m }),
    sendNetwork: () => {},
    close: () => { window.clearInterval(watch); wire.close(); },
  };
}
