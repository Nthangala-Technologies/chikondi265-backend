import type { Connection } from '@workspace/api-client-react';

export function findUnseenOnlineConnection(
  connections: readonly Connection[],
  seenConnectionIds: ReadonlySet<string>,
): Connection | null {
  return (
    connections.find(
      (connection) =>
        (connection.status === 'matched' ||
          connection.status === 'chat_enabled') &&
        connection.chatAccess !== 'unavailable' &&
        connection.otherProfile?.is_online === true &&
        !seenConnectionIds.has(connection.id),
    ) ?? null
  );
}
