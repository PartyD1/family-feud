import type { TeamId } from '../game/types';

/** A phone that has been silent this long gives up its place. */
export const SEAT_MS = 8000;
const TEAMS = [0, 1] as const;

/** One phone per team. The first to ask keeps the place until it leaves, goes quiet, or is removed by the host. */
export class Seats {
  private seats: [{ phone: string; at: number } | null, { phone: string; at: number } | null] = [null, null];
  /** Phones the host removed, until they have noticed. */
  private removed = new Set<string>();

  /** A phone checked in, asking for (or already holding) this team. */
  ping(phone: string, team: TeamId | null, now: number) {
    for (const t of TEAMS) if (t !== team && this.seats[t]?.phone === phone) this.seats[t] = null;
    if (team === null) this.removed.delete(phone);
    else if (!this.removed.has(phone) && [null, phone].includes(this.holder(team, now))) this.seats[team] = { phone, at: now };
  }

  remove(team: TeamId) {
    const seat = this.seats[team];
    if (seat) this.removed.add(seat.phone);
    this.seats[team] = null;
  }

  holder(team: TeamId, now: number): string | null {
    const seat = this.seats[team];
    return seat && now - seat.at < SEAT_MS ? seat.phone : null;
  }

  holders = (now: number): [string | null, string | null] => [this.holder(0, now), this.holder(1, now)];
  removedList = () => [...this.removed];
}
