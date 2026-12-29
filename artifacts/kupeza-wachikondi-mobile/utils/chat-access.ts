import type { Connection } from '@workspace/api-client-react';

export function chatAccessFor(connection: Connection) {
  if (connection.status === 'closed' || connection.chatAccess === 'unavailable') {
    return 'unavailable';
  }
  const expiresAt = Date.parse(connection.chatAccessExpiresAt ?? '');
  return connection.chatAccess === 'available' && expiresAt > Date.now()
    ? 'available'
    : 'subscription_required';
}
