import { request, RequestError } from "./request";

describe("request", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("resolves the parsed JSON body on a successful response", async () => {
    const json = jest.fn().mockResolvedValue({ ok: true });
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json }) as unknown as typeof fetch;

    await expect(request<{ ok: boolean }>("https://example.test")).resolves.toEqual({
      ok: true,
    });
  });

  it("throws with the status code when the response is not ok", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 503, json: jest.fn() }) as unknown as typeof fetch;

    await expect(request("https://example.test")).rejects.toThrow(
      "Request to https://example.test failed with status 503"
    );
  });

  it("forwards request options to fetch", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValue({ ok: true, json: jest.fn().mockResolvedValue({}) });
    global.fetch = fetchMock as unknown as typeof fetch;

    await request("https://example.test", { headers: { apikey: "k" } });

    expect(fetchMock).toHaveBeenCalledWith("https://example.test", {
      headers: { apikey: "k" },
    });
  });

  it.each([
    [401, { message: "Unauthorized", request_id: "req-401" }, "req-401"],
    [429, { message: "gateway wording, not final", request_id: "req-429" }, "req-429"],
    [429, { message: "no id here" }, undefined],
    [502, null, undefined],
  ])("exposes status %i and the gateway request_id on the error", async (status, body, id) => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status,
      json: jest.fn().mockResolvedValue(body),
    }) as unknown as typeof fetch;

    const error = await request<never>("https://example.test").catch((err: RequestError) => err);

    expect(error).toBeInstanceOf(RequestError);
    expect(error.status).toBe(status);
    expect(error.requestId).toBe(id);
    expect(error.message).toBe(`Request to https://example.test failed with status ${status}`);
  });

  it("still reports the status when the error body is not JSON", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: jest.fn().mockRejectedValue(new SyntaxError("Unexpected token <")),
    }) as unknown as typeof fetch;

    await expect(request("https://example.test")).rejects.toMatchObject({
      status: 429,
      requestId: undefined,
    });
  });

  it("never retries a failed request", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: false, status: 429, json: jest.fn() });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(request("https://example.test")).rejects.toThrow();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
