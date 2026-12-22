import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, ApiError } from "@/lib/api/client";

const problem = (type: string, status: number, more: object = {}) =>
  new Response(JSON.stringify({ type: `/problems/${type}`, title: type, status, detail: "as sent", ...more }), {
    status,
    headers: { "content-type": "application/problem+json" },
  });
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const fetchMock = vi.fn<typeof fetch>();
const sent = (call = 0) => {
  const [url, init] = fetchMock.mock.calls[call] ?? [];
  return { url: String(url), init: init ?? {}, headers: new Headers(init?.headers) };
};

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error("the request was expected to fail");
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("what is sent", () => {
  test("the token travels in a header and never in the address", async () => {
    fetchMock.mockResolvedValue(json({ orders: [] }));
    await api.orders("secret-token");
    expect(sent().url).toBe("/api/v1/store/orders");
    expect(sent().headers.get("authorization")).toBe("Bearer secret-token");
  });

  test("a command sends JSON", async () => {
    fetchMock.mockResolvedValue(json({}));
    await api.answer("t", { answer: "send", variant_id: "pullover-sage" });
    expect(sent().init.method).toBe("POST");
    expect(sent().headers.get("content-type")).toBe("application/json");
    expect(sent().init.body).toBe('{"answer":"send","variant_id":"pullover-sage"}');
  });

  test("a photo goes as a form, and the browser sets the boundary", async () => {
    fetchMock.mockResolvedValue(json({}, 202));
    await api.addPhoto("t", { file: new Blob(["x"], { type: "image/jpeg" }), consentVersion: "v1", variantId: "tee-rust" });
    const body = sent().init.body;
    if (!(body instanceof FormData)) throw new Error("expected a form");
    expect(sent().headers.has("content-type")).toBe(false);
    expect(Object.fromEntries([...body].filter(([name]) => name !== "file"))).toEqual({
      consent: "true",
      adult: "true",
      consent_version: "v1",
      variant_id: "tee-rust",
    });
  });
});

describe("what comes back", () => {
  test("a problem keeps its type, its detail and its extra fields", async () => {
    fetchMock.mockResolvedValue(problem("order-already-resolved", 409, { order_status: "released" }));
    const error = await failure(api.shopperOrder("t"));
    expect(error.type).toBe("/problems/order-already-resolved");
    expect(error.problem).toMatchObject({ detail: "as sent", order_status: "released" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("an error page of the host counts as an internal error", async () => {
    fetchMock.mockResolvedValue(new Response("<h1>504</h1>", { status: 504 }));
    const error = await failure(api.catalog());
    expect(error.type).toBe("/problems/internal");
    expect(error.problem?.status).toBe(504);
  });

  test("an empty answer is fine", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(api.opened("t")).resolves.toBeUndefined();
  });
});

describe("trying again", () => {
  test("a dropped connection is tried once more", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("network")).mockResolvedValueOnce(json({ orders: [] }));
    const result = api.orders("t");
    await vi.runAllTimersAsync();
    await expect(result).resolves.toEqual({ orders: [] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("two dropped connections are reported as offline", async () => {
    fetchMock.mockRejectedValue(new TypeError("network"));
    const result = failure(api.orders("t"));
    await vi.runAllTimersAsync();
    expect((await result).type).toBe("offline");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("a database that wakes up gets three more tries: after 1, 2 and 4 seconds", async () => {
    fetchMock.mockImplementation(async () => problem("database-unavailable", 503));
    const result = failure(api.orders("t"));
    const callsAfter = async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms);
      return fetchMock.mock.calls.length;
    };
    expect([await callsAfter(999), await callsAfter(1), await callsAfter(2000), await callsAfter(4000)]).toEqual([1, 2, 3, 4]);
    expect((await result).type).toBe("/problems/database-unavailable");
  });

  test("nothing else is sent twice", async () => {
    fetchMock.mockImplementation(async () => problem("rate-limited", 429, { retry_after: 30 }));
    await failure(api.createWorkspace());
    await vi.runAllTimersAsync();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
