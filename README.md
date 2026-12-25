# Survey Showdown

A television-style survey game show for an Indian-American community gathering. One host runs the show from a private panel on a laptop; everyone else watches the big screen. The host laptop serves both screens over your local network. The optional phone buzzers use the internet.

## Start the show

You need [Node.js](https://nodejs.org) 22 or newer. Run these commands on the **host laptop**:

```bash
npm install
npm start
```

`npm start` builds the show, then asks for a show password in the terminal. It prints a host dashboard address and one or more audience display addresses. Both screens ask for that same password. Keep this terminal open during the game.

1. Open the printed `http://127.0.0.1:5173/` address on the host laptop and unlock the dashboard.
2. Put the second laptop and host laptop on the same Wi-Fi or local network. On the second laptop, open the printed `http://<host-IP>:5173/#tv` address and unlock it. The setup page also shows this link and a **Copy** button. Connect that laptop to the TV and double-click the audience display to go fullscreen.
3. Type in the team and player names, or keep the defaults. You can also edit a team name during the show from its score panel.
4. Click **Start the show** and press **N** to move forward. The host panel always says what to do next. Its small audience preview mirrors the TV, even when you cannot see the large screen.

Click the audience display once to enable sound on the second laptop. Until then, sound plays from the host laptop. Connect the sound-playing laptop to the room's speakers. Phone buzzers still use the internet room code shown under **Phone buzzers**. The shared show password protects both screens on a trusted local network; anyone who knows it can open either screen. The connection uses local HTTP, so use a private Wi-Fi network.

`npm run dev` and `npm run preview` are for editing and checking the site locally. They sync screens within the same browser and use a separate browser-only lock. Use `npm start` for the two-laptop show. Stop one command with **Ctrl+C** before starting another because all three use port 5173.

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

React, TypeScript, Tailwind CSS, Vite and a small Node local server.

```
src/game/      Pure game logic: state machine, scoring, undo, answer matching, question checks
src/game/view  What the TV may know. Hidden answers are stripped here
src/sync/      Local network link for the show; BroadcastChannel and internet room links
src/audio/     Bundled answer cues, original effects, and the host's own files
src/audience/  The TV display, on a fixed 1920×1080 stage scaled to fit
src/host/      Setup and the live control panel
```

Every action goes through one reducer, and `MACHINE` in `src/game/engine.ts` lists which actions each phase accepts. The host sends the TV a filtered view, and the TV bundle doesn't include the question bank.

```bash
npm test                          # game rules and question bank
npx playwright install chromium   # once
npm run test:e2e                  # local development link in a real browser
npm run test:lan                  # password and two-laptop local network link
```
