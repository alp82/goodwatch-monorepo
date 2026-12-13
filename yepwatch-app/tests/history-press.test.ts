import test from 'node:test';
import assert from 'node:assert/strict';
import { historyPress } from '../src/features/rooms/history-press';

const record = { id: 'room:1:5', roomId: 'room', roomLabel: 'Friday', title: 'Past Lives', year: 2023, posterUrl: null, decidedAt: 5, people: [] };

test('a decided card opens its room while the room lives, and credits members only', () => {
  assert.deepEqual(historyPress(record, { canOpen: true, member: true }), { credit: true, room: 'room' });
  assert.deepEqual(historyPress(record, { canOpen: true, member: false }), { credit: false, room: 'room' });
});

test('a decided card from an expired room stays tappable: it credits the choice and opens the title on GoodWatch', () => {
  assert.deepEqual(historyPress(record, { canOpen: false, member: true }), {
    credit: true,
    url: 'https://goodwatch.app/search?q=Past%20Lives%202023',
  });
  assert.equal(historyPress({ ...record, year: null }, { canOpen: false, member: false }).url, 'https://goodwatch.app/search?q=Past%20Lives');
});
