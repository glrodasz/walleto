/** A non-2xx response. Callers branch on `status`, never on the body's text. */
export class RequestError extends Error {
  constructor(
    url: string,
    readonly status: number,
    /** Gateway `request_id` from the error body, when it carries one. For logs only. */
    readonly requestId?: string
  ) {
    super(`Request to ${url} failed with status ${status}`);
    this.name = "RequestError";
  }
}

async function readRequestId(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.json()) as { request_id?: unknown } | null;
    return typeof body?.request_id === "string" ? body.request_id : undefined;
  } catch {
    return undefined;
  }
}

/** One attempt, no retries: a failed call is never repeated here. */
export async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new RequestError(url, response.status, await readRequestId(response));
  }
  return (await response.json()) as T;
}
