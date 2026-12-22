import type { Page } from "@playwright/test";
import { barriers, expect, fillStore, openBoard, sidewaysOverflow, smallTargets, test } from "./app";
import type { Schema } from "../../lib/api/client";
import { takePhoto } from "./camera";

const list = (page: Page) => page.getByRole("region", { name: "Orders", exact: true });
const detail = (page: Page) => page.getByRole("region", { name: /^Order \d+$/ });
const phone = (page: Page) => page.getByRole("region", { name: "Shopper's phone" });
const status = (page: Page) => detail(page).locator("[data-slot=status]");
const log = (page: Page) => detail(page).getByRole("list", { name: "What happened" });
const button = (page: Page, name: string) => detail(page).getByRole("button", { name });

/** From the message to the page on the shopper's phone. */
async function openOnPhone(page: Page) {
  await button(page, "Prepare the message").click();
  await phone(page).getByRole("button", { name: "Open the link" }).click();
  await expect(phone(page).getByRole("heading", { name: /, shall we send it\?$/ })).toBeVisible();
}

test.describe("the store and the shopper on one screen", () => {
  test("the answer on the phone turns the order in the store", async ({ page, request }) => {
    const asked: string[] = [];
    page.on("request", (sent) => void (sent.url().includes("/shopper/") && asked.push(sent.url())));
    await openBoard(page, request, 1006);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("A-line midi dress in Cobalt");
    await expect(status(page)).toHaveText("Message not sent");
    await expect(detail(page).getByText("Ritu Chawla, House 61, Mill Side Avenue, Ludhiana")).toBeVisible();
    await expect(detail(page).getByText("₹1,799 cash on delivery")).toBeVisible();
    await expect(phone(page)).toContainText("Nothing yet. Ritu gets the link when you prepare the message.");
    await expect(log(page).getByRole("listitem")).toHaveCount(2);
    expect(asked).toEqual([]);

    await button(page, "Prepare the message").click();
    await expect(detail(page).getByText(/^Hi Ritu, your A-line midi dress in cobalt is ready to go/)).toBeFocused();
    await expect(status(page)).toHaveText("Waiting for Ritu");
    await expect(log(page).getByRole("listitem").last()).toContainText("You prepared the message");
    await expect(log(page)).not.toContainText("opened it");
    expect(asked).toEqual([]);
    expect(await sidewaysOverflow(page)).toEqual([]);

    await phone(page).getByRole("button", { name: "Open the link" }).click();
    await expect(phone(page).getByRole("heading", { name: "Ritu, shall we send it?" })).toBeVisible();
    await expect(log(page).getByRole("listitem").last()).toContainText("Ritu opened it");

    // Cause and effect stand next to each other, without scrolling.
    await expect(status(page)).toBeInViewport({ ratio: 1 });
    await phone(page).getByRole("radio", { name: "Mustard" }).check();
    await expect(phone(page).getByRole("link", { name: "See what the store sees" }), "it stands next to it").toHaveCount(0);
    const send = phone(page).getByRole("button", { name: "Send it in Mustard" });
    await expect(send).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => scrollY)).toBe(0);

    const answered = page.waitForResponse("**/api/v1/shopper/answer");
    await send.click();
    await answered;
    await expect(status(page)).toHaveText("Ritu said send", { timeout: 2000 });
    await expect(list(page).getByRole("link", { name: /A-line midi dress.*Mustard.*Ritu said send/ })).toBeVisible({ timeout: 2000 });
    await expect(log(page).getByRole("listitem").nth(-2)).toContainText("Changed from Cobalt to Mustard");
    await expect(log(page).getByRole("listitem").last()).toContainText("Released by Ritu");
    await expect(detail(page).getByText("₹1,799 cash on delivery")).toBeVisible();
    await expect(detail(page).getByText("Pack the Mustard one. No courier is connected in this demo.")).toBeVisible();
    await expect(phone(page).getByRole("heading", { name: "Thanks, Ritu." })).toBeFocused();

    await page.reload();
    await expect(status(page)).toHaveText("Ritu said send");
    await expect(phone(page).getByRole("heading", { name: "Thanks, Ritu." })).toBeVisible();
    await expect(detail(page).getByRole("button")).toHaveCount(0);
  });

  test("a wrong address comes back to the store, and the shopper can still answer", async ({ page, request }) => {
    await openBoard(page, request, 1006);
    await openOnPhone(page);
    await phone(page).getByRole("button", { name: "My address is wrong" }).click();
    await expect(status(page)).toHaveText("Address to check");
    await expect(detail(page).getByText("Ritu says the address is wrong. Check it with them, then release or cancel.")).toBeVisible();
    await expect(log(page).getByRole("listitem").last()).toContainText("Ritu said the address is wrong");
    await phone(page).getByRole("button", { name: "Send it in Cobalt" }).click();
    await expect(status(page)).toHaveText("Ritu said send");
  });

  test("the store can release without an answer, after a question", async ({ page, request }) => {
    await openBoard(page, request, 1003);
    await expect(status(page)).toHaveText("No answer yet");
    await expect(detail(page).getByText("No answer by the deadline. Send the message again, release, or cancel.")).toBeVisible();
    const release = button(page, "Release now");
    await release.click();
    const question = page.getByRole("alertdialog", { name: "Send this parcel without an answer?" });
    await expect(question).toContainText("You can't undo this.");
    // Enter pressed once too often keeps things as they are.
    await expect(question.getByRole("button", { name: "Keep holding" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(question).toBeHidden();
    await expect(release).toBeFocused();
    await expect(status(page)).toHaveText("No answer yet");
    await release.click();
    await question.getByRole("button", { name: "Release it" }).click();
    await expect(status(page)).toHaveText("Released by you");
    await expect(detail(page).getByText(/^Pack the (Maroon|Teal) one\. No courier is connected in this demo\.$/)).toBeFocused();
    await expect(log(page).getByRole("listitem").last()).toContainText("Released by you");
    await expect(phone(page).getByRole("heading", { name: "The store sent this order." })).toBeVisible();
  });

  test("the store can cancel, and the phone that is open says so", async ({ page, request }) => {
    await openBoard(page, request, 1005);
    await expect(phone(page).getByRole("heading", { name: "Neha, shall we send it?" })).toBeVisible();
    await button(page, "Cancel order").click();
    const question = page.getByRole("alertdialog", { name: "Cancel order 1005?" });
    await question.getByRole("button", { name: "Cancel order" }).click();
    await expect(status(page)).toHaveText("Cancelled by you");
    await expect(detail(page).getByText("Nothing to pack. The parcel stays with you.")).toBeFocused();
    await expect(phone(page).getByRole("heading", { name: "The store cancelled this order." })).toBeVisible();
    await expect(phone(page).getByRole("button", { name: /^Send it/ })).toHaveCount(0);
  });

  test("an answer from another device arrives on both sides", async ({ page, request }) => {
    const store = await openBoard(page, request, 1005);
    await expect(phone(page).getByRole("heading", { name: "Neha, shall we send it?" })).toBeVisible();
    const token = new URL(store.order(1005).shopper_url).hash.slice(1);
    const answered = await request.post("/api/v1/shopper/answer", {
      headers: { authorization: `Bearer ${token}` },
      data: { answer: "cancel" },
    });
    expect(answered.status()).toBe(200);
    await expect(status(page)).toHaveText("Neha cancelled", { timeout: 8000 });
    await expect(phone(page).getByRole("heading", { name: "Thanks, Neha." })).toBeVisible();
  });

  test("the store knows that a preview was made, but never shows it", async ({ page, request }) => {
    await openBoard(page, request, 1006);
    await openOnPhone(page);
    await phone(page).getByRole("button", { name: "See it on me" }).click();
    await phone(page).getByLabel("Choose a photo").setInputFiles(await takePhoto(page));
    await phone(page).getByRole("checkbox").check();
    await phone(page).getByRole("button", { name: "Make my preview" }).click();
    await expect(detail(page).getByText("Ritu tried it on")).toBeVisible({ timeout: 15_000 });
    await expect(log(page)).toContainText("Preview ready");
    await expect(phone(page).getByRole("img", { name: /on your photo/ })).toBeVisible();
    const pictures = page.locator("img[src*='exp=']");
    await expect(phone(page).locator("img[src*='exp=']")).toHaveCount(await pictures.count());
  });

  test("the message can be copied, sent by chat and read again after a reload", async ({ page, request, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const store = await openBoard(page, request, 1006);
    await button(page, "Prepare the message").click();
    const { shopper_url } = store.order(1006);
    await button(page, "Copy message").click();
    await expect(button(page, "Copied")).toBeVisible();
    await expect(button(page, "Copy message")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(shopper_url);

    const chat = detail(page).getByRole("link", { name: "Send by chat" });
    await expect(chat).toHaveAttribute("target", "_blank");
    expect(decodeURIComponent((await chat.getAttribute("href")) ?? "")).toContain(shopper_url);
    await expect(detail(page).getByText("Opens your chat app with the text filled in. You choose who gets it.")).toBeVisible();

    await page.reload();
    await expect(detail(page).getByText(/^Hi Ritu/)).toBeVisible();
    await expect(button(page, "Prepare the message")).toHaveCount(0);
  });

  for (const width of [390, 1440]) {
    test(`a second press in the same place does not lead out of the demo at ${width}`, async ({ page, request }) => {
      await page.setViewportSize({ width, height: 844 });
      await openBoard(page, request, 1006);
      const place = await button(page, "Prepare the message").boundingBox();
      await button(page, "Prepare the message").click();
      await expect(detail(page).getByRole("link", { name: "Send by chat" })).toBeVisible();
      const next = await page.evaluate(
        ({ x, y, width, height }) => document.elementFromPoint(x + width / 2, y + height / 2)?.closest("a, button")?.textContent ?? "",
        place!,
      );
      expect(next).not.toContain("Send by chat");
    });
  }

  test("a browser that keeps the clipboard to itself says what to do instead", async ({ page, request }) => {
    await page.addInitScript(() => {
      navigator.clipboard.writeText = () => Promise.reject(new DOMException("no", "NotAllowedError"));
    });
    await openBoard(page, request, 1005);
    await button(page, "Copy message").click();
    await expect(detail(page).getByText("Copying didn't work. Select the text instead.")).toBeVisible();
  });
});

test("one sentence says what the messages changed, and an answer changes it", async ({ page, request }) => {
  await openBoard(page, request, 1005);
  const summary = list(page).getByText("Example data").locator("..");
  await expect(summary).toBeVisible();
  await expect(summary).toHaveText(
    "2 of 5 messages answered, usually after 18 minutes. 1 parcel not sent, about ₹160 saved if a refused parcel costs ₹160. Example data",
  );
  await phone(page).getByRole("button", { name: "Cancel my order" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel my order" }).click();
  await expect(summary).toContainText("3 of 5 messages answered, usually after ", { timeout: 3000 });
  await expect(summary).toContainText("2 parcels not sent, about ₹320 saved if a refused parcel costs ₹160. Example data");
});

test.describe("getting to an order", () => {
  test("one press opens a demo store with six orders", async ({ page }) => {
    await page.goto("/store");
    await page.getByRole("button", { name: "Try the demo" }).click();
    await expect(list(page).locator("li:has(img)")).toHaveCount(6);
    await page.reload();
    await expect(list(page).locator("li:has(img)")).toHaveCount(6);
  });

  test("a store that ran out gives way to a new one", async ({ page, request }) => {
    const store = await openBoard(page, request);
    await expect(list(page).locator("li:has(img)")).toHaveCount(6);
    let isExpired = true;
    await page.route("**/api/v1/store/**", (route) =>
      isExpired && route.request().headers().authorization === `Bearer ${store.token}`
        ? route.fulfill({
            status: 401,
            contentType: "application/problem+json",
            body: JSON.stringify({ type: "/problems/unauthorized", title: "Unauthorized", status: 401, detail: "" }),
          })
        : route.continue(),
    );
    await page.goto(`/store/orders/${store.order(1006).id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This demo store has expired.");
    await page.getByRole("button", { name: "Start a new one" }).click();
    await expect(list(page).locator("li:has(img)")).toHaveCount(6);
    await expect(page).toHaveURL("/store");
    isExpired = false;
  });

  test("the list sorts by whose turn it is, and its tabs survive going back", async ({ page, request }) => {
    await openBoard(page, request);
    const rows = list(page).locator("li:has(img)");
    await expect(rows).toContainText(["Ritu", "Priya", "Divya", "Neha", "Sana", "Meera"]);
    const tabs = page.getByRole("navigation", { name: "Which orders" });
    await expect(tabs.getByRole("link")).toHaveText(["All 6", "Your turn 3", "Waiting 1", "Done 2"]);
    await tabs.getByRole("link", { name: "Done 2" }).click();
    await expect(rows).toContainText(["Sana", "Meera"]);
    await expect(tabs.getByRole("link", { name: "Done 2" })).toHaveAttribute("aria-current", "page");
    await rows.getByRole("link", { name: /Sana/ }).click();
    await expect(page.getByRole("heading", { name: "Relaxed knit pullover in Sage" })).toBeFocused();
    await expect(rows).toHaveCount(2);
    await page.goBack();
    await page.goBack();
    await expect(rows).toHaveCount(6);
    await expect(page).toHaveURL("/store");
  });

  test("an order that is not here leads back to the list", async ({ page, request }) => {
    await openBoard(page, request);
    await page.goto("/store/orders/00000000-0000-4000-8000-000000000000");
    const problem = page.getByRole("heading", { level: 1 });
    await expect(problem).toHaveText("We can't find that order.");
    const [found, orders] = await Promise.all([problem.boundingBox(), list(page).boundingBox()]);
    expect(found?.x, "it stands where the order would").toBeCloseTo((orders?.x ?? 0) + (orders?.width ?? 0) + 24 + 16, 0);
    await page.getByRole("link", { name: "See all orders" }).click();
    await expect(page).toHaveURL("/store");
  });

  test("the store's key stays out of the address, the title and the console", async ({ page, request }) => {
    const said: string[] = [];
    page.on("console", (message) => said.push(message.text()));
    const store = await openBoard(page, request, 1006);
    await openOnPhone(page);
    const shopper = new URL(store.order(1006).shopper_url).hash.slice(1);
    for (const secret of [store.token, shopper]) {
      expect(page.url()).not.toContain(secret);
      expect(await page.title()).not.toContain(secret);
      expect(said.join("\n")).not.toContain(secret);
    }
    await expect(page).toHaveTitle(/^Order 1006/);
  });
});

/** What the backend answers, changed on its way to the page. */
async function change<Answer>(page: Page, path: string | RegExp, changed: (answer: Answer) => Answer) {
  await page.route(path, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: changed(await response.json()) });
  });
}

test.describe("more or less than usual", () => {
  // The last answer may still be on its way when a test ends.
  test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

  test("a full store: the last order opens without losing the place in the list", async ({ page, request }) => {
    const store = await openBoard(page, request);
    await fillStore(store);
    await page.reload();
    const rows = list(page).locator("li:has(img)");
    await expect(rows).toHaveCount(50);
    await expect(page.getByRole("link", { name: "All 50" })).toBeVisible();

    const last = rows.last().getByRole("link");
    await last.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => scrollY);
    expect(before).toBeGreaterThan(1000);
    await last.click();
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => scrollY)).toBe(before);
  });

  test("long names keep to their places", async ({ page, request }) => {
    const longest = "Thiruvenkatasamy Balasubramaniam-Krishna";
    expect(longest).toHaveLength(40);
    const lengthen = <Order extends Schema<"Order">>(order: Order): Order => ({
      ...order,
      shopper_tried_on: true,
      customer: { ...order.customer, name: longest },
      product: { ...order.product, title: "Hand-embroidered festive cotton kurta set" },
    });
    await change<Schema<"OrderList">>(page, "**/api/v1/store/orders", ({ orders }) => ({ orders: orders.map(lengthen) }));
    await change<Schema<"OrderDetail">>(page, /\/api\/v1\/store\/orders\/[^/]+$/, lengthen);
    await change<Schema<"ShopperOrder">>(page, "**/api/v1/shopper/order", (order) => ({ ...order, first_name: "Thiruvenkatasamy" }));
    const store = await openBoard(page, request);
    for (const width of [320, 360, 768, 1280, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/store");
      await expect(list(page).getByText("Thiruvenkatasamy said send")).toBeVisible();
      expect(await sidewaysOverflow(page), `the list at ${width}`).toEqual([]);
      await page.goto(`/store/orders/${store.order(1005).id}`);
      await expect(status(page)).toHaveText("Waiting for Thiruvenkatasamy");
      await expect(log(page).getByRole("listitem").first()).toBeVisible();
      expect(await sidewaysOverflow(page), `an order at ${width}`).toEqual([]);
    }
  });

  test("a store without orders says so", async ({ page, request }) => {
    await change<Schema<"OrderList">>(page, "**/api/v1/store/orders", () => ({ orders: [] }));
    await openBoard(page, request);
    await expect(list(page).getByText("No orders yet.")).toBeVisible();
    await page.getByRole("link", { name: "Done 0" }).click();
    await expect(list(page).getByText("Nothing finished yet.")).toBeVisible();
  });
});

test.describe("on every screen", () => {
  for (const width of [320, 768, 1440]) {
    test(`the pages of the store lead to each other at ${width}`, async ({ page, request }) => {
      await page.setViewportSize({ width, height: 844 });
      await openBoard(page, request, 1005);
      const pages = page.getByRole("navigation", { name: "Store" }).getByRole("link");
      const here = page.getByRole("navigation", { name: "Store" }).locator("[aria-current=page]");
      await expect(pages).toHaveText(["Orders", "Shop", "Rules", "Measurements"]);
      await expect(here).toHaveText("Orders");
      const start = page.getByRole("banner").getByRole("link", { name: "SeeThenSend, the start page" });
      await expect(start).toHaveAttribute("href", "/");
      await expect(start.getByText("SeeThenSend"), "where there is room, the name stands next to the mark").toBeVisible({ visible: width >= 1024 });
      for (const [name, title] of [
        ["Shop", "Place a cash-on-delivery order and watch it wait."],
        ["Rules", "Rules"],
        ["Orders", "Orders"],
      ] as const) {
        await pages.filter({ hasText: name }).click();
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
        await expect(here).toHaveText(name);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      expect(await smallTargets(page)).toEqual([]);
    });
  }

  test("the whole loop works from the keyboard", async ({ page, request }) => {
    await openBoard(page, request);
    const press = async (name: string | RegExp, key = "Enter") => {
      const target = page.locator(":focus");
      for (let i = 0; i < 25; i++) {
        await page.keyboard.press("Tab");
        const label = await target.evaluate((node) => node.getAttribute("aria-label") ?? node.textContent ?? "");
        if (typeof name === "string" ? label.includes(name) : name.test(label)) return page.keyboard.press(key);
      }
      throw new Error(`Tab never reached ${name}.`);
    };
    await expect(list(page).getByRole("link", { name: /Ritu/ })).toBeVisible();
    await press(/A-line midi dress.*Ritu/);
    await expect(page.getByRole("heading", { name: "A-line midi dress in Cobalt" })).toBeFocused();
    await press("Prepare the message");
    await expect(detail(page).getByText(/^Hi Ritu/)).toBeFocused();
    await press("Open the link");
    await expect(phone(page)).toBeFocused();
    const cobalt = phone(page).getByRole("radio", { name: "Cobalt" });
    await expect(cobalt).toBeVisible();
    for (let i = 0; i < 10 && !(await cobalt.evaluate((radio) => radio === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
    }
    await page.keyboard.press("ArrowRight");
    await expect(phone(page).getByRole("radio", { name: "Mustard" })).toBeChecked();
    await press("Send it in Mustard");
    await expect(phone(page).getByRole("heading", { name: "Thanks, Ritu." })).toBeFocused();
    await expect(status(page)).toHaveText("Ritu said send");
  });

  test("a narrower screen gives up the list, a phone also the shopper's side", async ({ page, request }) => {
    await openBoard(page, request, 1005);
    await expect(list(page)).toBeVisible();
    await expect(phone(page)).toBeVisible();

    await page.setViewportSize({ width: 1100, height: 800 });
    await expect(list(page)).toBeHidden();
    await expect(phone(page)).toBeVisible();
    await page.getByRole("link", { name: "All orders" }).click();
    await expect(list(page)).toBeVisible();
    await expect(detail(page)).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    const guide = page.getByRole("listitem").filter({ hasText: /^(Open|Prepare|Watch)/ });
    await expect(guide).toHaveText(["Open an order", "Prepare the message", /^Open it .*as the shopper and answer$/, "Watch the order change"]);
    await list(page).getByRole("link", { name: /Neha/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    await expect(guide.first()).toHaveText("Prepare the message");
    await expect(list(page)).toBeHidden();
    await expect(phone(page)).toHaveCount(0);
    const shopper = detail(page).getByRole("link", { name: "Open as the shopper" });
    await expect(detail(page).locator("a, button").first(), "what the demo goes on with comes first").toHaveText("Open as the shopper");
    await expect(shopper).toHaveAttribute("href", /\/o#/);
    await expect(shopper).toHaveAttribute("target", "_blank");
  });

  for (const [width, height] of [[1280, 585], [1366, 650], [1280, 720]] as const) {
    test(`the colours stay in sight on the phone in a window of ${width} by ${height}`, async ({ page, request }) => {
      await page.setViewportSize({ width, height });
      await openBoard(page, request, 1005);
      const colours = phone(page).getByRole("radio");
      await expect(colours).toHaveCount(2);
      const [bar, ...choices] = await Promise.all([
        phone(page).locator("[data-slot=answer-bar]").boundingBox(),
        ...(await colours.all()).map((colour) => colour.locator("xpath=ancestor::label").boundingBox()),
      ]);
      for (const choice of choices) expect((choice?.y ?? NaN) + (choice?.height ?? NaN)).toBeLessThanOrEqual(bar?.y ?? NaN);
    });
  }

  for (const width of [320, 390, 768, 1024, 1280, 1440]) {
    test(`nothing sticks out sideways at ${width}`, async ({ page, request }) => {
      await page.setViewportSize({ width, height: 844 });
      const store = await openBoard(page, request);
      await expect(list(page).locator("li:has(img)")).toHaveCount(6);
      expect(await sidewaysOverflow(page)).toEqual([]);
      for (const number of [1005, 1002]) {
        await page.goto(`/store/orders/${store.order(number).id}`);
        await expect(log(page).getByRole("listitem").first()).toBeVisible();
        expect(await sidewaysOverflow(page), `${number}`).toEqual([]);
      }
    });
  }

  for (const width of [390, 1440]) {
    test(`nobody is kept from using it at ${width}`, async ({ page, request }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/store");
      await expect(page.getByRole("button", { name: "Try the demo" })).toBeVisible();
      expect(await barriers(page), "before a store").toEqual([]);
      const store = await openBoard(page, request);
      await expect(list(page).locator("li:has(img)")).toHaveCount(6);
      expect(await barriers(page), "the list").toEqual([]);
      for (const number of [1006, 1005, 1004, 1001]) {
        await page.goto(`/store/orders/${store.order(number).id}`);
        await expect(log(page).getByRole("listitem").first()).toBeVisible();
        expect(await barriers(page), `${number}`).toEqual([]);
      }
    });
  }
});
