import { randomInt, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type APIRequestContext, type Locator, type Page } from "@playwright/test";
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
    put: (path: string, data: object) => request.put(`/api/v1${path}`, { headers, data }),
  };
}

type Store = Awaited<ReturnType<typeof openStore>>;

/** The same store on its own screen, at one of its addresses or with one of its orders open. */
export async function openAt(page: Page, request: APIRequestContext, place: "/store" | "/store/rules" | "/shop" | number) {
  const store = await openStore(request);
  await page.addInitScript((token) => localStorage.setItem("sts-workspace", token), store.token);
  await page.goto(typeof place === "number" ? `/store/orders/${store.order(place).id}` : place);
  return store;
}

/** The board, with one of the orders open when a number is given. */
export const openBoard = (page: Page, request: APIRequestContext, number?: number) =>
  openAt(page, request, number ?? "/store");

/** Orders 1007 to 1050. More does not fit into a demo store. */
export async function fillStore(store: Store) {
  const variants = ["kurta-teal", "kurta-maroon", "tee-rust", "tee-forest", "dress-mustard", "dress-cobalt"];
  const placed = Array.from({ length: 44 }, (_, i) =>
    store.post("/store/orders", {
      client_ref: randomUUID(),
      variant_id: variants[i % variants.length],
      payment_method: i % 3 ? "cod" : "prepaid",
    }),
  );
  for (const response of await Promise.all(placed)) expect(response.status()).toBe(201);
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

/** Call it before the page opens. Afterwards it tells what moved, when, for how long and after which pause. */
export async function recordMoves(page: Page): Promise<() => Promise<Move[]>> {
  await page.addInitScript(() => {
    const moves: Move[] = [];
    Object.assign(window, { moves });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, timing) {
      const { duration, delay } = typeof timing === "object" ? timing : { duration: timing, delay: 0 };
      moves.push({ slot: this.getAttribute("data-slot"), duration, delay, at: performance.now() });
      return animate.call(this, frames, timing);
    };
  });
  return () => page.evaluate(() => (window as unknown as { moves: Move[] }).moves);
}

/** The duration and the pause of every move that something made. */
export const movesOf = (moves: Move[], slot: string) =>
  moves.filter((move) => move.slot === slot).map(({ duration, delay }) => [duration, delay]);

/** Nothing is moving any more, and nothing keeps on moving. What waits to be seen stands still. */
export const comesToRest = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => document.getAnimations().filter(({ playState }) => playState === "running").length))
    .toBe(0);

/** What axe finds that keeps somebody from using the page. */
export async function barriers(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter(({ impact }) => impact === "serious" || impact === "critical")
    .map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html).join(" ")}`);
}

/** What goes on beside the picture in its frame: the studio, the ground of a garment's photo, or nothing of either. */
export const groundOf = (picture: Locator) =>
  picture.evaluate((image) => {
    const { backgroundImage, backgroundColor } = getComputedStyle(image.parentElement ?? image);
    if (backgroundImage.includes("gradient")) return "studio";
    return backgroundColor === "rgb(240, 239, 235)" ? "cloth" : "neither";
  });

/** Everything that sticks out sideways: of the screen, or of the box it stands in. A frame may cut its picture. */
export const sidewaysOverflow = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main *")]
      .filter((element) => {
        const { left, right, width } = element.getBoundingClientRect();
        const isFull = element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).overflowX === "visible";
        if (element.matches("img") && getComputedStyle(element.parentElement!).overflowX === "hidden") return false;
        return width > 1 && (left < -0.5 || right > innerWidth + 0.5 || (element.clientWidth > 0 && isFull));
      })
      .map((element) => element.outerHTML.slice(0, 120)),
  );

/** Everything to press that is smaller than a finger. A choice is as large as the label around it. */
export const smallTargets = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("a, button, input, select")]
      .filter((element) => element.checkVisibility() && !element.matches(".sr-only"))
      .map((element) => element.closest("label") ?? element)
      .filter((target) => {
        const { width, height } = target.getBoundingClientRect();
        return width < 43.5 || height < 43.5;
      })
      .map((target) => target.outerHTML.slice(0, 120)),
  );
