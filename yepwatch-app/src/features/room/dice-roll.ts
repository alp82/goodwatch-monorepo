/**
 * The dice on every phone. When someone taps Pick one of N, the server settles the tiebreak at once: its outcome
 * names tonight's title, and every phone that saw the round being chosen plays the roll leading up to it (the
 * posters taking turns, the landing on that title, then Tonight). A phone with a finger on its card waits until the
 * finger lifts, and its deck stays put meanwhile. The rules are pure, so they are unit tested; the session store
 * remembers which rounds this device saw being chosen, which rolls it has played, and whether a finger is down.
 */
import { useSyncExternalStore } from 'react';
import type { TiebreakView } from './matches-in';

/** How long after the decision a roll still plays (a phone coming back later goes straight to Tonight). */
export const ROLL_FRESH_MS = 10 * 60_000;

export interface DiceRoll {
  /** One roll: room, round and tiebreak. */
  key: string;
  /** The round it belongs to: room and round. */
  round: string;
  /** The titles everyone's in on, in the matches' order. */
  candidateIds: string[];
  /** The server's pick: every phone lands here. */
  winner: string;
}

interface RollView {
  roomId: string;
  generation: number;
  phase: string;
  tiebreak: TiebreakView | null;
}

export const roundOf = (view: Pick<RollView, 'roomId' | 'generation'>) => `${view.roomId}:${view.generation}`;

/** The room's dice roll, once the server has settled one among two or more titles; otherwise null. */
export function diceRoll(view: RollView): DiceRoll | null {
  const t = view.tiebreak;
  if (view.phase === 'setup' || !t?.outcome || t.candidateIds.length < 2 || !t.candidateIds.includes(t.outcome.winner)) return null;
  return { key: `${roundOf(view)}:${t.version}`, round: roundOf(view), candidateIds: [...t.candidateIds], winner: t.outcome.winner };
}

/**
 * Whether this phone plays `roll`: it saw the round being chosen (a phone opening a decided room later doesn't),
 * hasn't played it yet, and a decided round is still fresh.
 */
export function playsRoll(roll: DiceRoll, { sawChoosing, played, phase, decidedAt, now }: { sawChoosing: boolean; played: boolean; phase: string; decidedAt: number | null; now: number }) {
  if (!sawChoosing || played) return false;
  return phase !== 'decided' || decidedAt === null || now - decidedAt < ROLL_FRESH_MS;
}

/** The deck stays in front of a decided room while a finger is on its card and the roll is still to come. */
export const holdsDeck = (view: RollView, state: DiceState) => {
  const roll = diceRoll(view);
  return view.phase === 'decided' && state.finger && roll !== null && state.choosing.has(roll.round) && !state.played.has(roll.key);
};

export interface DiceState {
  /** Rounds this device saw being chosen. */
  choosing: ReadonlySet<string>;
  /** Rolls this device has played. */
  played: ReadonlySet<string>;
  /** A finger is on the voting card. */
  finger: boolean;
}

let state: DiceState = { choosing: new Set(), played: new Set(), finger: false };
const listeners = new Set<() => void>();
const set = (next: DiceState) => { state = next; listeners.forEach((l) => l()); };

export const diceStore = {
  get: () => state,
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
  sawChoosing: (round: string) => { if (!state.choosing.has(round)) set({ ...state, choosing: new Set(state.choosing).add(round) }); },
  played: (key: string) => { if (!state.played.has(key)) set({ ...state, played: new Set(state.played).add(key) }); },
  finger: (down: boolean) => { if (state.finger !== down) set({ ...state, finger: down }); },
  /** Tests only. */
  reset: () => set({ choosing: new Set(), played: new Set(), finger: false }),
};

export const useDiceState = () => useSyncExternalStore(diceStore.subscribe, diceStore.get, diceStore.get);
