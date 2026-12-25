/** Seconds shared by the graphics and the sound effects so they land together. */
export const T = {
  /** Gap between a tile flipping (or an X) and the announcement that follows it. */
  beat: 1.25,
  /** Gap between tiles when the rest of the board is revealed. */
  tileStep: 0.5,
  /** Finale: pause between the points landing and the win being declared. */
  finaleBeat: 1.4,
  /** A cue older than this is history, e.g. after a refresh, and is not replayed. */
  staleCueMs: 1500,
};
