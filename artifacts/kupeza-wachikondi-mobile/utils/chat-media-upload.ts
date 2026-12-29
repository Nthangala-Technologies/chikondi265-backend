import {
  getUploadChatMediaUrl,
  type ChatMedia,
  type ConnectionMessage,
} from '@workspace/api-client-react';
import {
  createUploadTask,
  FileSystemSessionType,
  FileSystemUploadType,
} from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { getStoredSessionToken } from '@/components/AuthProvider';
import { API_BASE_URL } from '@/constants/config';

export type MediaDraft = {
  kind: Exclude<ChatMedia['kind'], 'video'>;
  uri: string;
  name: string;
  mime: string;
  file?: File;
  ownedRecording?: boolean;
  ownedCompressedImage?: boolean;
  originalUri?: string;
  imageWidth?: number;
  imageHeight?: number;
  compressionStage?: number;
  sizeBytes?: number;
  durationMillis?: number;
};

export class ChatMediaUploadError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly maxBytes?: number,
  ) {
    super(message);
    this.name = 'ChatMediaUploadError';
  }
}

function parseResponse(status: number, body: string): ConnectionMessage {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    // A proxy can reject a large upload with HTML instead of JSON.
  }
  if (status === 201 && data && typeof data === 'object' && 'media' in data) {
    return data as ConnectionMessage;
  }
  const error = data as {
    error?: { message?: string; code?: string; maxBytes?: number };
  } | undefined;
  throw new ChatMediaUploadError(error?.error?.message ||
    (status === 413 ? 'The attachment is too large or your media quota has been reached.' : 'The attachment could not be sent. Try again.'),
  status, error?.error?.code, error?.error?.maxBytes);
}

export async function sendChatAttachment(
  draft: MediaDraft,
  connectionId: string,
  clientMessageId: string,
  progress: (value: number) => void,
  signal: AbortSignal,
): Promise<ConnectionMessage> {
  const token = await getStoredSessionToken();
  if (!token) throw new Error('Sign in again to send attachments.');
  if (signal.aborted) throw new Error('Upload cancelled.');
  const url = `${API_BASE_URL}${getUploadChatMediaUrl()}`;
  const authorization = `Bearer ${token}`;

  if (Platform.OS === 'web') {
    const blob = draft.file ?? await (await fetch(draft.uri, { signal })).blob();
    const form = new FormData();
    form.append('connectionId', connectionId);
    form.append('clientMessageId', clientMessageId);
    form.append('acceptedMediaTerms', 'true');
    form.append('file', blob.type === draft.mime ? blob : blob.slice(0, blob.size, draft.mime), draft.name);
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const abort = () => xhr.abort();
      if (signal.aborted) {
        reject(new Error('Upload cancelled.'));
        return;
      }
      signal.addEventListener('abort', abort, { once: true });
      xhr.open('POST', url);
      xhr.timeout = 90_000;
      xhr.setRequestHeader('Authorization', authorization);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) progress(event.loaded / event.total);
      };
      xhr.onload = () => {
        try { resolve(parseResponse(xhr.status, xhr.responseText)); }
        catch (error) { reject(error); }
      };
      xhr.onerror = () => reject(new Error('The connection was interrupted. Try again.'));
      xhr.ontimeout = () => reject(new Error('The upload timed out. Try a smaller file.'));
      xhr.onabort = () => reject(new Error('Upload cancelled.'));
      xhr.onloadend = () => signal.removeEventListener('abort', abort);
      xhr.send(form);
    });
  }

  const task = createUploadTask(url, draft.uri, {
    headers: { Authorization: authorization },
    httpMethod: 'POST',
    uploadType: FileSystemUploadType.MULTIPART,
    sessionType: FileSystemSessionType.FOREGROUND,
    fieldName: 'file',
    mimeType: draft.mime,
    parameters: { connectionId, clientMessageId, acceptedMediaTerms: 'true' },
  }, (event) => {
    if (event.totalBytesExpectedToSend > 0) {
      progress(event.totalBytesSent / event.totalBytesExpectedToSend);
    }
  });
  const abort = () => void task.cancelAsync().catch(() => undefined);
  signal.addEventListener('abort', abort, { once: true });
  try {
    const result = await task.uploadAsync();
    if (!result || signal.aborted) throw new Error('Upload cancelled.');
    return parseResponse(result.status, result.body);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}
