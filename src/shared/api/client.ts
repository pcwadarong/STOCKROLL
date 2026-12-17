/** A request the server answered with a failure. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Calls the app's own backend (`worker/`), which is served from the same origin. The session
 * travels in a cookie that scripts cannot read.
 * @param path path under `/api/`
 * @param init method, extra headers, and either a value to send as JSON or a file to send as it is
 * @returns the JSON answer
 * @throws ApiError when the server answers with a failure, or the browser's own error when it
 * cannot be reached or its answer cannot be read
 */
export const callApi = async <T>(
  path: string,
  {
    method = 'GET',
    body,
    headers,
  }: { method?: string; body?: unknown; headers?: Readonly<Record<string, string>> } = {},
): Promise<T> => {
  const file = body instanceof Blob;
  const response = await fetch(`/api/${path}`, {
    method,
    headers: {
      ...headers,
      ...(body !== undefined && { 'Content-Type': file ? body.type : 'application/json' }),
    },
    ...(body !== undefined && { body: file ? body : JSON.stringify(body) }),
  });
  if (response.ok) {
    // A connection lost halfway must fail. Passed over, an unread session would look signed out.
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }
  const answer: unknown = await response.json().catch(() => undefined);
  const message = (answer as { error?: unknown } | null | undefined)?.error;
  throw new ApiError(
    response.status,
    typeof message === 'string' ? message : `Request failed (${response.status})`,
  );
};
