import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { BACKEND, PROXY_SECRET } from "../../playwright.config";
import { expect, someAddress, test } from "./app";

test("the backend answers the frontend and nobody else", async ({ request }) => {
  const direct = await request.get(`${BACKEND}/api/v1/catalog`, { headers: { "x-proxy-secret": "a guess" } });
  expect(direct.status()).toBe(403);
  expect((await direct.json()).type).toBe("/problems/direct-access");

  const through = await request.get("/api/v1/catalog", { headers: { "x-proxy-secret": "a guess" } });
  expect(through.status()).toBe(200);
});

test("a visitor cannot pretend to be another one", async ({ request }) => {
  const visitor = someAddress();
  const open = (from: string) =>
    request.post("/api/v1/workspaces", { headers: { "x-forwarded-for": from, "x-client-ip": someAddress() } });
  const mine = await Promise.all(Array.from({ length: 21 }, () => open(visitor)));
  expect(mine.map((answer) => answer.status()).sort()).toEqual([...Array(20).fill(201), 429]);
  expect((await open(someAddress())).status()).toBe(201);
});

test("the secret is in no file that a browser can load", () => {
  const folder = join(import.meta.dirname, "../../.next/static");
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  expect(files.length).toBeGreaterThan(5);
  for (const { parentPath, name } of files) {
    expect(readFileSync(join(parentPath, name)).includes(PROXY_SECRET), name).toBe(false);
  }
});
