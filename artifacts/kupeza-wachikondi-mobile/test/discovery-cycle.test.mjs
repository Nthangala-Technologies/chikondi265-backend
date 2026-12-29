import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isCurrentDiscoveryCycleRequest,
  resetDiscoveryCycleState,
} from '../utils/discovery-cycle.ts';

test('filter changes clear cached profiles and invalidate a pending cycle request', () => {
  const previousState = {
    profiles: [{ id: 'profile-from-old-filters' }],
    requestId: 12,
    requestInFlight: true,
    loading: true,
    error: true,
    lastAttemptKey: 'viewer:previous-preferences',
  };

  const nextState = resetDiscoveryCycleState(previousState);

  assert.deepEqual(nextState, {
    profiles: [],
    requestId: 13,
    requestInFlight: false,
    loading: false,
    error: false,
    lastAttemptKey: null,
  });
  assert.notEqual(nextState.requestId, previousState.requestId);
  assert.equal(
    isCurrentDiscoveryCycleRequest(
      previousState.requestId,
      nextState.requestId,
    ),
    false,
  );
  assert.equal(
    isCurrentDiscoveryCycleRequest(
      nextState.requestId,
      nextState.requestId,
    ),
    true,
  );
});
