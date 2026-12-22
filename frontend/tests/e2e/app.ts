import { randomInt } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type APIRequestContext, type Page } from "@playwright/test";
import type { ApiRequest, Schema } from "../../lib/api/client";
import { respond } from "../../lib/api/fixtures";

export { expect };

/** Every test comes from an address of its own, so the limits per visitor never touch another test. */
export const someAddress = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;

export const test = base.extend({
  extraHTTPHeaders: async ({}, provide) => provide({ "x-forwarded-for": someAddress() }),
});

/** A demo store of its own, with the six orders every new store starts with. */
export async function openStore(request: APIRequestContext) {
  const made = await request.post("/api/v1/workspaces");
  expect(made.status()).toBe(201);
  const { workspace_token: token, orders }: Schema<"WorkspaceCreated"> = await made.json();
  const headers = { authorization: `Bearer ${token}` };
  return {
    token,
    order(number: number): Schema<"Order"> {
      const order = orders.find((candidate) => candidate.number === number);
      if (!order) throw new Error(`A new store has no order ${number}.`);
      return order;
    },
    get: (path: string) => request.get(`/api/v1${path}`, { headers }),
    post: (path: string, data?: object) => request.post(`/api/v1${path}`, { headers, ...(data && { data }) }),
  };
}

/** The same store on its own screen, with one of its orders open when a number is given. */
export async function openBoard(page: Page, request: APIRequestContext, number?: number) {
  const store = await openStore(request);
  await page.addInitScript((token) => localStorage.setItem("sts-workspace", token), store.token);
  await page.goto(number ? `/store/orders/${store.order(number).id}` : "/store");
  return store;
}

/** The page of a shopper who has not answered yet: order 1006, a cobalt dress for Ritu, unless told otherwise. */
export async function openShopper(page: Page, request: APIRequestContext, number = 1006) {
  const store = await openStore(request);
  const order = store.order(number);
  await page.goto(order.shopper_url);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/, shall we send it\?$/);
  return { store, order };
}

/** Answers this page with the sample data instead of the backend, for the states that are rare there. */
export async function answerWithSampleData(page: Page) {
  await page.route("**/api/v1/**", async (route) => {
    const asked = route.request();
    const token = asked.headers().authorization?.replace("Bearer ", "");
    const response = await respond({
      method: asked.method() as ApiRequest["method"],
      path: new URL(asked.url()).pathname.replace("/api/v1", ""),
      ...(token && { token }),
    });
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    });
  });
}

export type Move = { slot: string | null; duration: unknown; delay: unknown; at: number };

/**
 * Call it before the page opens. Afterwards it tells what moved, when, for how long and after which pause. The rows of
 * the order list are moved by the browser itself, in a view transition.
 */
export async function recordMoves(page: Page): Promise<() => Promise<Move[]>> {
  await page.addInitScript(() => {
    const moves: Move[] = [];
    Object.assign(window, { moves });
    // What takes no time is no move: React hides the rows that stay where they are in this way.
    const record = (slot: string | null, { duration, delay }: { duration?: unknown; delay?: unknown }) => {
      if (duration) moves.push({ slot, duration, delay, at: performance.now() });
    };
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, timing) {
      record(this.getAttribute("data-slot"), typeof timing === "object" ? timing : { duration: timing, delay: 0 });
      return animate.call(this, frames, timing);
    };
    const start = document.startViewTransition;
    document.startViewTransition = function (update) {
      const transition = start.call(this, update);
      const recordRows = () => {
        for (const { effect } of document.getAnimations()) {
          if (!(effect instanceof KeyframeEffect)) continue;
          if (effect.pseudoElement?.startsWith("::view-transition-group(")) record("row", effect.getTiming());
        }
      };
      transition.ready.then(recordRows, () => {});
      return transition;
    };
  });
  return () => page.evaluate(() => (window as unknown as { moves: Move[] }).moves);
}

/** The duration and the pause of every move that something made. */
export const movesOf = (moves: Move[], slot: string) =>
  moves.filter((move) => move.slot === slot).map(({ duration, delay }) => [duration, delay]);

/** Nothing is moving any more, and nothing keeps on moving. */
export const comesToRest = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => document.getAnimations().filter(({ playState }) => playState !== "finished").length))
    .toBe(0);

/** What axe finds that keeps somebody from using the page. */
export async function barriers(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter(({ impact }) => impact === "serious" || impact === "critical")
    .map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html).join(" ")}`);
}

/** Everything that sticks out of the screen sideways. */
export const sidewaysOverflow = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main *")]
      .filter((element) => {
        const { left, right, width } = element.getBoundingClientRect();
        return width > 1 && (left < -0.5 || right > innerWidth + 0.5);
      })
      .map((element) => element.outerHTML.slice(0, 120)),
  );
