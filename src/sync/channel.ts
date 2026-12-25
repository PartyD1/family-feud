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
  | { t: 'alive'; fullscreen: boolean; /** A display on another computer is able to play sound. */ audio?: boolean }
  /** Host → TV: the host is still connected. */
  | { t: 'hostAlive' }
  /** TV → host: a key was pressed while the TV window had focus. */
  | { t: 'key'; key: string }
  /** Host → TV: try to toggle fullscreen. */
  | { t: 'fullscreen' }
  /** Host → TV on another computer: play this there. */
  | { t: 'cue'; cue: Cue }
  | { t: 'tick'; urgent: boolean }
  | { t: 'sound'; key: SoundKey }
  | { t: 'volume'; level: number }
  /** Host → other hosts: this window is now in charge. */
  | { t: 'claim'; host: string };

export interface Link {
  send(message: Message): void;
  close(): void;
}

export function openLink(onMessage: (message: Message) => void): Link {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (e: MessageEvent<Message>) => onMessage(e.data);
  return { send: (m) => channel.postMessage(m), close: () => channel.close() };
}
