/** What one API request leaves in the log. */
interface RequestLog {
  method: string;
  route: string;
  status: number;
  ms: number;
  error?: string;
}

const UUID = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;

/** Sign-in failures are redirects, so the reason is only in the address the user is sent to. */
const readRedirectError = (response: Response) => {
  const location = response.headers.get('Location');
  if (!location || !URL.canParse(location, 'https://relative.invalid')) return undefined;
  const code = new URL(location, 'https://relative.invalid').searchParams.get('error');
  // Anyone can put text in the callback address. Only something shaped like a code is kept.
  return code && /^[\w-]{1,60}$/.test(code) ? code : undefined;
};

/**
 * Writes one line about an API request. It must stay free of personal data: no account, query
 * string, headers or record contents, because the privacy policy says so.
 * @param request the request
 * @param response the answer
 * @param startedAt `Date.now()` when the request arrived
 * @param reason why it failed, when known. Never a message that contains user input
 */
export const logRequest = (
  request: Request,
  response: Response,
  startedAt: number,
  reason?: string,
) => {
  const error = reason ?? readRedirectError(response);
  const entry: RequestLog = {
    method: request.method,
    route: new URL(request.url).pathname.replace(UUID, ':id'),
    status: response.status,
    ms: Date.now() - startedAt,
    ...(error && { error }),
  };
  if (response.status >= 500) console.error(entry);
  else if (response.status >= 400 || error) console.warn(entry);
  else console.log(entry);
};
