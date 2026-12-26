export const ONLINE_WINDOW_MS = 2 * 60 * 1000;

export function isOnlineAt(
  lastSeenAt: Date | null,
  now: Date = new Date(),
): boolean {
  return (
    lastSeenAt !== null &&
    Number.isFinite(lastSeenAt.getTime()) &&
    lastSeenAt.getTime() > now.getTime() - ONLINE_WINDOW_MS
  );
}
