import assert from 'node:assert/strict';
import test from 'node:test';
import { isOnlineAt, ONLINE_WINDOW_MS } from '../src/modules/presence/policy.ts';

test('online presence expires strictly after the two-minute window', () => {
  const now = new Date('2026-12-23T12:00:00.000Z');
  assert.equal(isOnlineAt(null, now), false);
  assert.equal(
    isOnlineAt(new Date(now.getTime() - ONLINE_WINDOW_MS + 1), now),
    true,
  );
  assert.equal(
    isOnlineAt(new Date(now.getTime() - ONLINE_WINDOW_MS), now),
    false,
  );
  assert.equal(
    isOnlineAt(new Date(Number.NaN), now),
    false,
  );
});
