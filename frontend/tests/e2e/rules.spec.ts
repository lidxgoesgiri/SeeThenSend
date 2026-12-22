import type { Page } from "@playwright/test";
import { barriers, comesToRest, expect, openAt, recordMoves, sidewaysOverflow, smallTargets, test } from "./app";

const limit = (page: Page) => page.getByLabel(/^Hold cash on delivery orders of/);
const wait = (page: Page) => page.getByLabel(/^Wait .*for an answer/);
const silence = (page: Page) => page.getByLabel(/^If nobody answers/);
const refused = (page: Page) => page.getByLabel(/^Count a refused parcel as/);
const save = (page: Page) => page.getByRole("button", { name: "Save rules" });
const saved = (page: Page) => page.getByRole("status").filter({ hasText: "Saved" });

test("four sentences hold the rules of the store, and keep what is saved", async ({ page, request }) => {
  const store = await openAt(page, request, "/store/rules");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rules");
  await expect(page).toHaveTitle("Rules · SeeThenSend");
  await expect(limit(page)).toHaveValue("0");
  await expect(wait(page)).toHaveValue("1440");
  await expect(wait(page).locator("option:checked")).toHaveText("24 hours");
  await expect(silence(page).locator("option:checked")).toHaveText("keep holding and tell me");
  await expect(refused(page)).toHaveValue("160");
  await expect(refused(page)).toHaveAccessibleDescription("Your estimate. It is only used to add up savings.");

  await limit(page).fill("1,000");
  await wait(page).selectOption("2 days");
  await silence(page).selectOption("send it anyway");
  await refused(page).fill("200");
  await expect(saved(page)).toHaveCount(0);
  await save(page).click();
  await expect(saved(page)).toBeVisible();
  await expect(save(page)).toBeFocused();
  const rules = { hold_min_total_inr: 1000, answer_window_minutes: 2880, no_answer_action: "release", rto_cost_inr: 200 };
  expect(await (await store.get("/store/settings")).json()).toEqual(rules);

  await wait(page).selectOption("1 hour");
  await expect(saved(page), "it says nothing about what is not saved yet").toHaveCount(0);

  await page.reload();
  await expect(limit(page)).toHaveValue("1000");
  await expect(wait(page).locator("option:checked")).toHaveText("2 days");
  await expect(saved(page)).toHaveCount(0);
});

test("what the savings count on changes the sentence on the board", async ({ page, request }) => {
  await openAt(page, request, "/store/rules");
  await refused(page).fill("250");
  await save(page).click();
  await expect(saved(page)).toBeVisible();
  await page.getByRole("link", { name: "Orders" }).click();
  await expect(page.getByText("about ₹250 saved if a refused parcel costs ₹250.")).toBeVisible();
});

test("sending or cancelling without an answer also reaches the orders that are late already", async ({ page, request }) => {
  await openAt(page, request, "/store/rules");
  const warning = page.getByText("This also applies to orders already past their time.");
  await expect(warning).toHaveCount(0);
  for (const [choice, isWarned] of [["send it anyway", 1], ["cancel it", 1], ["keep holding and tell me", 0]] as const) {
    await silence(page).selectOption(choice);
    await expect(warning).toHaveCount(isWarned);
  }
  await silence(page).selectOption("cancel it");
  await expect(silence(page)).toHaveAccessibleDescription("This also applies to orders already past their time.");
});

test("an amount that cannot be used is marked and stays on the screen", async ({ page, request }) => {
  const store = await openAt(page, request, "/store/rules");
  await limit(page).fill("a lot");
  await refused(page).fill("20000");
  await save(page).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Check the marked fields.");
  await expect(limit(page)).toHaveAttribute("aria-invalid", "true");
  await expect(limit(page)).toHaveAccessibleDescription("Use a whole amount from ₹0 to ₹10,00,000.");
  await expect(refused(page)).toHaveAccessibleDescription(/Use a whole amount from ₹0 to ₹10,000\.$/);
  await expect(limit(page)).toHaveValue("a lot");
  await expect(saved(page)).toHaveCount(0);

  await limit(page).fill("");
  await refused(page).fill("300");
  await save(page).click();
  await expect(limit(page), "nothing is not the same as ₹0").toHaveAttribute("aria-invalid", "true");
  await expect(refused(page)).not.toHaveAttribute("aria-invalid", "true");
  await limit(page).fill("500");
  await page.keyboard.press("Enter");
  await expect(saved(page)).toBeVisible();
  expect(await (await store.get("/store/settings")).json()).toMatchObject({ hold_min_total_inr: 500, rto_cost_inr: 300 });
});

test("a waiting time that is not in the list is kept", async ({ page, request }) => {
  const store = await openAt(page, request, "/store/rules");
  const rules = await (await store.get("/store/settings")).json();
  expect((await store.put("/store/settings", { ...rules, answer_window_minutes: 100 })).status()).toBe(200);
  await page.reload();
  await expect(wait(page).locator("option:checked")).toHaveText("100 minutes");
});

test("an expired store gives way to a new one, and the rules stay open", async ({ page, request }) => {
  const store = await openAt(page, request, "/shop");
  await page.route("**/api/v1/store/settings", (route) =>
    route.request().headers().authorization === `Bearer ${store.token}`
      ? route.fulfill({
          status: 401,
          contentType: "application/problem+json",
          body: JSON.stringify({ type: "/problems/unauthorized", title: "Unauthorized", status: 401, detail: "" }),
        })
      : route.continue(),
  );
  await page.getByRole("link", { name: "Rules" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This demo store has expired.");
  await page.getByRole("button", { name: "Start a new one" }).click();
  await expect(refused(page)).toHaveValue("160");
  await expect(page).toHaveURL("/store/rules");
});

test.describe("what moves", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("the stamp comes down when the rules are saved, and the paper gives way", async ({ page, request }) => {
    const moves = await recordMoves(page);
    await openAt(page, request, "/store/rules");
    await refused(page).fill("200");
    expect(await moves()).toEqual([]);
    for (const times of [1, 2]) {
      await save(page).click();
      await expect.poll(async () => (await moves()).length).toBe(2 * times);
      await expect(saved(page)).toBeVisible();
      await comesToRest(page);
    }
    expect(await moves()).toMatchObject([
      { slot: "stamp", duration: 360, delay: 0 },
      { slot: "save", duration: 140, delay: 350 },
      { slot: "stamp", duration: 360, delay: 0 },
      { slot: "save", duration: 140, delay: 350 },
    ]);
  });
});

for (const width of [320, 390, 768, 1440]) {
  test(`everything fits and can be pressed at ${width}`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 844 });
    await openAt(page, request, "/store/rules");
    await silence(page).selectOption("send it anyway");
    await limit(page).fill("1000001");
    await save(page).click();
    await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    for (const amount of [limit(page), refused(page)]) {
      expect(await amount.evaluate((field) => field.scrollWidth - field.clientWidth), "every digit is seen").toBeLessThanOrEqual(0);
    }
    expect(await sidewaysOverflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await barriers(page)).toEqual([]);
  });
}
