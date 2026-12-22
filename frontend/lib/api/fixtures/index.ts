import type { ApiRequest, Schema } from "../client";
import { catalog } from "./catalog";
import { sampleTryOn, shopperState } from "./orders";

const TRYON = "/shopper/tryons/";

function answer({ method, path, token }: ApiRequest): object | undefined {
  if (method !== "GET") return undefined;
  if (path === "/catalog") return catalog();
  if (path === "/shopper/order") return shopperState(token);
  if (path.startsWith(TRYON)) return sampleTryOn(path.slice(TRYON.length));
  return undefined;
}

/**
 * A stand-in for the backend that answers with fixed data, to look at every state on its own. It knows no rules:
 * for those, run the real backend with CLOTHSY_MODE=mock. It never reaches production (see lib/release.ts).
 */
export async function respond(request: ApiRequest): Promise<Response> {
  const { method, path } = request;
  if (`${method} ${path}` === "POST /shopper/open") return new Response(null, { status: 204 });
  const found = answer(request);
  if (found) return Response.json(found);
  const problem: Schema<"Problem"> = {
    type: "/problems/not-found",
    title: "Not found",
    status: 404,
    detail: `There is no sample data for ${method} ${path}.`,
  };
  return Response.json(problem, { status: 404, headers: { "content-type": "application/problem+json" } });
}
