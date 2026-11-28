/**
 * "I'm in" on Matches: which matches each person is in for (counts only, never who) and the dice once everyone's
 * in for two or more. A Yep is I'm in: when the last Yep makes a match, the server puts everyone in on it, and a
 * tap on a match steps you out (`set_in` false) or back in. Read straight from the room (contract 3 with
 * matchesIn): `shared.ins` counts every current match, `own.ins` lists yours. Taps never decide: once everyone's
 * in for one title, Watch (`confirm_in`) starts the room's offer check (Tonight); for two or more, Pick one of N
 * (`confirm_in`) opens `shared.tiebreak`, which the server settles at once by the dice. Pure, so it is unit tested.
 */
import type { OwnPrivateSnapshot, SharedRoomSnapshot } from '@goodwatch/yepwatch-contracts/proposal';

export interface InRow {
  /** Candidate id. */
  id: string;
  /** People in for it, you included (counts only). */
  count: number;
  /** You're in for it. */
  mine: boolean;
}

/** Every match's "I'm in" state, in the matches' order. A match the room doesn't count yet has nobody in. */
export function inRows(matchIds: readonly string[], ins: SharedRoomSnapshot['ins'], own: OwnPrivateSnapshot['ins']): InRow[] {
  const counts = new Map((ins ?? []).map((c) => [c.candidateId, c.count]));
  const mine = new Set(own?.candidateIds ?? []);
  return matchIds.map((id) => ({ id, count: Math.max(counts.get(id) ?? 0, mine.has(id) ? 1 : 0), mine: mine.has(id) }));
}

/** Titles everyone's in for, in the matches' order. */
export const everyoneIn = (rows: readonly InRow[], required: number) => (required > 0 ? rows.filter((r) => r.count >= required).map((r) => r.id) : []);

/**
 * The Matches line while no title has everyone in, counts only: how many stepped out of the one match, or that
 * someone stepped out of each. Empty with no matches or once everyone's in on one.
 */
export function steppedOutLine(rows: readonly InRow[], required: number) {
  if (!rows.length || everyoneIn(rows, required).length) return '';
  if (rows.length === 1) return `${Math.max(1, required - rows[0].count)} of ${required} stepped out · Keep swiping for more`;
  return 'Someone stepped out of each · Keep swiping for more';
}

// ——— Tiebreak: everyone's in for two or more ———

export interface TieOutcome {
  /** The title the dice picked. */
  winner: string;
  /** The dice rolled among `among` (always, with two or more titles). */
  spun: boolean;
  /** The titles the dice chose among. */
  among: string[];
}

export interface TiebreakView {
  /** Bumps whenever the tied set changes. */
  version: number;
  /** The titles everyone's in for, in the matches' order. */
  candidateIds: string[];
  /** The dice's pick (the server settles it as the tiebreak opens). */
  outcome: TieOutcome | null;
}

/** The room's open tiebreak as Matches shows it, or null. */
export function tiebreakView(shared: Pick<SharedRoomSnapshot, 'tiebreak'>): TiebreakView | null {
  const t = shared.tiebreak;
  if (!t) return null;
  return {
    version: t.version,
    candidateIds: [...t.candidateIds],
    outcome: t.outcome ? { winner: t.outcome.candidateId, spun: t.outcome.spun, among: [...t.outcome.among] } : null,
  };
}

/** Spin steps in ms: fast, then slowing to a stop. */
export const SPIN_STEPS = [70, 70, 75, 80, 90, 100, 115, 135, 160, 195, 240, 300] as const;

/** The titles the spin lights, one per step, ending on `winner` (so it lands there on every phone). */
export function spinPath(among: readonly string[], winner: string, steps = SPIN_STEPS.length) {
  const end = Math.max(0, among.indexOf(winner));
  const n = among.length;
  return Array.from({ length: steps }, (_, i) => among[(((end - (steps - 1 - i)) % n) + n) % n]);
}
