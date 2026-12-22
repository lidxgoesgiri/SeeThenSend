import { randomUUID } from "node:crypto";
import type { APIRequestContext, Page } from "@playwright/test";
import { APP } from "../../playwright.config";
import { barriers, comesToRest, expect, openStore, test } from "./app";

/** Every page there is, by its place in the map. */
const ROUTES = {
  "/": { title: "SeeThenSend: see it on you, then we send it", isForEverybody: true },
  "/evidence": { title: "Measurements · SeeThenSend", isForEverybody: true },
  "/store": { title: "Orders · SeeThenSend", isForEverybody: false },
  "/store/orders": { title: "Order · SeeThenSend", isForEverybody: false },
  "/store/rules": { title: "Rules · SeeThenSend", isForEverybody: false },
  "/shop": { title: "Shop · SeeThenSend", isForEverybody: false },
  "/o": { title: "Your order · SeeThenSend", isForEverybody: false },
  "/study": { title: "Six pretend orders · SeeThenSend", isForEverybody: false },
};
type Route = keyof typeof ROUTES;
const routes = Object.keys(ROUTES) as Route[];

/** Opens a page the way somebody with a demo store finds it, and tells the keys that must stay secret. */
async function visit(page: Page, request: APIRequestContext, route: Route): Promise<string[]> {
  const store = await openStore(request);
  const order = store.order(1006);
  await page.addInitScript((token) => localStorage.setItem("sts-workspace", token), store.token);
  const [link, key = ""] = order.shopper_url.split("#");
  const places: Partial<Record<Route, string>> = { "/store/orders": `/store/orders/${order.id}`, "/o": `${link}#${key}` };
  await page.goto(places[route] ?? route, { waitUntil: "networkidle" });
  return [store.token, key];
}

/** What a chat app or a search engine reads: the page as the server sends it, before any script has run. */
async function headOf(request: APIRequestContext, route: Route) {
  const place = route === "/store/orders" ? `${route}/${randomUUID()}` : route;
  const html = await (await request.get(place)).text();
  const read = (pattern: RegExp) => html.match(pattern)?.[1]?.replaceAll("&#x27;", "'") ?? null;
  return {
    title: read(/<title>([^<]+)</),
    canonical: read(/<link rel="canonical" href="([^"]+)"/),
    meta: (name: string) => read(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`)),
  };
}

test("the tab, an old browser and a phone's home screen all find an icon", async ({ page, request }) => {
  await page.goto("/");
  const icons = page.locator("link[rel=icon], link[rel=apple-touch-icon]");
  const found = await icons.evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  expect(found.map((href) => href.split("?")[0]).sort()).toEqual([
    expect.stringMatching(/^\/apple-icon/),
    "/favicon.ico",
    expect.stringMatching(/^\/icon/),
  ]);
  for (const href of found) {
    const answer = await request.get(href);
    expect(answer.ok(), href).toBe(true);
    expect(answer.headers()["content-type"], href).toMatch(/^image\//);
  }
});

for (const route of routes) {
  const { title, isForEverybody } = ROUTES[route];

  test(`${route} says what it is, and who may find it`, async ({ request }) => {
    const head = await headOf(request, route);
    expect(head.title).toBe(title);
    expect(head.meta("og:title")).toBe(title);
    expect(head.meta("description")?.length).toBeGreaterThan(20);
    expect(head.meta("og:description")).toBe(head.meta("description"));
    expect(head.meta("og:site_name")).toBe("SeeThenSend");
    expect(head.meta("robots")).toBe(isForEverybody ? null : "noindex");
    if (!isForEverybody) {
      expect(head.canonical).toBeNull();
      expect(head.meta("og:image")).toBeNull();
      return;
    }
    expect(new URL(head.canonical ?? "").pathname).toBe(route);
    expect(head.meta("twitter:card")).toBe("summary_large_image");
    expect(head.meta("og:image:alt")).toMatch(/^SeeThenSend/);
    expect([head.meta("og:image:width"), head.meta("og:image:height")]).toEqual(["1200", "630"]);
    const { pathname, search } = new URL(head.meta("og:image") ?? "");
    expect((await request.get(pathname + search)).headers()["content-type"]).toBe("image/png");
  });

  test(`${route} asks nobody else, tells no secret and comes to rest`, async ({ page, request }) => {
    const said: string[] = [];
    const strangers: string[] = [];
    page.on("console", (message) => said.push(message.text()));
    page.on("request", (asked) => {
      const url = new URL(asked.url());
      said.push(asked.url().replace(url.hash, ""));
      if (url.origin !== APP && !["data:", "blob:"].includes(url.protocol)) strangers.push(asked.url());
    });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const secrets = await visit(page, request, route);
    said.push(await page.title());
    expect(strangers).toEqual([]);
    // The repository is private, so a link to it opens an error.
    await expect(page.locator("a[href*='github.com']")).toHaveCount(0);
    // Loading the page behind a link ahead of time brings its large picture along.
    expect(said.some((text) => text.includes("/hero/")), "the pictures of the home page").toBe(route === "/");
    for (const secret of secrets) {
      expect(secret.length).toBeGreaterThan(20);
      expect(said.filter((text) => text.includes(secret))).toEqual([]);
    }
    const endless = await page.evaluate(
      () => document.getAnimations().filter(({ effect }) => effect?.getTiming().iterations === Infinity).length,
    );
    expect(endless).toBe(0);
    // The scenes of the home page belong to the scroll bar, not to the clock.
    if (route !== "/") await comesToRest(page);
  });

  for (const width of [390, 1440]) {
    test(`${route} keeps nobody out at ${width} px, and calls every AI picture one`, async ({ page, request }) => {
      await page.setViewportSize({ width, height: 900 });
      await visit(page, request, route);
      expect(await barriers(page)).toEqual([]);
      const unnamed = await page.locator("main img").evaluateAll((all) =>
        (all as HTMLImageElement[])
          .filter(({ alt }) => alt.startsWith("AI-generated"))
          // A list may say it once for all of its pictures.
          .filter((image) => !image.closest<HTMLElement>("section, main")?.innerText.includes("AI-generated"))
          .map(({ alt }) => alt),
      );
      expect(unnamed).toEqual([]);
    });
  }
}

test("the links people get in a chat do not tell too much", async ({ request }) => {
  const order = await headOf(request, "/o");
  expect(order.meta("description")).toBe("See what you ordered and tell the store whether to send it.");
  const study = await headOf(request, "/study");
  for (const text of [study.title, study.meta("description")]) expect(text).not.toMatch(/photo|picture|worn|try-on|sure/i);
});

test("search engines are shown the two pages for everybody", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toMatch(/^User-Agent: \*\nAllow: \/\n/);
  const map = robots.match(/^Sitemap: (\S+)$/m)?.[1] ?? "";
  const sitemap = await (await request.get(new URL(map).pathname)).text();
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url ?? "").pathname);
  expect(listed).toEqual(["/", "/evidence"]);
});
