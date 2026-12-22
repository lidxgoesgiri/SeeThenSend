import type { ApiRequest, Schema } from "../client";
import { catalog } from "./catalog";

/**
 * A stand-in for the backend that answers with fixed data, to look at every state on its own. It knows no rules:
 * for those, run the real backend with CLOTHSY_MODE=mock. It never reaches production (see lib/release.ts).
 */
export async function respond({ method, path }: ApiRequest): Promise<Response> {
  if (`${method} ${path}` === "GET /catalog") return Response.json(catalog());
  const problem: Schema<"Problem"> = {
    type: "/problems/not-found",
    title: "Not found",
    status: 404,
    detail: `There is no sample data for ${method} ${path}.`,
  };
  return Response.json(problem, { status: 404, headers: { "content-type": "application/problem+json" } });
}
