import test from 'node:test';
import assert from 'node:assert/strict';
import { ROLL_FRESH_MS, diceRoll, diceStore, holdsDeck, playsRoll } from '../src/features/room/dice-roll';

const tiebreak = { version: 4, candidateIds: ['a', 'b', 'c'], outcome: { winner: 'b', spun: true, among: ['a', 'b', 'c'] } };
const view = (over: object = {}) => ({ roomId: 'room', generation: 2, phase: 'choosing', tiebreak, ...over });

test('a roll exists once the server settles two or more titles, and lands on its pick', () => {
  assert.deepEqual(diceRoll(view()), { key: 'room:2:4', round: 'room:2', candidateIds: ['a', 'b', 'c'], winner: 'b' });
  assert.deepEqual(diceRoll(view({ phase: 'decided' }))?.winner, 'b');
  assert.equal(diceRoll(view({ tiebreak: null })), null);
  assert.equal(diceRoll(view({ tiebreak: { ...tiebreak, outcome: null } })), null, 'not settled yet');
  assert.equal(diceRoll(view({ tiebreak: { ...tiebreak, candidateIds: ['b'] } })), null, 'one title has nothing to roll');
  assert.equal(diceRoll(view({ tiebreak: { ...tiebreak, outcome: { ...tiebreak.outcome, winner: 'z' } } })), null, 'a pick outside the titles');
  assert.equal(diceRoll(view({ phase: 'setup' })), null);
});

test('a phone plays the roll once, only if it saw the round being chosen, and only while the decision is fresh', () => {
  const roll = diceRoll(view())!;
  const base = { sawChoosing: true, played: false, phase: 'choosing', decidedAt: null, now: 1_000_000 };
  assert.equal(playsRoll(roll, base), true);
  assert.equal(playsRoll(roll, { ...base, played: true }), false, 'once');
  assert.equal(playsRoll(roll, { ...base, sawChoosing: false }), false, 'opened the decided room later');
  assert.equal(playsRoll(roll, { ...base, phase: 'decided', decidedAt: base.now - 5000 }), true);
  assert.equal(playsRoll(roll, { ...base, phase: 'decided', decidedAt: base.now - ROLL_FRESH_MS - 1 }), false, 'came back long after');
});

test('a finger on the card holds the deck in front of a decided room until it lifts, once per roll', () => {
  diceStore.reset();
  const decided = view({ phase: 'decided' });
  diceStore.sawChoosing('room:2');
  assert.equal(holdsDeck(decided, diceStore.get()), false, 'no finger');
  diceStore.finger(true);
  assert.equal(holdsDeck(decided, diceStore.get()), true);
  assert.equal(holdsDeck(view(), diceStore.get()), false, 'still choosing: the deck is in front anyway');
  diceStore.played('room:2:4');
  assert.equal(holdsDeck(decided, diceStore.get()), false, 'played already');
  diceStore.reset();
  diceStore.finger(true);
  assert.equal(holdsDeck(decided, diceStore.get()), false, 'a round this phone never saw being chosen');
  diceStore.reset();
});

test('the store tells its listeners only about real changes', () => {
  diceStore.reset();
  let calls = 0;
  const off = diceStore.subscribe(() => { calls++; });
  diceStore.finger(true); diceStore.finger(true);
  diceStore.sawChoosing('r:1'); diceStore.sawChoosing('r:1');
  diceStore.played('r:1:1'); diceStore.played('r:1:1');
  assert.equal(calls, 3);
  off();
  diceStore.reset();
});
