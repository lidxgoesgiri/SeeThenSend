import type { components } from "./types.gen";

export type Schema<Name extends keyof components["schemas"]> = components["schemas"][Name];

type Problem = Schema<"Problem">;

/** What went wrong with a request: a problem the backend described, or no connection at all. */
export class ApiError extends Error {
  readonly type: Problem["type"] | "offline";
  readonly problem: Problem | undefined;

  constructor(cause: Problem | "offline") {
    super(cause === "offline" ? "offline" : cause.title);
    this.name = "ApiError";
    this.type = cause === "offline" ? "offline" : cause.type;
    this.problem = cause === "offline" ? undefined : cause;
  }
}

export type ApiRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  token?: string;
  body?: object;
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function transport({ method, path, token, body }: ApiRequest): Promise<Response> {
  if (process.env.NEXT_PUBLIC_API_MODE === "fixtures") {
    const { respond } = await import("./fixtures");
    return respond({ method, path, ...(token && { token }), ...(body && { body }) });
  }
  const headers = new Headers();
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (body && !(body instanceof FormData)) headers.set("content-type", "application/json");
  return fetch(`/api/v1${path}`, {
    method,
    headers,
    ...(body && { body: body instanceof FormData ? body : JSON.stringify(body) }),
  });
}

/** Every command may be sent twice: the backend answers a repeated one with the result of the first. */
async function send(request: ApiRequest): Promise<Response> {
  try {
    return await transport(request);
  } catch {
    await pause(500);
    try {
      return await transport(request);
    } catch {
      throw new ApiError("offline");
    }
  }
}

async function errorOf(response: Response): Promise<ApiError> {
  if (response.headers.get("content-type")?.startsWith("application/problem+json")) {
    return new ApiError(await response.json());
  }
  // An error page of the host in front of the backend.
  const detail = `The service answered ${response.status}.`;
  return new ApiError({ type: "/problems/internal", title: "Internal error", status: response.status, detail });
}

const WAKING_UP = [1000, 2000, 4000];

async function call<Result = void>(request: ApiRequest): Promise<Result> {
  for (let tries = 0; ; tries++) {
    const response = await send(request);
    // The backend's own tests check every response against the contract these types are generated from.
    if (response.ok) {
      const answer = response.status === 204 ? undefined : await response.json();
      return answer;
    }
    const error = await errorOf(response);
    const wait = error.type === "/problems/database-unavailable" ? WAKING_UP[tries] : undefined;
    if (wait === undefined) throw error;
    await pause(wait);
  }
}

const read = <Result>(path: string, token?: string) =>
  call<Result>({ method: "GET", path, ...(token && { token }) });
const command = <Result = void>(path: string, token?: string, body?: object, method: "POST" | "PUT" | "DELETE" = "POST") =>
  call<Result>({ method, path, ...(token && { token }), ...(body && { body }) });

export type NewPhoto = { file: Blob; consentVersion: string; variantId?: string; accessCode?: string };

function photoForm({ file, consentVersion, variantId, accessCode }: NewPhoto): FormData {
  const form = new FormData();
  form.set("file", file, "photo.jpg");
  form.set("consent", "true");
  form.set("adult", "true");
  form.set("consent_version", consentVersion);
  if (variantId) form.set("variant_id", variantId);
  if (accessCode) form.set("access_code", accessCode);
  return form;
}

/** The only door to the backend. */
export const api = {
  catalog: () => read<Schema<"Catalog">>("/catalog"),
  createWorkspace: () => command<Schema<"WorkspaceCreated">>("/workspaces"),

  orders: (token: string) => read<Schema<"OrderList">>("/store/orders", token),
  order: (token: string, id: string) => read<Schema<"OrderDetail">>(`/store/orders/${id}`, token),
  placeOrder: (token: string, order: Schema<"OrderCreate">) =>
    command<Schema<"Order">>("/store/orders", token, order),
  prepareMessage: (token: string, id: string) => command<Schema<"Message">>(`/store/orders/${id}/message`, token),
  decide: (token: string, id: string, decision: Schema<"StoreDecision">) =>
    command<Schema<"Order">>(`/store/orders/${id}/decision`, token, decision),
  settings: (token: string) => read<Schema<"Settings">>("/store/settings", token),
  saveSettings: (token: string, settings: Schema<"Settings">) =>
    command<Schema<"Settings">>("/store/settings", token, settings, "PUT"),
  summary: (token: string) => read<Schema<"Summary">>("/store/summary", token),

  shopperOrder: (token: string) => read<Schema<"ShopperOrder">>("/shopper/order", token),
  opened: (token: string) => command("/shopper/open", token),
  addPhoto: (token: string, photo: NewPhoto) =>
    command<Schema<"PhotoAccepted">>("/shopper/photo", token, photoForm(photo)),
  deletePhoto: (token: string) => command("/shopper/photo", token, undefined, "DELETE"),
  startTryOn: (token: string, tryOn: Schema<"TryOnCreate">) =>
    command<Schema<"TryOn">>("/shopper/tryons", token, tryOn),
  tryOn: (token: string, id: string) => read<Schema<"TryOn">>(`/shopper/tryons/${id}`, token),
  answer: (token: string, answer: Schema<"Answer">) =>
    command<Schema<"ShopperOrder">>("/shopper/answer", token, answer),

  tryOnEvidence: () => read<Schema<"TryOnEvidence">>("/evidence/tryons"),
  startStudy: (start: Schema<"StudyStart">) =>
    command<Schema<"StudySession">>("/experiment/sessions", undefined, start),
  studySession: (token: string) => read<Schema<"StudySession">>("/experiment/session", token),
  answerStudy: (token: string, answer: Schema<"StudyAnswer">) =>
    command<Schema<"StudyAnswer">>("/experiment/answers", token, answer),
  studyResults: () => read<Schema<"StudyResults">>("/experiment/results"),
};
