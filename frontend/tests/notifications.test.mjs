import test from 'node:test';
import assert from 'node:assert/strict';
import { received, loaded } from '../src/components/notificationReducers.mjs';

test('replayed socket events and reconnect snapshots do not double count', () => {
  const state = { items: [], count: 0 };
  const item = { _id: 'one', isRead: false };
  received(state, { payload: item });
  received(state, { payload: item });
  assert.equal(state.count, 1);
  loaded(state, { payload: { items: [{ ...item, isRead: true }], count: 0 } });
  received(state, { payload: item });
  assert.equal(state.count, 0);
  assert.equal(state.items.length, 1);
});
