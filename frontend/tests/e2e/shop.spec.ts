import type { Page } from "@playwright/test";
import {
  barriers,
  comesToRest,
  expect,
  fillStore,
  groundOf,
  movesOf,
  openAt,
  recordMoves,
  sidewaysOverflow,
  smallTargets,
  test,
} from "./app";

const tile = (page: Page, garment: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: garment }) });
const kurta = (page: Page) => tile(page, "Festive cotton kurta");
const tee = (page: Page) => tile(page, "Everyday crew tee");
const buy = (page: Page, colour: string) => page.getByRole("button", { name: `Order in ${colour}` });
const payment = (page: Page, name: string) => page.getByRole("group", { name: "Payment" }).getByRole("radio", { name });

test.describe("placing an order", () => {
  test("an order from the shop waits on the board", async ({ page, request }) => {
    await openAt(page, request, "/shop");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Place a cash-on-delivery order and watch it wait.");
    await expect(page).toHaveTitle("Shop · SeeThenSend");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      "Festive cotton kurta",
      "Everyday crew tee",
      "A-line midi dress",
      "Relaxed knit pullover",
    ]);
    await expect(kurta(page)).toContainText("₹1,299");
    await expect(payment(page, "Cash on delivery")).toBeChecked();

    await kurta(page).getByRole("radio", { name: "Maroon" }).check();
    await buy(page, "Maroon").click();
    const tape = kurta(page).getByRole("link", { name: "Order 1007 is held. Open it" });
    await expect(tape).toBeFocused();
    await expect(buy(page, "Maroon")).toHaveCount(0);

    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Festive cotton kurta in Maroon");
    const order = page.getByRole("region", { name: "Order 1007" });
    await expect(order.locator("[data-slot=status]")).toHaveText("Message not sent");
    await expect(page.getByRole("region", { name: "Orders", exact: true }).locator("li:has(img)")).toHaveCount(7);
  });

  test("an order that is not held goes straight out, and says why", async ({ page, request }) => {
    const store = await openAt(page, request, "/shop");
    await payment(page, "Paid online").check();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Place a paid order and watch it go straight out.");
    await buy(page, "Teal").click();
    await expect(kurta(page).getByRole("link")).toHaveText("Order 1007 goes straight out. It was paid online. Open it");

    const rules = await (await store.get("/store/settings")).json();
    expect((await store.put("/store/settings", { ...rules, hold_min_total_inr: 1000 })).status()).toBe(200);
    await payment(page, "Cash on delivery").check();
    await buy(page, "Rust").click();
    const tape = tee(page).getByRole("link");
    await expect(tape).toHaveText("Order 1008 goes straight out. It is below your hold limit. Open it");
    await tape.click();
    const order = page.getByRole("region", { name: "Order 1008" });
    await expect(order.locator("[data-slot=status]")).toHaveText("Not held");
    await expect(order.getByRole("list", { name: "What happened" })).toContainText("Not held");
    await expect(order.getByRole("list", { name: "What happened" })).not.toContainText("Released");
  });

  test("another colour or payment brings the button back", async ({ page, request }) => {
    await openAt(page, request, "/shop");
    await buy(page, "Teal").click();
    await expect(kurta(page)).toContainText("Order 1007 is held.");

    await kurta(page).getByRole("radio", { name: "Maroon" }).check();
    await expect(kurta(page)).not.toContainText("1007");
    await kurta(page).getByRole("radio", { name: "Teal" }).check();
    await buy(page, "Teal").click();
    await expect(kurta(page)).toContainText("Order 1008 is held.");

    await payment(page, "Paid online").check();
    await expect(buy(page, "Teal")).toBeVisible();
  });

  test("an answer that got lost never places an order twice", async ({ page, request }) => {
    const store = await openAt(page, request, "/shop");
    // The page itself asks once more when there was no answer at all.
    const accidents = ["no answer", "", "an error"];
    await page.route("**/api/v1/store/orders", async (route) => {
      const accident = route.request().method() === "POST" && accidents.shift();
      if (!accident) return route.fallback();
      // The order arrives, only the answer does not.
      await route.fetch();
      if (accident === "no answer") return route.abort();
      return route.fulfill({ status: 500, body: "" });
    });
    await buy(page, "Teal").click();
    await expect(kurta(page)).toContainText("Order 1007 is held.");

    await buy(page, "Rust").click();
    await expect(tee(page).getByRole("alert")).toHaveText("We're not sure that went through. Reload to check.");
    await expect(buy(page, "Rust")).toBeFocused();
    await buy(page, "Rust").click();
    await expect(tee(page)).toContainText("Order 1008 is held.");
    const { orders } = await (await store.get("/store/orders")).json();
    expect(orders).toHaveLength(8);
  });

  test("a full store gives way to a new one, right there", async ({ page, request }) => {
    const store = await openAt(page, request, "/shop");
    await expect(buy(page, "Teal")).toBeVisible();
    await fillStore(store);
    await buy(page, "Teal").click();
    await expect(kurta(page).getByRole("alert")).toContainText("This demo store is full. It holds 50 orders.");
    await kurta(page).getByRole("button", { name: "Start a new one" }).click();
    await expect(page.getByRole("alert").getByText("full")).toHaveCount(0);
    await expect(page).toHaveURL("/shop");
    await buy(page, "Teal").click();
    await expect(kurta(page)).toContainText("Order 1007 is held.");
  });
});

test.describe("looking at a garment", () => {
  test("it can be seen on a model, in every colour, and alone again", async ({ page, request }) => {
    await openAt(page, request, "/shop");
    const picture = kurta(page).getByRole("img");
    const caption = kurta(page).getByRole("figure");
    await expect(picture).toHaveAttribute("alt", "AI-generated picture: festive cotton kurta in teal");
    await expect(caption).toHaveText("AI-generated picture.");

    const see = kurta(page).getByRole("button", { name: "See it on a model" });
    await expect(see).toHaveAccessibleDescription("Festive cotton kurta");
    await see.click();
    await expect(picture).toHaveAttribute("alt", "AI-generated try-on: a model wearing the festive cotton kurta in teal");
    await expect(caption).toHaveText("AI-generated try-on.");
    await kurta(page).getByRole("radio", { name: "Maroon" }).check();
    await expect(picture).toHaveAttribute("alt", "AI-generated try-on: a model wearing the festive cotton kurta in maroon");

    await kurta(page).getByRole("button", { name: "See the garment alone" }).click();
    await expect(picture).toHaveAttribute("alt", "AI-generated picture: festive cotton kurta in maroon");
    await expect(caption).toHaveText("AI-generated picture.");
    await expect(tee(page).getByRole("img")).toHaveAttribute("alt", "AI-generated picture: everyday crew tee in rust");
    expect(await groundOf(tee(page).getByRole("img"))).toBe("cloth");
  });

  test("nobody is promised a model that was never recorded", async ({ page, request }) => {
    await page.route("**/api/v1/catalog", async (route) => {
      const response = await route.fetch();
      const catalog = await response.json();
      for (const variant of catalog.products[0].variants) variant.on_model = null;
      await route.fulfill({ response, json: catalog });
    });
    await openAt(page, request, "/shop");
    await expect(tee(page).getByRole("button", { name: "See it on a model" })).toBeVisible();
    await expect(kurta(page).getByRole("button", { name: "See it on a model" })).toHaveCount(0);
  });

  test("a shop that cannot be read can be asked again", async ({ page, request }) => {
    let isBroken = true;
    await page.route("**/api/v1/catalog", (route) => (isBroken ? route.abort() : route.continue()));
    await openAt(page, request, "/shop");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("We can't reach the service.");
    isBroken = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(buy(page, "Teal")).toBeVisible();
  });
});

test.describe("what moves", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("the garments arrive as one hand of cards, the first time only", async ({ page, request }) => {
    const moves = await recordMoves(page);
    await openAt(page, request, "/shop");
    await expect(buy(page, "Teal")).toBeVisible();
    await comesToRest(page);
    expect(await moves()).toMatchObject(Array(4).fill({ slot: "tile", duration: 1100, delay: 0 }));

    await page.reload();
    await expect(buy(page, "Teal")).toBeVisible();
    expect(await moves()).toEqual([]);
  });

  test("somebody who comes with the keyboard finds the cards in their places", async ({ page, request }) => {
    await openAt(page, request, "/shop");
    await buy(page, "Teal").focus();
    expect(await page.evaluate(() => document.getAnimations().filter(({ playState }) => playState === "running"))).toEqual([]);
  });

  test("an order pulls the tape, another look at the garment sweeps over it", async ({ page, request }) => {
    const moves = await recordMoves(page);
    await openAt(page, request, "/shop");
    await expect(buy(page, "Teal")).toBeVisible();
    await comesToRest(page);
    const before = (await moves()).length;

    await kurta(page).getByRole("button", { name: "See it on a model" }).click();
    await expect.poll(async () => movesOf(await moves(), "wipe")).toEqual([[420, 0]]);
    await comesToRest(page);
    await expect(kurta(page).getByRole("img")).toHaveCount(1);

    await buy(page, "Teal").click();
    await expect(kurta(page)).toContainText("Order 1007 is held.");
    const made = (await moves()).slice(before).map(({ slot }) => slot);
    expect(made).toEqual(["wipe-line", "wipe", "tape"]);
    expect(movesOf(await moves(), "tape")).toEqual([[420, 0]]);
    await comesToRest(page);
  });

  for (const [what, wait, isWaitedFor] of [["a picture on its way is waited for", 250, true], ["but not for long", 2500, false]] as const) {
    test(`${what}, before it sweeps over the one that is there`, async ({ page, request }) => {
      await openAt(page, request, "/shop");
      await expect(buy(page, "Teal")).toBeVisible();
      await comesToRest(page);
      await page.route("**/images/*model*", async (route) => {
        await new Promise((done) => setTimeout(done, wait));
        await route.continue();
      });
      await page.evaluate(() => {
        const empty: number[] = [];
        Object.assign(window, { empty });
        (function look(now) {
          const sheets = [...document.querySelectorAll("[data-slot=wipe]")].filter((sheet) => sheet.checkVisibility({ visibilityProperty: true }));
          if (sheets.some((sheet) => !sheet.querySelector("img")?.naturalWidth)) empty.push(now);
          requestAnimationFrame(look);
        })(0);
      });
      const pressed = Date.now();
      await kurta(page).getByRole("button", { name: "See it on a model" }).click();
      const seen = () => page.evaluate(() => (window as unknown as { empty: number[] }).empty.length);
      if (isWaitedFor) {
        await expect(kurta(page).getByRole("img", { name: /a model wearing/ })).toBeVisible();
        await expect(kurta(page).getByRole("img")).toHaveCount(1);
        expect(await seen()).toBe(0);
      } else {
        await expect.poll(seen).toBeGreaterThan(0);
        expect(Date.now() - pressed).toBeLessThan(1500);
      }
    });
  }
});

test.describe("on every screen", () => {
  for (const width of [320, 360, 768, 1024, 1440]) {
    test(`everything fits and can be pressed at ${width}`, async ({ page, request }) => {
      await page.setViewportSize({ width, height: 844 });
      await openAt(page, request, "/shop");
      await buy(page, "Teal").click();
      await payment(page, "Cash on delivery").focus();
      await buy(page, "Mustard").click();
      await expect(page.getByText("Order 1008 is held.")).toBeVisible();
      expect(await sidewaysOverflow(page)).toEqual([]);
      expect(await smallTargets(page)).toEqual([]);
      expect(await barriers(page)).toEqual([]);
      const columns = await page.getByRole("heading", { level: 2 }).evaluateAll(
        (titles) => new Set(titles.map((title) => title.getBoundingClientRect().left)).size,
      );
      expect(columns).toBe(width < 768 ? 2 : 4);
    });
  }
});
