import type { GameState, Question, TeamId } from '../game/types';
import { hiddenCount, other } from '../game/engine';
import { captain, currentPlayer, playerName } from '../game/view';

export interface Prompt {
  /** What is happening, in a few words. */
  title: string;
  /** What the host should do or say next. */
  say: string;
  /** Label for the Next button; omitted when something else must happen first. */
  next?: string;
}

/** The running order: tells the host exactly what to do at every point of the show. */
export function prompt(state: GameState, question: Question | null): Prompt {
  const team = (t: TeamId) => state.config.teams[t].name;
  const r = state.round;
  const f = state.finale;
  switch (state.phase) {
    case 'setup': return { title: 'Setup', say: '' };
    case 'standby': return { title: 'Standing by', say: 'The TV shows the title card. Start when everyone is seated.', next: 'Play the opening' };
    case 'opening': return { title: 'Opening sequence', say: `Welcome everyone to ${state.config.title}!`, next: `Introduce ${team(0)}` };
    case 'teams': return state.teamIntro === 0
      ? { title: `Introducing ${team(0)}`, say: 'Call each player up by name.', next: `Introduce ${team(1)}` }
      : { title: `Introducing ${team(1)}`, say: 'Call each player up by name.', next: 'Start round 1' };
    case 'roundIntro': return {
      title: r!.kind === 'tiebreaker' ? 'Sudden-death tiebreaker' : `Round ${r!.index + 1}: ${r!.cfg.name}`,
      say: r!.kind === 'tiebreaker' ? 'Only the number-one answer counts. Whoever gives it wins the game.' : 'Announce the round and call up the face-off players.',
      next: 'Show the question and start the face-off',
    };
    case 'faceoff': {
      const fo = r!.faceoff;
      const names = ([0, 1] as const).map((t) => playerName(state, t, fo.reps[t])).join(' and ');
      if (fo.step === 'ready') return { title: `${names}, face to face`, say: 'Hands ready. The question stays off the TV until you show it.', next: 'Show the question' };
      if (fo.step === 'open') return {
        title: fo.misses ? `Both missed. Now ${names}` : 'Read the question aloud',
        say: `“${question?.question ?? ''}” Then register who buzzed first.`,
      };
      const up = currentPlayer(state)!;
      const target = r!.kind === 'tiebreaker' ? 'Only the top answer counts.'
        : fo.step === 'second' && fo.first?.rank != null ? `They need better than number ${fo.first.rank + 1}.` : 'Reveal the answer, or mark it wrong.';
      return { title: `${up.name} answers for ${team(up.team)}`, say: target };
    }
    case 'playPass': return { title: `${team(r!.control!)} wins the face-off`, say: 'Ask them: play or pass?' };
    case 'play': {
      const up = currentPlayer(state)!;
      return { title: `${up.name} is up for ${team(up.team)}`, say: `Repeat the question, then reveal or mark wrong. ${3 - r!.strikes} ${r!.strikes === 2 ? 'strike' : 'strikes'} left.` };
    }
    case 'steal': {
      const thief = other(r!.control!);
      return r!.stealAnnounced
        ? { title: `${captain(state, thief)} answers for ${team(thief)}`, say: 'One answer only. Reveal it if it’s on the board, or mark it wrong.' }
        : { title: 'Three strikes!', say: `${team(thief)} gets one chance to steal.`, next: 'Announce the steal' };
    }
    case 'roundEnd': {
      const hidden = r!.kind === 'standard' && hiddenCount(r!) > 0;
      const res = r!.result!;
      return {
        title: res.winner === null ? 'Round ended with no points' : `${team(res.winner)} wins ${res.points} points`,
        say: hidden ? 'Show the answers nobody found.' : 'Read out the scores, then carry on.',
        next: hidden ? 'Reveal the rest' : 'Continue',
      };
    }
    case 'winner': return { title: `${team(state.winner!)} wins!`, say: state.config.finaleEnabled ? 'Ask them to choose two players for the Lightning Finale.' : 'Take a bow.', next: state.config.finaleEnabled ? 'Go to the Lightning Finale' : 'Finish the show' };
    case 'finale': {
      const name = playerName(state, f!.team, f!.players[f!.leg]);
      const partner = playerName(state, f!.team, f!.players[1]);
      switch (f!.step) {
        case 'pick': return { title: 'Choose two finalists', say: `Then send ${partner} out of the room, where they can’t see or hear.`, next: 'Players are set' };
        case 'ready': return { title: `${name} is ready`, say: f!.leg === 0 ? `${state.config.finaleTimers[0]} seconds, five questions. The clock starts at once.` : `Bring ${name} back in. The TV has covered the first answers.`, next: 'Start the clock' };
        case 'run': return { title: `${name} is on the clock`, say: 'Read each question, type the answer, press Enter. An empty Enter passes.' };
        case 'review': return { title: 'Check the matches', say: 'Fix any answer that was matched to the wrong tile before revealing.', next: 'Start the reveals' };
        case 'reveal': {
          const i = f!.shown[f!.leg].findIndex((s) => s < 2);
          if (i === -1) return f!.leg === 0
            ? { title: `${name} is done`, say: `Bring ${partner} back once the TV has covered the answers.`, next: `Get ${partner} ready` }
            : { title: 'All answers revealed', say: 'Give them the final result.', next: 'Show the result' };
          return f!.shown[f!.leg][i] === 0
            ? { title: `Answer ${i + 1} of ${f!.questionIds.length}`, say: `“${name} said…”`, next: 'Reveal the answer' }
            : { title: `Answer ${i + 1} of ${f!.questionIds.length}`, say: 'Hold for the drama.', next: 'Reveal the points' };
        }
        case 'result': return f!.won
          ? { title: 'They won the finale!', say: 'Let the room celebrate.', next: 'Finish the show' }
          : { title: 'Just short', say: 'Show the top answers if people are curious.', next: 'Finish the show' };
      }
    }
    // eslint-disable-next-line no-fallthrough
    case 'end': return state.winner === null && !f
      ? { title: 'The game ends tied', say: 'No unused question remains for a tiebreaker. Play again or add more questions to the bank.' }
      : { title: 'That’s the show', say: 'Play again with the same teams, or go back to setup to change them.' };
  }
}
