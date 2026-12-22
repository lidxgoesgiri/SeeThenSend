import { expect, test } from "vitest";
import { forwardedHeaders } from "@/lib/forwarded";

test("what the visitor claims is replaced by what we know", () => {
  const incoming = new Headers({
    "x-proxy-secret": "guess",
    "x-client-ip": "10.0.0.1",
    "x-forwarded-for": "203.0.113.7, 10.1.1.1",
    authorization: "Bearer t",
  });
  const headers = forwardedHeaders(incoming, "s".repeat(32));
  expect(headers.get("x-proxy-secret")).toBe("s".repeat(32));
  expect(headers.get("x-client-ip")).toBe("203.0.113.7");
  expect(headers.get("authorization")).toBe("Bearer t");
});

test("without a secret or an address the claims are still dropped", () => {
  const headers = forwardedHeaders(new Headers({ "x-proxy-secret": "guess", "x-client-ip": "10.0.0.1" }), undefined);
  expect(headers.has("x-proxy-secret")).toBe(false);
  expect(headers.has("x-client-ip")).toBe(false);
});
