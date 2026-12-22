import type { Page } from "@playwright/test";
import type { Schema } from "../../lib/api/client";
import { barriers, comesToRest, expect, sidewaysOverflow, smallTargets, test } from "./app";

const measured = {
  latency: { n: 32, excluded: 2, p50_ms: 21_400, p95_ms: 38_000, min_ms: 11_600, max_ms: 61_000 },
  colour: { n: 32, median_de00: 3.1, match: 30, shifted: 2, shortened: 1, unmeasured: 2, threshold_de00: 8 },
  outcomes: { ready: 34, failed: { "engine-failed": 1, "result-lost": 1 } },
  updated_at: "2026-12-22T10:00:00Z",
} satisfies Schema<"TryOnEvidence">;

const arm = { answers: 24, send: 14, swap: 6, cancel: 4, mean_sureness: 4.5 };
const answered = {
  ready: true,
  consent: { version: "2026-12-22", text: "This is a short study." },
  ends_at: "2099-12-29T12:00:00Z",
  people_started: 14,
  people_completed: 12,
  arms: { text: { ...arm, mean_sureness: 3.2 }, listing: arm, worn: { ...arm, mean_sureness: 6.3 } },
  comparisons: [
    { a: "worn", b: "listing", mean_difference: 1.8, ci95: [0.9, 2.6], people: 12 },
    { a: "worn", b: "text", mean_difference: -0.1, ci95: [-0.6, 0.4], people: 12 },
  ],
  enough_people: true,
} satisfies Schema<"StudyResults">;

type Answers = { tryOns?: Schema<"TryOnEvidence">; study?: Schema<"StudyResults">; afterMs?: number };

/** The page, with these numbers instead of those of the test backend. */
async function open(page: Page, { tryOns = measured, study = answered, afterMs = 0 }: Answers = {}, path = "/evidence") {
  const answer = (url: string, json: object) =>
    page.route(url, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, afterMs));
      await route.fulfill({ json });
    });
  await answer("**/api/v1/evidence/tryons", tryOns);
  await answer("**/api/v1/experiment/results", study);
  await page.goto(path);
}

const part = (page: Page, id: string) => page.locator(`#${id}`);
const heading = (page: Page, id: string) => part(page, id).getByRole("heading", { level: 2 });
const table = (page: Page, id: string) => part(page, id).locator("[data-slot=report]");
const rows = (page: Page, id: string) =>
  table(page, id)
    .locator("dl > div")
    .evaluateAll((all) => all.map((row) => [...row.querySelectorAll("dt, dd:not([aria-hidden])")].map((cell) => cell.textContent?.replace("\u00a0", " "))));

test("every part begins with what was found, and says what it comes from", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Measurements");
  await expect(page.getByRole("main")).toContainText("Every try-on is made with the Clothsy AI API.");
  await expect(page.getByRole("main")).toContainText("Last try-on: 22 Dec 2026.");

  await expect(heading(page, "speed")).toHaveText("Speed. Half were ready in 21 s, 95 of 100 within 38 s.");
  await expect(table(page, "speed")).toContainText("32 runs");
  expect(await rows(page, "speed")).toEqual([
    ["Fastest", "12 s"],
    ["Half ready in", "21 s"],
    ["95 of 100 within", "38 s"],
    ["Slowest", "61 s"],
    ["Left out", "2"],
  ]);

  await expect(heading(page, "colour")).toHaveText("Colour. 30 of 32 kept the garment's colour.");
  expect(await rows(page, "colour")).toEqual([
    ["Kept the colour", "30"],
    ["Another colour", "2"],
    ["Sleeves too short", "1"],
    ["Half differ by less than", "3.1 ΔE00"],
    ["Set aside above", "8.0 ΔE00"],
    ["Could not be measured", "2"],
  ]);

  await expect(heading(page, "failed")).toHaveText("What failed. 2 of 36 did not finish.");
  expect(await rows(page, "failed")).toEqual([
    ["Finished", "34"],
    ["Render failed", "1"],
    ["Finished, but the picture could not be fetched", "1"],
  ]);
  await expect(part(page, "study")).toContainText("These are stated intentions about pretend orders, not real parcels.");
});

test("what the study found stands with how certain that is", async ({ page }) => {
  await open(page);
  await expect(heading(page, "study")).toHaveText(
    "The study. People were 1.8 points surer with the garment worn than with the shop photo.",
  );
  await expect(table(page, "study")).toContainText("12 people");
  const said = "24 answers: 14 send it, 6 another colour, 4 cancel";
  expect(await rows(page, "study")).toEqual([
    ["No picture", "3.2", said],
    ["The shop photo", "4.5", said],
    ["The garment worn", "6.3", said],
    ["Worn instead of the shop photo", "+1.80", "95% interval 0.90 to 2.60"],
    ["Worn instead of no picture", "−0.10", "95% interval −0.60 to 0.40, so no clear difference"],
  ]);
  await expect(part(page, "study")).toContainText("The study closes on 29 Dec 2099.");
});

test("too little to go by is called that, and gets no bar", async ({ page }) => {
  await open(page, {
    tryOns: {
      latency: { n: 4, excluded: 0, p50_ms: null, p95_ms: null, min_ms: 12_000, max_ms: 30_000 },
      colour: { n: 4, median_de00: 2, match: 4, shifted: 0, shortened: 0, unmeasured: 0, threshold_de00: 8 },
      outcomes: { ready: 4, failed: {} },
      updated_at: "2026-12-22T10:00:00Z",
    },
    study: { ...answered, people_completed: 4, comparisons: [], enough_people: false },
  });
  await expect(heading(page, "speed")).toHaveText("Speed. 4 runs so far, too few to say how long it takes.");
  await expect(heading(page, "study")).toHaveText("The study. 4 of 10 people so far. We compare at 10.");
  for (const id of ["speed", "colour"]) {
    expect((await rows(page, id)).slice(0, 2).map(([, value]) => value)).toEqual(Array(2).fill("Not enough runs yet."));
    await expect(table(page, id).locator(".bar")).toHaveCount(0);
  }
  expect((await rows(page, "study")).map(([, value]) => value)).toEqual(Array(3).fill("Not enough people yet."));
  await expect(table(page, "study").locator(".bar")).toHaveCount(0);
});

test("numbers that cannot be read are asked for again, and the study does not wait for them", async ({ page }) => {
  await open(page);
  await page.route("**/api/v1/evidence/tryons", (route) => route.abort());
  await page.reload();
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toHaveCount(1);
  await expect(alert).toContainText("We can't reach the service.");
  await expect(heading(page, "study")).toContainText("People were 1.8 points surer");

  await page.unroute("**/api/v1/evidence/tryons");
  await open(page, {}, page.url());
  await expect(heading(page, "speed")).toContainText("Half were ready");
});

test("a press asks again without loading the page anew", async ({ page }) => {
  let isDown = true;
  await page.route("**/api/v1/evidence/tryons", (route) => (isDown ? route.abort() : route.fulfill({ json: measured })));
  await page.goto("/evidence");
  const again = page.getByRole("main").getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible();
  isDown = false;
  await again.click();
  await expect(heading(page, "speed")).toContainText("Half were ready");
});

test("a service that is still waking up is explained", async ({ page }) => {
  await open(page, { afterMs: 3600 });
  await expect(page.getByRole("status")).toHaveText("Waking up the demo. This can take 15 seconds.");
  await expect(heading(page, "speed")).toContainText("Half were ready");
  await expect(page.getByRole("status")).toHaveCount(0);
});

test("whoever comes from the study arrives at its part, also when the numbers come late", async ({ page }) => {
  await open(page, { afterMs: 700 }, "/evidence#study");
  await expect(heading(page, "study")).toContainText("People were 1.8 points surer");
  await expect(heading(page, "study")).toBeInViewport();
  await expect(heading(page, "speed")).not.toBeInViewport();
});

test("the page tells what is compared, so it invites nobody to take part", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("contentinfo")).toBeVisible();
  await expect(page.locator("a[href='/study']")).toHaveCount(0);
});

test("the way here: from the home page, and from the store", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "See all measurements" }).click();
  await expect(page).toHaveURL("/evidence");
  await page.getByRole("banner").getByRole("link", { name: "SeeThenSend" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/store");
  await page.getByRole("navigation", { name: "Store" }).getByRole("link", { name: "Measurements" }).click();
  await expect(page).toHaveURL("/evidence");
});

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`everything fits at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await open(page);
    await expect(heading(page, "study")).toContainText("surer");
    expect(await sidewaysOverflow(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    expect(await smallTargets(page)).toEqual([]);
    expect(await barriers(page)).toEqual([]);
  });
}

test.describe("what moves", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  const scan = (page: Page, id: string) => table(page, id).getAttribute("data-scan");
  const drawn = (page: Page, id: string) =>
    table(page, id).locator(".bar").first().evaluate((bar) => bar.getBoundingClientRect().width);

  test("a line passes every table once, when it is seen, and the numbers can be read all the time", async ({ page }) => {
    await open(page);
    await expect(table(page, "speed")).toHaveAttribute("data-scan", "passes");
    expect(await scan(page, "study")).toBe("waiting");
    expect(await drawn(page, "study")).toBe(0);
    expect(
      await table(page, "study").locator("dd:not([aria-hidden])").evaluateAll((all) => all.map((value) => getComputedStyle(value).opacity)),
    ).toEqual(Array(10).fill("1"));

    await part(page, "study").scrollIntoViewIfNeeded();
    await table(page, "study").evaluate((panel) => panel.scrollIntoView({ block: "center" }));
    await expect(table(page, "study")).toHaveAttribute("data-scan", "passes");
    await comesToRest(page);
    expect(await drawn(page, "study")).toBeGreaterThan(50);
    // The jump went past this one, so it still has its turn.
    expect(await scan(page, "colour")).toBe("waiting");
    await table(page, "colour").scrollIntoViewIfNeeded();
    await expect(table(page, "colour")).toHaveAttribute("data-scan", "passes");
    await comesToRest(page);

    const again: string[] = [];
    await page.exposeFunction("tellMove", (name: string) => void again.push(name));
    await page.evaluate(() =>
      document.addEventListener("animationstart", ({ animationName }) => {
        (window as unknown as { tellMove: (name: string) => void }).tellMove(animationName);
      }),
    );
    for (const id of ["study", "speed", "colour"]) {
      await table(page, id).evaluate((panel) => panel.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(100);
    }
    expect(again).toEqual([]);
  });

  test("switched off, every bar is there at once", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("sts-motion", "off"));
    await open(page);
    await expect(heading(page, "study")).toContainText("surer");
    expect(await drawn(page, "study")).toBeGreaterThan(50);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
});
