/**
 * The headers of a request on its way to the backend. The backend trusts these two, so whatever the visitor sent
 * under the same names is thrown away. Vercel overwrites `x-forwarded-for`, so its first entry is the real visitor.
 */
export function forwardedHeaders(incoming: Headers, secret: string | undefined): Headers {
  const headers = new Headers(incoming);
  const replacements = {
    "x-proxy-secret": secret,
    "x-client-ip": incoming.get("x-forwarded-for")?.split(",")[0]?.trim(),
  };
  for (const [name, value] of Object.entries(replacements)) {
    if (value) headers.set(name, value);
    else headers.delete(name);
  }
  return headers;
}
