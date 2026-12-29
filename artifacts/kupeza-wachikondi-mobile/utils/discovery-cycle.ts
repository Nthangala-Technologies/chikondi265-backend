export const DISCOVERY_CYCLE_PROFILE_REMOVED =
  'kupeza.discovery-cycle.profile-removed';

export const DISCOVERY_FILTERS_CHANGED =
  'kupeza.discovery-cycle.filters-changed';

export type DiscoveryCycleState<TProfile> = {
  profiles: TProfile[];
  requestId: number;
  requestInFlight: boolean;
  loading: boolean;
  error: boolean;
  lastAttemptKey: string | null;
};

export function resetDiscoveryCycleState<TProfile>(
  state: DiscoveryCycleState<TProfile>,
): DiscoveryCycleState<TProfile> {
  return {
    profiles: [],
    requestId: state.requestId + 1,
    requestInFlight: false,
    loading: false,
    error: false,
    lastAttemptKey: null,
  };
}

export function isCurrentDiscoveryCycleRequest(
  requestId: number,
  currentRequestId: number,
): boolean {
  return requestId === currentRequestId;
}

export const DISCOVERY_CYCLE_PAGE_SIZE = 50;
