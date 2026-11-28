import test from 'node:test';
import assert from 'node:assert/strict';
import { everyoneIn, inRows, SPIN_STEPS, spinPath, steppedOutLine, tiebreakView } from '../src/features/room/matches-in';

test('the stepped-out line counts who stepped out of the one match, or says someone stepped out of each', () => {
  assert.equal(steppedOutLine([], 3), '');
  // A match is everyone's I'm in: with nobody out there is nothing to say.
  assert.equal(steppedOutLine([{ id: 'a', count: 3, mine: true }], 3), '');
  assert.equal(steppedOutLine([{ id: 'a', count: 2, mine: true }], 3), '1 of 3 stepped out · Keep swiping for more');
  assert.equal(steppedOutLine([{ id: 'a', count: 1, mine: false }], 3), '2 of 3 stepped out · Keep swiping for more');
  assert.equal(steppedOutLine([{ id: 'a', count: 2, mine: true }, { id: 'b', count: 2, mine: false }], 3), 'Someone stepped out of each · Keep swiping for more');
  // Everyone's still in on one of them: the Matches screen says that instead.
  assert.equal(steppedOutLine([{ id: 'a', count: 2, mine: true }, { id: 'b', count: 3, mine: true }], 3), '');
});

test('rows come from the room’s counts and your own I’m ins, in the matches’ order', () => {
  const rows = inRows(['a', 'b', 'c'], [{ candidateId: 'b', count: 2 }, { candidateId: 'a', count: 1 }], { candidateIds: ['b'], revision: 4 });
  assert.deepEqual(rows, [{ id: 'a', count: 1, mine: false }, { id: 'b', count: 2, mine: true }, { id: 'c', count: 0, mine: false }]);
});

test('a room without counts yet: nobody in; your own I’m in counts at least you', () => {
  assert.deepEqual(inRows(['a'], undefined, undefined), [{ id: 'a', count: 0, mine: false }]);
  assert.deepEqual(inRows(['a'], [], { candidateIds: ['a'], revision: 1 }), [{ id: 'a', count: 1, mine: true }]);
});

test('everyone in: the titles whose count reaches everyone in the round', () => {
  const rows = inRows(['a', 'b', 'c'], [{ candidateId: 'a', count: 3 }, { candidateId: 'b', count: 2 }, { candidateId: 'c', count: 3 }], undefined);
  assert.deepEqual(everyoneIn(rows, 3), ['a', 'c']);
  assert.deepEqual(everyoneIn(rows, 0), []);
});

test('tiebreak: the tied titles and the dice’s outcome as the server sent them', () => {
  const shared = { tiebreak: { version: 5, candidateIds: ['a', 'b'], favorites: [{ candidateId: 'a', count: 0 }, { candidateId: 'b', count: 0 }], seed: '0123456789abcdef', outcome: { candidateId: 'b', spun: true, among: ['a', 'b'] } } };
  assert.deepEqual(tiebreakView(shared), { version: 5, candidateIds: ['a', 'b'], outcome: { winner: 'b', spun: true, among: ['a', 'b'] } });
  assert.equal(tiebreakView({ tiebreak: { ...shared.tiebreak, outcome: null } })?.outcome, null);
  assert.equal(tiebreakView({ tiebreak: null }), null);
  assert.equal(tiebreakView({}), null);
});

test('the spin lights one title per step and lands on the winner', () => {
  const path = spinPath(['a', 'b', 'c'], 'b');
  assert.equal(path.length, SPIN_STEPS.length);
  assert.equal(path.at(-1), 'b');
  assert.equal(path.at(-2), 'a');
});
