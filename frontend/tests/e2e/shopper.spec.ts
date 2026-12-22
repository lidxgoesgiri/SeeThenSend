import { gzipSync } from "node:zlib";
import type { APIRequestContext, Page } from "@playwright/test";
import { APP } from "../../playwright.config";
import {
  answerWithSampleData,
  barriers,
  comesToRest,
  expect,
  openShopper,
  openStore,
  recordMoves,
  sidewaysOverflow,
  test,
} from "./app";

const PHONE = { width: 390, height: 844 };
const send = (page: Page, colour: string) => page.getByRole("button", { name: `Send it in ${colour}` });
const title = (page: Page) => page.getByRole("heading", { level: 1 });
/** Everything a current browser has to run before the page works. */
async function firstScripts(request: APIRequestContext) {
  const html = await (await request.get("/o")).text();
  const tags = html.match(/<script[^>]* src="[^"]+"[^>]*>/g) ?? [];
  return tags.filter((tag) => !/nomodule/i.test(tag)).map((tag) => tag.replace(/.* src="([^"]+)".*/, "$1"));
}
const hasFocus = (page: Page) => page.evaluate(() => document.activeElement !== document.body);

test.use({ viewport: PHONE });

test.describe("one order, from its link to the answer", () => {
  test("the shopper sends it in another colour, for the same price", async ({ page, request }) => {
    const { store, order } = await openShopper(page, request);
    await expect(page.getByText("₹1,799 at the door")).toBeVisible();

    await page.getByRole("radio", { name: "Mustard" }).check();
    await expect(page.getByText("A-line midi dress in Mustard")).toBeVisible();
    await expect(page.getByRole("radio", { name: "Cobalt (ordered)" })).toBeVisible();
    await expect(page.getByRole("img", { name: /dress in mustard/ })).toBeVisible();
    await send(page, "Mustard").click();

    await expect(title(page)).toHaveText("Thanks, Ritu.");
    await expect(title(page)).toBeFocused();
    await expect(page.getByText("Sent in Mustard")).toBeVisible();
    await expect(page.getByText("Loom & Lane has your answer. You pay ₹1,799 at the door.")).toBeVisible();

    await page.reload();
    await expect(title(page)).toHaveText("Thanks, Ritu.");
    await expect(page.getByText("Your answer: send it in Mustard")).toBeVisible();
    await expect(page.getByRole("radio")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Send it|Cancel|address/ })).toHaveCount(0);
    const { current_variant, total_inr, resolution } = await (await store.get(`/store/orders/${order.id}`)).json();
    expect([current_variant.color_name, total_inr, resolution]).toEqual(["Mustard", 1799, "shopper_send"]);
  });

  test("cancelling asks first, and closing the question gives the focus back", async ({ page, request }) => {
    await openShopper(page, request);
    const cancel = page.getByRole("main").getByRole("button", { name: "Cancel my order" });
    const question = page.getByRole("alertdialog", { name: "Cancel your order?" });

    await cancel.click();
    await expect(question).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(question).toBeHidden();
    await expect(cancel).toBeFocused();

    await cancel.click();
    // Enter pressed once too often cancels nothing.
    await expect(question.getByRole("button", { name: "Keep it" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(question).toBeHidden();
    await expect(cancel).toBeFocused();
    await expect(title(page)).toHaveText("Ritu, shall we send it?");

    await cancel.click();
    await question.getByRole("button", { name: "Cancel my order" }).click();
    await expect(title(page)).toHaveText("Thanks, Ritu.");
    await expect(title(page)).toBeFocused();
    await expect(page.getByText("Loom & Lane has your answer. There is nothing to pay.")).toBeVisible();
  });

  test("the question comes after the page, and can be asked again when it did not arrive", async ({ page, request }) => {
    const scripts = await firstScripts(request);
    let isOffline = true;
    await page.route("**/_next/static/**/*.js", (route) => {
      const { pathname } = new URL(route.request().url());
      return isOffline && !scripts.includes(pathname) ? route.abort() : route.continue();
    });
    await openShopper(page, request);
    const cancel = page.getByRole("main").getByRole("button", { name: "Cancel my order" });
    await cancel.click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      "We can't reach the service. Check your connection and try again.",
    );
    await expect(cancel).toBeFocused();

    isOffline = false;
    await cancel.click();
    await expect(page.getByRole("alertdialog", { name: "Cancel your order?" })).toBeVisible();
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(cancel).toBeFocused();
  });

  test("whoever plays the store too finds the way back to it, and nobody else is shown one", async ({ page, request }) => {
    const { store } = await openShopper(page, request);
    await send(page, "Cobalt").click();
    await expect(title(page)).toHaveText("Thanks, Ritu.");
    const back = page.getByRole("link", { name: "See what the store sees" });
    await expect(back).toHaveCount(0);

    await page.evaluate((token) => localStorage.setItem("sts-workspace", token), store.token);
    await page.reload();
    await back.click();
    await expect(page).toHaveURL("/store");
    await expect(page.getByRole("link", { name: /Ritu said send/ })).toBeVisible();
  });

  test("a wrong address is a note for the store, not an answer", async ({ page, request }) => {
    await openShopper(page, request);
    await page.getByRole("button", { name: "My address is wrong" }).click();
    await expect(page.getByText("Wrong address reported")).toBeFocused();
    await expect(page.getByText("We told the store your address is wrong. You can still answer.")).toBeVisible();
    await send(page, "Cobalt").click();
    await expect(title(page)).toHaveText("Thanks, Ritu.");
  });

  test("when the store was faster, the shopper sees what it decided", async ({ page, request }) => {
    const { store, order } = await openShopper(page, request);
    await store.post(`/store/orders/${order.id}/decision`, { action: "release" });
    await send(page, "Cobalt").click();
    await expect(title(page)).toHaveText("The store sent this order.");
    await expect(title(page)).toBeFocused();
    await expect(page.getByText("This order is already settled.")).toBeVisible();
    await expect(page.getByText("Sent in Cobalt")).toHaveCount(0);
  });

  test("everything works from the keyboard and the focus is never lost", async ({ page, request }) => {
    await openShopper(page, request);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to the content" })).toBeFocused();
    const address = page.url();
    await page.keyboard.press("Enter");
    expect(page.url()).toBe(address);
    await expect(title(page)).toHaveText("Ritu, shall we send it?");

    const cobalt = page.getByRole("radio", { name: /Cobalt/ });
    for (let i = 0; i < 10 && !(await cobalt.evaluate((radio) => radio === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
    }
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: "Mustard" })).toBeChecked();
    await page.keyboard.press("Tab");
    await expect(send(page, "Mustard")).toBeFocused();
    await page.keyboard.press("Enter");
    for (let i = 0; i < 10; i++) expect(await hasFocus(page)).toBe(true);
    await expect(title(page)).toBeFocused();
  });

  test("the token stays out of addresses, titles and the console", async ({ page, request }) => {
    const said: string[] = [];
    page.on("request", (asked) => said.push(asked.url()));
    page.on("console", (message) => said.push(message.text()));
    const { order } = await openShopper(page, request);
    await send(page, "Cobalt").click();
    await expect(title(page)).toHaveText("Thanks, Ritu.");
    said.push(await page.title());

    const token = new URL(order.shopper_url).hash.slice(1);
    const asked = said.filter((line) => line.startsWith("http"));
    expect(said.filter((line) => line.includes(token))).toEqual([]);
    expect(asked.filter((url) => !url.startsWith(APP))).toEqual([]);
  });
});

for (const link of ["/o", "/o#not-a-token"]) {
  test(`${link} is no link to an order and says nothing about any`, async ({ page }) => {
    await page.goto(link);
    await expect(title(page)).toHaveText("This link doesn't work.");
    await expect(page.getByText("Ask the store to send it again.")).toBeVisible();
    await expect(page.getByText("Loom & Lane")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Send it/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "SeeThenSend" })).toHaveAttribute("href", "/");
  });
}

test.describe("states from the sample data", () => {
  test.beforeEach(({ page }) => answerWithSampleData(page));

  const FINAL: [state: string, title: string, tape: string, stamp: string | null, text: string | null][] = [
    ["sent", "Thanks, Meera.", "Your answer: send it in Plum", "Sent in Plum", "Loom & Lane has your answer. You pay ₹1,499 at the door."],
    ["sent-prepaid", "Thanks, Meera.", "Your answer: send it in Plum", "Sent in Plum", "Loom & Lane has your answer."],
    ["cancelled", "Thanks, Meera.", "Your answer: cancel", "Cancelled", "Loom & Lane has your answer. There is nothing to pay."],
    ["store-sent", "The store sent this order.", "Sent", null, "You pay ₹1,499 at the door."],
    ["store-cancelled", "The store cancelled this order.", "Cancelled", null, "There is nothing to pay."],
    ["rule-sent", "No answer came in time, so the store sent this order.", "Sent", null, "You pay ₹1,499 at the door."],
    ["rule-cancelled", "No answer came in time, so the store cancelled it.", "Cancelled", null, "There is nothing to pay."],
    ["not-held", "This order went straight out.", "Sent", null, null],
  ];
  for (const [state, heading, tape, stamp, text] of FINAL) {
    test(`settled: ${state}`, async ({ page }) => {
      await page.goto(`/o#${state}`);
      await expect(title(page)).toHaveText(heading);
      await expect(page.locator("[data-slot=tape]")).toHaveText(tape);
      const stamps = page.locator("[data-slot=stamp]");
      await (stamp ? expect(stamps).toHaveText(stamp) : expect(stamps).toHaveCount(0));
      if (text) await expect(page.getByText(text, { exact: true })).toBeVisible();
      await expect(page.locator("[data-slot=receipt]"), "without a word on it there is no paper").toBeVisible({ visible: text !== null });
      await expect(page.getByRole("button", { name: /Send it|Cancel my|address/ })).toHaveCount(0);
    });
  }

  test("the tape says when the order waits for a correction or past its time", async ({ page }) => {
    await page.goto("/o#address");
    await expect(page.locator("[data-slot=tape]")).toHaveText(
      "We told the store your address is wrong. You can still answer.",
    );
    await expect(page.getByRole("button", { name: "My address is wrong" })).toHaveCount(0);
    await page.goto("/o#late");
    await expect(page.locator("[data-slot=tape]")).toHaveText(
      "Still held for you. The store is waiting for your answer.",
    );
    await expect(send(page, "Plum")).toBeEnabled();
  });

  test("a garment in one colour asks nothing about colours", async ({ page }) => {
    await page.goto("/o#one-colour");
    await expect(send(page, "Plum")).toBeVisible();
    await expect(page.getByRole("radio")).toHaveCount(0);
  });

  test("every AI picture says so twice, and a photo of a garment does not", async ({ page }) => {
    await page.goto("/o#waiting");
    const picture = page.locator("[data-slot=proof] img");
    await expect(picture).toHaveAttribute("alt", /^AI-generated/);
    await expect(page.getByText(/^AI-generated try-on\. The real fit may differ\. On a model, recorded /)).toBeVisible();
    await page.goto("/o#garment-only");
    await expect(page.getByText("Garment photo.")).toBeVisible();
    await expect(picture).not.toHaveAttribute("alt", /AI/);
  });

  for (const viewport of [PHONE, { width: 360, height: 640 }]) {
    test(`the garment, the colours and the answer fit one screen of ${viewport.width} × ${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto("/o#waiting");
      const box = async (selector: string) => {
        const found = await page.locator(selector).boundingBox();
        if (!found) throw new Error(`${selector} is not on the page`);
        return { top: found.y, bottom: found.y + found.height, height: found.height };
      };
      await expect(send(page, "Plum")).toBeVisible();
      const [proof, colours, answer] = [
        await box("[data-slot=proof]"),
        await box("[data-slot=colours]"),
        await box("[data-slot=answer-bar]"),
      ];
      expect(proof.top).toBeGreaterThanOrEqual(0);
      expect(proof.height).toBeGreaterThanOrEqual(200);
      expect(colours.bottom).toBeLessThanOrEqual(answer.top);
      expect(answer.bottom).toBeLessThanOrEqual(viewport.height);
    });
  }

  for (const width of [320, 390]) {
    for (const state of ["waiting", "long", "sent", "store-sent"]) {
      test(`nothing sticks out sideways: ${state} at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 700 });
        await page.goto(`/o#${state}`);
        await expect(title(page)).toBeVisible();
        expect(await sidewaysOverflow(page)).toEqual([]);
      });
    }
  }

  test("the focus never hides behind the answer, and the answer itself moves nothing", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/o#long");
    const bar = page.locator("[data-slot=answer-bar]");
    const plum = page.getByRole("radio", { name: "Plum" });
    await expect(bar).toBeVisible();
    for (let i = 0; i < 10 && !(await plum.evaluate((radio) => radio === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
    }
    const [radio, answer] = [await plum.boundingBox(), await bar.boundingBox()];
    expect(radio && radio.y + radio.height).toBeLessThanOrEqual(answer?.y ?? 0);

    const scrolled = () => page.evaluate(() => scrollY);
    const before = await scrolled();
    for (const name of ["Send it in Plum", "Cancel my order", "My address is wrong"]) {
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name })).toBeFocused();
      expect(await scrolled()).toBe(before);
    }
  });

  test("a low screen keeps the answer in the page instead of covering half of it", async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto("/o#waiting");
    await expect(page.locator("[data-slot=answer-bar]")).toHaveCSS("position", "static");
  });

  test("nobody is kept from using it", async ({ page }) => {
    for (const state of ["waiting", "sent", "cancelled", "nonsense"]) {
      await page.goto(`/o#${state}`);
      await expect(title(page)).toBeVisible();
      expect(await barriers(page), state).toEqual([]);
    }
    await page.goto("/o#waiting");
    await page.getByRole("button", { name: "Cancel my order" }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    expect(await barriers(page), "the question").toEqual([]);
  });
});

test("a phone gets at most 180 kB of scripts before the page works", async ({ request }) => {
  const scripts = await firstScripts(request);
  expect(scripts.length).toBeGreaterThan(3);
  const sizes = await Promise.all(scripts.map(async (path) => gzipSync(await (await request.get(path)).body()).length));
  expect(sizes.reduce((sum, size) => sum + size, 0)).toBeLessThanOrEqual(180_000);
});

test("a service that is still waking up is waited for", async ({ page }) => {
  await page.clock.install();
  let answer = () => {};
  await page.route("**/api/v1/shopper/order", async (route) => {
    await new Promise<void>((resolve) => (answer = resolve));
    await route.fulfill({ status: 404, contentType: "application/problem+json", body: '{"type":"/problems/not-found"}' });
  });
  await page.goto("/o#waiting");
  await expect(page.getByRole("status")).toHaveText("Loading your order");
  await page.clock.fastForward(3000);
  await expect(page.getByText("Waking up the demo. This can take 15 seconds.")).toBeVisible();
  answer();
  await expect(title(page)).toHaveText("This link doesn't work.");
});

test.describe("what moves", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("an answer pulls the tape and drops the stamp once; a reload shows them lying still", async ({ page, request }) => {
    const moves = await recordMoves(page);
    const store = await openStore(request);
    await page.goto(store.order(1006).shopper_url);
    await expect(send(page, "Cobalt")).toBeVisible();
    expect(await moves()).toEqual([]);

    await send(page, "Cobalt").click();
    await expect(title(page)).toBeFocused();
    expect(await moves()).toMatchObject([
      { slot: "tape", duration: 420, delay: 0 },
      { slot: "stamp", duration: 360, delay: 220 },
      { slot: "receipt", duration: 140, delay: 570 },
    ]);
    // The longest of them is over after 710 ms.
    await comesToRest(page);

    await page.reload();
    await expect(title(page)).toHaveText("Thanks, Ritu.");
    expect(await moves()).toEqual([]);
  });

  test("four quick changes of colour end on the last one, with one picture", async ({ page, request }) => {
    await openShopper(page, request);
    for (const colour of ["Mustard", "Cobalt", "Mustard", "Cobalt", "Mustard"]) {
      await page.getByRole("radio", { name: colour }).check();
    }
    await expect(send(page, "Mustard")).toBeEnabled();
    const pictures = page.locator("[data-slot=proof] img");
    await expect(pictures).toHaveCount(1);
    await expect(pictures).toHaveAttribute("alt", /mustard/);
  });
});
