// The API explains rule rejections (409) and ineligible accounts (403); show
// that text instead of blaming the connection.
export function swipeRejectionMessage(error: unknown): string | null {
  const { status, data } = (error ?? {}) as {
    status?: number;
    data?: { error?: { message?: string } } | null;
  };
  if (status !== 403 && status !== 404 && status !== 409) return null;
  return data?.error?.message || null;
}
