import assert from 'node:assert/strict';
import test from 'node:test';
import { findUnseenOnlineConnection } from '../utils/online-match.ts';

const onlineConnection = {
  id: 'connection-1',
  status: 'matched',
  chatAccess: 'subscription_required',
  otherProfile: { is_online: true },
};

test('only unseen online mutual connections can trigger the prompt', () => {
  assert.equal(
    findUnseenOnlineConnection([onlineConnection], new Set())?.id,
    onlineConnection.id,
  );
  assert.equal(
    findUnseenOnlineConnection(
      [{ ...onlineConnection, otherProfile: { is_online: false } }],
      new Set(),
    ),
    null,
  );
  assert.equal(
    findUnseenOnlineConnection(
      [{ ...onlineConnection, status: 'closed' }],
      new Set(),
    ),
    null,
  );
  assert.equal(
    findUnseenOnlineConnection([], new Set()),
    null,
    'a one-sided like is not a connection and cannot trigger the prompt',
  );
  assert.equal(
    findUnseenOnlineConnection(
      [onlineConnection],
      new Set([onlineConnection.id]),
    ),
    null,
    'a persisted seen connection cannot trigger the prompt again',
  );
});
