import type { Page } from "@playwright/test";
import type { Schema } from "../../lib/api/client";
import { barriers, expect, openStore, sidewaysOverflow, smallTargets, test } from "./app";

const demo = (page: Page) => page.getByRole("main").getByRole("button", { name: "Try the demo" }).first();
const phone = (page: Page) => page.getByRole("region", { name: "The shopper's page, to try out" });
const row = (page: Page) => page.locator("[data-slot=sample-order]");

test("one press opens a demo store with six orders", async ({ page }) => {
  await page.goto("/");
  await demo(page).click();
  await expect(page).toHaveURL("/store");
  await expect(page.locator("[data-slot=row]")).toHaveCount(6);
});

test("whoever has a demo store goes back to it, or starts a fresh one", async ({ page, request }) => {
  const { token } = await openStore(request);
  await page.addInitScript((key) => {
    if (!localStorage.getItem("sts-workspace")) localStorage.setItem("sts-workspace", key);
  }, token);
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "Back to your demo store" }).first().click();
  await expect(page).toHaveURL("/store");
  await expect(page.locator("[data-slot=row]")).toHaveCount(6);
  expect(await page.evaluate(() => localStorage.getItem("sts-workspace"))).toBe(token);

  await page.goto("/");
  await page.getByRole("main").getByRole("button", { name: "Start fresh" }).first().click();
  await expect(page).toHaveURL("/store");
  await expect(page.locator("[data-slot=row]")).toHaveCount(6);
  expect(await page.evaluate(() => localStorage.getItem("sts-workspace"))).not.toBe(token);
});

test("a demo store that could not be opened is explained, and can be tried again", async ({ page }) => {
  await page.goto("/");
  await page.route("**/api/v1/workspaces", (route) => route.abort());
  await demo(page).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(/connection/);
  await expect(demo(page)).toBeFocused();
  await page.unroute("**/api/v1/workspaces");
  await demo(page).click();
  await expect(page).toHaveURL("/store");
});

test("the opening shows the whole idea, and sends nothing", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (request) => request.method() !== "GET" && sent.push(request.url()));
  await page.goto("/");
  await expect(row(page)).toContainText("Order 1002, Meera, Pune");
  await expect(row(page)).toContainText("Waiting for Meera");
  await expect(phone(page).getByRole("status")).toHaveText("Held for you until tomorrow, 09:40");

  await phone(page).getByRole("radio", { name: "Sage" }).check();
  await expect(phone(page).getByRole("img")).toHaveAttribute("alt", /in sage$/);
  await expect(row(page)).toContainText("Relaxed knit pullover in Plum");
  await phone(page).getByRole("button", { name: "Send it in Sage" }).click();
  await expect(phone(page).getByRole("status")).toHaveText("Your answer: send it in Sage");
  await expect(phone(page).getByRole("heading", { name: "Thanks, Meera." })).toBeFocused();
  await expect(phone(page)).toContainText("Sent in Sage");
  await expect(row(page)).toContainText("Meera said send");
  await expect(row(page)).toContainText("Relaxed knit pullover in Sage");

  await phone(page).getByRole("button", { name: "Start over" }).click();
  await expect(phone(page).getByRole("heading", { name: "Meera, shall we send it?" })).toBeFocused();
  await expect(phone(page).getByRole("radio", { name: "Plum" })).toBeChecked();
  await expect(row(page)).toContainText("Waiting for Meera");

  await phone(page).getByRole("button", { name: "Cancel my order" }).click();
  await expect(phone(page).getByRole("heading", { name: "Thanks, Meera." })).toBeFocused();
  await expect(phone(page)).toContainText("There is nothing to pay.");
  await expect(row(page)).toContainText("Meera cancelled");
  expect(sent).toEqual([]);
});

for (const width of [320, 360, 390, 768, 1024, 1440]) {
  test(`everything fits at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await page.goto("/");
    // The line through a claim is drawn a little past both of its ends.
    expect((await sidewaysOverflow(page)).filter((html) => !html.includes('class="claim'))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    expect(await smallTargets(page)).toEqual([]);
  });
}

for (const width of [390, 1440]) {
  test(`nothing keeps anybody out at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    expect(await barriers(page)).toEqual([]);
  });
}

test("every AI picture is called one, and stands with its caption", async ({ page }) => {
  await page.goto("/");
  const pictures = await page.locator("main img").evaluateAll((all) =>
    (all as HTMLImageElement[]).map((image) => ({
      alt: image.alt,
      file: new URL(image.src).pathname,
      caption: image.closest("section")?.innerText.match(/AI-generated try-on\. The real fit may differ\.|Pictures are AI-generated try-ons\./)?.[0],
    })),
  );
  const worn = pictures.filter(({ file }) => file.endsWith("-worn.jpg"));
  expect(worn.length).toBeGreaterThan(8);
  // The same picture lies twice in "How it works", once without its colour. Only one of them is read out.
  expect(worn.filter(({ alt }) => !alt).length).toBe(1);
  for (const { alt, file, caption } of worn) {
    if (alt) expect(alt, file).toMatch(/^AI-generated try-on: /);
    expect(caption, file).toBeTruthy();
  }
  for (const { alt, file } of pictures.filter((picture) => !worn.includes(picture))) {
    expect(alt, file).toMatch(/^[A-Z].* in \w+$/);
    expect(alt, file).not.toContain("AI-generated");
  }
});

test.describe("the measurements", () => {
  const panel = (page: Page) => page.locator(".measured");
  const few = {
    latency: { n: 4, excluded: 0, p50_ms: null, p95_ms: null, min_ms: 12_000, max_ms: 30_000 },
    colour: { n: 4, median_de00: 2, match: 4, shifted: 0, unmeasured: 0, threshold_de00: 8 },
    outcomes: { ready: 4, failed: {} },
    updated_at: "2026-12-22T10:00:00Z",
  } satisfies Schema<"TryOnEvidence">;

  test("say how many runs they come from", async ({ page }) => {
    await page.goto("/");
    await expect(panel(page).getByRole("definition")).toHaveCount(5);
    await expect(panel(page)).toContainText(/Until the picture is there\s*\d+ runs/);
    await expect(panel(page)).toContainText(/Kept the colour\s*\d+ of \d+/);
    await expect(panel(page)).toHaveAttribute("aria-busy", "false");
  });

  test("are not claimed when there are too few runs", async ({ page }) => {
    await page.route("**/api/v1/evidence/tryons", (route) => route.fulfill({ json: few }));
    await page.goto("/");
    await expect(panel(page).getByRole("definition")).toHaveText(Array(5).fill("Not enough runs yet."));
    await expect(panel(page)).toContainText(/Until the picture is there\s*4 runs/);
    await expect(panel(page).locator(".bar")).toHaveCount(0);
  });

  test("may be missing without taking anything else away", async ({ page }) => {
    await page.route("**/api/v1/evidence/tryons", (route) => route.abort());
    await page.goto("/");
    await expect(panel(page)).toHaveText("We can't read the measurements right now.");
    await demo(page).click();
    await expect(page).toHaveURL("/store");
  });
});

test("the bar of a phone makes room while somebody reads on, and comes back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".measured .bar")).toHaveCount(5);
  const bar = page.getByRole("banner");
  await expect(bar).toBeInViewport();
  await page.evaluate(() => scrollBy(0, 900));
  await expect(bar).not.toBeInViewport();
  await page.evaluate(() => scrollBy(0, -60));
  await expect(bar).toBeInViewport();
  await page.evaluate(() => scrollBy(0, 400));
  await expect(bar).not.toBeInViewport();
  await bar.getByRole("button", { name: "Try the demo" }).focus();
  await expect(bar).toBeInViewport();
});

test("a question opens on its answer", async ({ page }) => {
  await page.goto("/");
  const answer = page.getByText("No. They can see the garment on a model and answer.");
  await expect(answer).toBeHidden();
  await page.getByText("Does the shopper need to upload a photo?").click();
  await expect(answer).toBeVisible();
});
