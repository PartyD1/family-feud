# Survey Showdown

A television-style survey game show for an Indian-American community gathering. One host runs the show from a private panel on a laptop; everyone else watches the big screen. No phones, accounts, internet or server needed once it is installed.

## Start the show

You need [Node.js](https://nodejs.org) 22 or newer. Run one of these commands at a time from this folder. Both use `http://127.0.0.1:5173` so the saved game and TV stay in the same browser session.

```bash
npm install
npm start
```

`npm start` builds the current code and serves the show. `npm run dev` serves source files with live updates while editing. Your browser opens the host panel. Stop one command with **Ctrl+C** before starting the other; the second command will report that port 5173 is in use.

1. Connect the laptop to the TV as an **extended** display, not mirrored, or the room will see the answers.
2. Click **Open Audience Display** from the host panel, drag that window to the TV, and double-click it to go fullscreen. Keep both windows in the same browser at `127.0.0.1:5173`; a tab opened under `localhost` or another browser will not sync. If nothing opens, allow pop-ups for the page.
3. Type in the team and player names, or keep the defaults. You can also edit a team name during the show from its score panel.
4. Click **Start the show** and press **N** to move forward. The host panel always says what to do next. Its small audience preview mirrors the TV, even when you cannot see the large screen.

Sound plays from the host window, so set the laptop's audio output to the TV. Use Chrome or Edge, and keep both windows in the same browser and profile.

The opening uses your `intro-family-feud.mp3` file. Your `family-feud-round-win.mp3` file plays when round points are awarded and is reused for the main-game and finale victories. The correct-answer ding, wrong-answer buzzer, and Lightning Finale answer-reveal cue come from the [YES Ding](https://www.myinstants.com/en/instant/family-feud-yes-ding-24818/), [Wrong Answer Buzzer](https://www.myinstants.com/en/instant/family-feud-wrong-answer-buzzer-69882/), and [YOU SAID](https://www.myinstants.com/en/instant/family-feud-you-said-97299/) pages you selected. The separate face-off cue plays when the question appears. **Change of control** is ready for your Fast Money theme file. In **Sound settings**, you can replace any cue with a file from your collection; choices made there stay in that browser.

## How a round works

| Step | Host does |
| --- | --- |
| Face-off | **N** shows the question. Read it aloud, then **A** or **B** for whoever buzzed first. |
| Their answer | Type it and press Enter, or press **1** to **8**. **X** if it isn't on the board. |
| Play or pass | Click the team's choice. |
| Play | Keep revealing or marking wrong. Points build in the bank. |
| Three strikes | **S** announces the steal. One answer: reveal it or press **X**. |
| Round over | **R** shows the leftovers, **N** moves on. |

Six rounds run by default (three single, two double, one triple), then the Lightning Finale: about 50 minutes. Ties go to a sudden-death question.

In the finale, type each answer and press Enter; an empty Enter passes. If the second player repeats the first player's answer, a buzzer sounds and they must give another. Check the matches before revealing, since you can correct any of them.

### Shortcuts

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| 1–8 | Reveal that answer | U / Y | Undo / redo |
| X | Wrong answer | R | Reveal remaining answers |
| A / B | Team 1 / team 2 | P | Pause the show |
| Space | Start or pause the timer | M | Mute |
| S | Begin the steal | / | Jump to the answer box |
| N | Next | F | TV fullscreen |

Everything except 1–8 can be changed in the host panel. Browsers only allow fullscreen from inside the window itself, so if **F** on the laptop is refused, double-click the TV window.

## If something goes wrong

- **Wrong button:** click **Undo wrong** beside the answer box or press **U**. The same button can cancel a buzz, a reveal, a play/pass choice, or a steal announcement. **Redo** in the top bar restores an action if you undid it by mistake.
- **Closed or refreshed a window:** reopen it. The game, clock and board come back.
- **Bad question:** **Skip question** swaps it out. Skipped questions don't return.
- **Host panel says it's open elsewhere:** only the newest host window is in charge. Click the button to take over.

## Questions

100 questions live in [`src/data/questions.json`](src/data/questions.json): 60% American and everyday life, 20% Indian culture, 10% Bollywood, 10% Indian-American family humor. **The point values are simulated for fun and don't come from a real survey.**

```json
{
  "id": "ev-02",
  "category": "everyday",
  "question": "Name something people forget to pack for vacation.",
  "difficulty": "easy",
  "lightning": true,
  "answers": [{ "text": "Phone charger", "points": 32, "synonyms": ["charger", "charging cable"] }]
}
```

Categories are `everyday`, `america`, `desi`, `bollywood` and `family`. Each question needs 5–8 answers, ranked, totaling 100 points, with at least one synonym each. Run `npm run validate:questions` after editing. You can also export, edit and import a bank from the setup screen; a file with problems is rejected with a list of what to fix.

Questions used in earlier games are held back until fresh ones run out.

## For developers

React, TypeScript, Tailwind CSS and Vite. No backend.

```
src/game/      Pure game logic: state machine, scoring, undo, answer matching, question checks
src/game/view  What the TV may know. Hidden answers are stripped here
src/sync/      BroadcastChannel link, localStorage recovery
src/audio/     Bundled answer cues, original effects, and the host's own files
src/audience/  The TV display, on a fixed 1920×1080 stage scaled to fit
src/host/      Setup and the live control panel
```

Every action goes through one reducer, and `MACHINE` in `src/game/engine.ts` lists which actions each phase accepts. The host sends the TV a filtered view, and the TV bundle doesn't include the question bank.

```bash
npm test                          # game rules and question bank
npx playwright install chromium   # once
npm run test:e2e                  # both windows in a real browser
```
