import { useEffect } from 'react';
import { loadCustomSounds, unlockAudio } from '../audio/sfx';
import { store, useHost } from '../sync/store';
import { Live } from './Live';
import { Setup } from './Setup';

export default function HostApp() {
  const { game, displaced } = useHost();
  useEffect(() => store.start(), []);
  useEffect(() => { document.title = `${game.config.title} (host)`; }, [game.config.title]);
  useEffect(() => {
    void loadCustomSounds();
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', unlockAudio);
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  if (displaced) {
    return (
      <div className="host grid min-h-full place-items-center p-6 text-center">
        <div className="panel max-w-lg p-8">
          <h1 className="mb-2 text-2xl font-bold">The host panel is open in another window</h1>
          <p className="muted mb-5">Only one window can run the show at a time, so this one has stopped.</p>
          <button className="btn btn-gold btn-big" onClick={store.takeOver}>Run the show from here</button>
        </div>
      </div>
    );
  }
  return <div className="host min-h-full">{game.phase === 'setup' ? <Setup /> : <Live />}</div>;
}
