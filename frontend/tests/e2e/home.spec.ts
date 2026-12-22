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

for (const width of [320, 1440]) {
  test(`starting fresh looks like going back to the demo store, at ${width} px`, async ({ page, request }) => {
    const { token } = await openStore(request);
    await page.addInitScript((key) => localStorage.setItem("sts-workspace", key), token);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const measured = (e: HTMLElement) => {
      const { color, backgroundColor, fontSize, fontWeight, paddingLeft } = getComputedStyle(e);
      const look = { color, backgroundColor, fontSize, fontWeight, paddingLeft, height: e.offsetHeight };
      return { look, left: e.offsetLeft, top: e.offsetTop, width: e.offsetWidth, icons: e.querySelectorAll("svg").length };
    };
    for (const part of ["#opening", "#open"]) {
      const back = await page.locator(part).getByRole("link", { name: "Back to your demo store" }).evaluate(measured);
      const fresh = await page.locator(part).getByRole("button", { name: "Start fresh" }).evaluate(measured);
      expect(fresh.look).toEqual(back.look);
      expect(fresh.icons).toBe(back.icons);
      // Where they do not fit next to each other, both are as wide as the place they stand in.
      if (width === 1440) expect(fresh.top).toBe(back.top);
      else expect([fresh.left, fresh.width]).toEqual([back.left, back.width]);
    }
  });
}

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
  await expect(row(page)).toContainText("Order 1005, Neha, Nashik");
  await expect(row(page)).toContainText("Waiting for Neha");
  await expect(phone(page).getByRole("status")).toHaveText("Held for you until tomorrow, 09:40");

  await phone(page).getByRole("radio", { name: "Teal" }).check();
  await expect(phone(page).getByRole("img")).toHaveAttribute("alt", /in teal$/);
  await expect(row(page)).toContainText("Festive cotton kurta in Maroon");
  await phone(page).getByRole("button", { name: "Send it in Teal" }).click();
  await expect(phone(page).getByRole("status")).toHaveText("Your answer: send it in Teal");
  await expect(phone(page).getByRole("heading", { name: "Thanks, Neha." })).toBeFocused();
  await expect(phone(page)).toContainText("Sent in Teal");
  await expect(row(page)).toContainText("Neha said send");
  await expect(row(page)).toContainText("Festive cotton kurta in Teal");

  await phone(page).getByRole("button", { name: "Start over" }).click();
  await expect(phone(page).getByRole("heading", { name: "Neha, shall we send it?" })).toBeFocused();
  await expect(phone(page).getByRole("radio", { name: "Maroon" })).toBeChecked();
  await expect(row(page)).toContainText("Waiting for Neha");

  await phone(page).getByRole("button", { name: "Cancel my order" }).click();
  await expect(phone(page).getByRole("heading", { name: "Thanks, Neha." })).toBeFocused();
  await expect(phone(page)).toContainText("There is nothing to pay.");
  await expect(row(page)).toContainText("Neha cancelled");
  expect(sent).toEqual([]);
});

test("the order in the opening is one that waits in every demo store", async ({ page, request }) => {
  const { number, status, message_sent_at, customer, product, current_variant, total_inr } = (await openStore(request)).order(1005);
  expect({ status, isAsked: message_sent_at !== null }).toEqual({ status: "on_hold", isAsked: true });
  await page.goto("/");
  await expect(row(page)).toContainText(`Order ${number}, ${customer.name.split(" ")[0]}, ${customer.city}`);
  await expect(row(page)).toContainText(product.title);
  // The colour that the try-on hits best comes first here, whichever of the two was ordered there.
  await expect(phone(page).getByRole("radio", { name: current_variant.color_name })).toBeVisible();
  await expect(row(page)).toContainText(`₹${total_inr.toLocaleString("en-IN")} cash on delivery`);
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
      shopPhoto: image.closest("article")?.innerText.includes("The shop photo is AI-generated too."),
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
  for (const { alt, file, shopPhoto } of pictures.filter((picture) => !worn.includes(picture))) {
    expect(alt, file).toMatch(/^AI-generated picture: .+ in \w+$/);
    expect(shopPhoto, file).toBe(true);
  }
  await expect(page.locator("#how")).toContainText("Every try-on is made with the Clothsy AI API.");
});

test.describe("the measurements", () => {
  const panel = (page: Page) => page.locator(".measured");
  const few = {
    latency: { n: 4, excluded: 0, p50_ms: null, p95_ms: null, min_ms: 12_000, max_ms: 30_000 },
    colour: { n: 4, median_de00: 2, match: 4, shifted: 0, shortened: 0, unmeasured: 0, threshold_de00: 8 },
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

for (const width of [390, 1440]) {
  test(`the bar makes room while somebody reads on, and comes back at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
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
}

for (const width of [390, 1440]) {
  test(`every link of the bar leads to its part, and the bar never covers the heading at ${width} px`, async ({ page }) => {
    const isBehindButton = width < 1024;
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.locator(".measured .bar")).toHaveCount(5);
    const bar = page.getByRole("banner");
    const button = bar.getByRole("button", { name: "Menu" });
    const links = bar.getByRole("navigation").getByRole("link");
    await expect(button).toHaveCount(isBehindButton ? 1 : 0);
    for (const i of [3, 0, 2, 1]) {
      if (isBehindButton) await button.click();
      await expect(links).toHaveCount(4);
      const part = await links.nth(i).getAttribute("href");
      await links.nth(i).click();
      if (isBehindButton) await expect(links).toHaveCount(0);
      const heading = page.locator(`${part} h2`);
      await expect(heading).toBeInViewport();
      // Whoever wants the bar turns round, and then it lies on top of the page.
      await page.evaluate(() => scrollBy({ top: -10, behavior: "instant" }));
      await expect.poll(() => bar.evaluate((it) => it.getBoundingClientRect().top)).toBe(0);
      const { top } = await heading.evaluate((it) => it.getBoundingClientRect().toJSON());
      expect(top).toBeGreaterThan(60);
      expect(top).toBeLessThan(300);
    }
  });
}

for (const path of ["/", "/evidence"]) {
  test(`on a phone the links of ${path} wait behind a button`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    const bar = page.getByRole("banner");
    const button = bar.getByRole("button", { name: "Menu" });
    const links = bar.getByRole("navigation").getByRole("link");
    await expect(links).toHaveCount(0);

    await button.click();
    await expect(links).toHaveCount(4);
    expect(await smallTargets(page)).toEqual([]);
    expect(await barriers(page)).toEqual([]);

    // The page behind it stays where it is.
    await page.mouse.move(195, 600);
    await page.mouse.wheel(0, 500);
    await page.keyboard.press("Tab");
    await expect(links.first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(links).toHaveCount(0);
    await expect(button).toBeFocused();
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });
}

test("an open menu closes when the screen is turned and the bar has room for the links", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto("/");
  const bar = page.getByRole("banner");
  await bar.getByRole("button", { name: "Menu" }).click();
  await page.setViewportSize({ width: 1180, height: 820 });
  const name = await bar.getByRole("link", { name: "SeeThenSend" }).boundingBox();
  const first = bar.getByRole("navigation").getByRole("link").first();
  await expect.poll(async () => (await first.boundingBox())?.x).toBeGreaterThan(name!.x + name!.width);
  await expect(bar).toBeInViewport({ ratio: 1 });
});

test("a question opens on its answer", async ({ page }) => {
  await page.goto("/");
  const answer = page.getByText("No. They can see the garment on a model and answer.");
  await expect(answer).toBeHidden();
  await page.getByText("Does the shopper need to upload a photo?").click();
  await expect(answer).toBeVisible();
});
