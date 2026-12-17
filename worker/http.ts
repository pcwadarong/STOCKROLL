/**
 * An answer other than success. The message is sent to the app and written to the log, so it must
 * be fixed text: never put anything from the request in it.
 */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Answers with JSON. Records are private, so nothing between the Worker and the app may keep them.
 * @param body value to send
 * @param status HTTP status
 * @returns the response
 */
export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
