import type { Page } from "@playwright/test";
import type { Schema } from "../../lib/api/client";
import { barriers, expect, recordMoves, sidewaysOverflow, test } from "./app";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const start = (page: Page) => page.getByRole("button", { name: "Start" });
const next = (page: Page) => page.getByRole("button", { name: "Next" });
const agreed = (page: Page) => page.getByRole("checkbox", { name: /^This is a short study with six pretend orders\./ });
const message = (page: Page) => page.locator("[data-slot=message]");
const isAt = (page: Page, trial: number) => expect(title(page)).toHaveText(`Order ${trial} of 6`);
const CLOSED = "The study closed on 29 Dec 2026. You can still take it, but your answers aren't counted.";

async function begin(page: Page) {
  await page.goto("/study");
  await agreed(page).check();
  await start(page).click();
  await isAt(page, 1);
}

async function answer(page: Page, decision = "Send it", sureness = 5) {
  await page.getByRole("radio", { name: decision }).check();
  await page.getByRole("radio", { name: `${sureness}` }).check();
  await next(page).click();
}

/** What the backend knows about the place in the study that this device holds. */
async function place(page: Page): Promise<Schema<"StudySession">> {
  const token = await page.evaluate(() => localStorage.getItem("sts-study"));
  const answered = await page.request.get("/api/v1/experiment/session", {
    headers: { authorization: `Bearer ${token}` },
  });
  return answered.json();
}

/** The same results, apart from what this test is about. */
const changeResults = (page: Page, change: Partial<Schema<"StudyResults">>) =>
  page.route("**/api/v1/experiment/results", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), ...change } });
  });

test.use({ viewport: { width: 390, height: 844 } });

test.describe("six pretend orders", () => {
  test("from the text to agree with to the thanks", async ({ page }) => {
    const given: Schema<"StudyAnswer">[] = [];
    page.on("request", (asked) => {
      if (asked.url().endsWith("/experiment/answers")) given.push(asked.postDataJSON());
    });
    await page.goto("/study");
    await expect(agreed(page)).not.toBeChecked();
    await start(page).click();
    await expect(agreed(page)).toBeFocused();
    await expect(agreed(page)).toHaveAccessibleDescription("Tick the box to go on.");

    await agreed(page).check();
    await start(page).click();
    await isAt(page, 1);
    await expect(message(page)).toHaveText(/^Your .+ \(₹[\d,]+, cash on delivery\) is ready to go\. Should we send it\?$/);
    await expect(page.getByRole("group", { name: "Your answer" }).getByRole("radio")).toHaveCount(3);
    const question = "How sure are you that you would accept and pay for this parcel at your door?";
    await expect(page.getByRole("group", { name: question }).getByRole("radio")).toHaveCount(7);
    await expect(page.getByRole("main").getByRole("link")).toHaveCount(0);

    await expect(next(page)).toBeDisabled();
    await expect(next(page)).toHaveAccessibleDescription("Answer both to go on.");
    await page.getByRole("radio", { name: "Send another colour" }).check();
    await expect(next(page)).toBeDisabled();
    await page.getByRole("radio", { name: "7, completely sure" }).check();
    await expect(next(page)).toBeEnabled();
    await next(page).click();

    await isAt(page, 2);
    await expect(title(page)).toBeFocused();
    await expect(title(page)).toBeInViewport();
    await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
    await answer(page, "Cancel it", 1);
    for (const trial of [3, 4, 5, 6]) {
      await isAt(page, trial);
      await answer(page);
    }
    await expect(title(page)).toHaveText("Thank you.");
    await expect(title(page)).toBeFocused();
    await expect(page.getByText("That was the last of the six orders.")).toBeVisible();

    expect(given.map(({ trial, decision, sureness }) => [trial, decision, sureness])).toEqual([
      [1, "swap", 7],
      [2, "cancel", 1],
      [3, "send", 5],
      [4, "send", 5],
      [5, "send", 5],
      [6, "send", 5],
    ]);
    expect((await place(page)).answered).toEqual([1, 2, 3, 4, 5, 6]);
    await page.reload();
    await expect(title(page)).toHaveText("Thank you.");
  });

  test("a reload goes on with the first order that has no answer yet", async ({ page }) => {
    await begin(page);
    await answer(page);
    await isAt(page, 2);
    await answer(page);
    await isAt(page, 3);
    const asked = await message(page).innerText();
    await page.getByRole("radio", { name: "Send it" }).check();

    await page.reload();
    await isAt(page, 3);
    await expect(message(page)).toHaveText(asked);
    await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(next(page)).toBeDisabled();
  });

  test("the time runs from the message on screen until the answer is given", async ({ page }) => {
    await begin(page);
    await page.waitForTimeout(500); // spent on the first order, so it must not count for the second
    const leftFirst = Date.now();
    await answer(page);
    await isAt(page, 2);
    await page.waitForTimeout(600);
    const sent = page.waitForRequest("**/experiment/answers");
    await answer(page);
    const { elapsed_ms } = (await sent).postDataJSON();
    expect(elapsed_ms).toBeGreaterThanOrEqual(600);
    expect(elapsed_ms).toBeLessThanOrEqual(Date.now() - leftFirst);
  });

  test("everything works from the keyboard", async ({ page }) => {
    await page.goto("/study");
    await agreed(page).focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await isAt(page, 1);

    await page.getByRole("radio", { name: "Send it" }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("radio", { name: "Send another colour" })).toBeChecked();
    // One answer is missing, so Enter must not send anything.
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await expect(page.getByRole("radio", { name: "1, not sure at all" })).toBeChecked();
    await isAt(page, 1);
    await page.keyboard.press("Tab");
    await expect(next(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await isAt(page, 2);
    await expect(title(page)).toBeFocused();
  });
});

test.describe("three kinds of message", () => {
  test("look alike, apart from the picture", async ({ page }) => {
    await begin(page);
    const kinds: string[] = [];
    const frames = new Set<string>();
    const forms = new Set<string>();
    for (let trial = 1; trial <= 6; trial++) {
      await isAt(page, trial);
      const { alt, frame, form } = await page.evaluate(() => {
        const size = (element: Element) => {
          const { x, width, height } = element.getBoundingClientRect();
          return `${x} ${width}×${height}`;
        };
        const proof = document.querySelector("[data-slot=proof]");
        return {
          alt: proof?.querySelector("img")?.alt ?? null,
          frame: proof && size(proof),
          form: [...document.querySelectorAll("form, form fieldset, form label, form button")].map(size).join(", "),
        };
      });
      forms.add(form);
      if (frame) frames.add(frame);
      const caption = page.locator("figcaption");
      if (alt === null) {
        kinds.push("text");
        await expect(caption).toHaveCount(0);
      } else if (alt.startsWith("AI-generated try-on")) {
        kinds.push("worn");
        expect(alt).toMatch(/^AI-generated try-on: a model wearing/);
        await expect(caption).toHaveText("AI-generated try-on. The real fit may differ.");
      } else {
        kinds.push("listing");
        expect(alt).toMatch(/^AI-generated picture: /);
        await expect(caption).toHaveText("AI-generated picture of the garment.");
      }
      expect(await barriers(page), kinds.at(-1)).toEqual([]);
      for (const width of [320, 360, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        expect(await sidewaysOverflow(page), `${kinds.at(-1)} at ${width}`).toEqual([]);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await answer(page);
    }
    expect(kinds.sort()).toEqual(["listing", "listing", "text", "text", "worn", "worn"]);
    expect([...frames]).toHaveLength(1);
    expect([...forms]).toHaveLength(1);
    await expect(title(page)).toHaveText("Thank you.");
    expect(await barriers(page), "the thanks").toEqual([]);
  });

  test("every choice is as large as a finger, also on a small phone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await begin(page);
    for (const choice of await page.locator("form label").all()) {
      const box = await choice.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
  });

  test("no order is shown before every picture is here", async ({ page }) => {
    const started: string[] = [];
    const pictures = new Set<string>();
    page.on("request", (asked) => {
      if (asked.url().endsWith("/experiment/sessions")) started.push(asked.url());
    });
    page.on("requestfinished", (asked) => {
      if (asked.url().includes("/catalog/images/")) pictures.add(asked.url());
    });
    let isOffline = true;
    await page.route("**/api/v1/catalog/images/**", (route) => (isOffline ? route.abort() : route.continue()));
    await page.goto("/study");
    await agreed(page).check();
    await start(page).click();
    await expect(title(page)).toHaveText("We can't reach the service.");
    await expect(message(page)).toHaveCount(0);

    isOffline = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await isAt(page, 1);
    expect(pictures.size).toBe(4);
    expect(started).toHaveLength(1);
  });
});

test.describe("when it does not count", () => {
  test("before it opens there is only a way to the start", async ({ page }) => {
    await changeResults(page, { ready: false });
    await page.goto("/study");
    await expect(title(page)).toHaveText("The study isn't open yet.");
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("link", { name: "Go to the start" })).toHaveAttribute("href", "/");
    expect(await barriers(page)).toEqual([]);
  });

  test("after the end it says so before the first order", async ({ page }) => {
    await page.clock.setFixedTime("2026-12-29T12:00:00Z");
    await page.goto("/study");
    await expect(page.getByText(CLOSED)).toBeVisible();
    await agreed(page).check();
    await start(page).click();
    await isAt(page, 1);
    await expect(page.getByText(CLOSED)).toBeVisible();
  });

  test("when it ends on the way, the next order says so", async ({ page }) => {
    await page.clock.setFixedTime("2026-12-29T11:59:59Z");
    await begin(page);
    await expect(page.getByText(CLOSED)).toHaveCount(0);
    await page.clock.setFixedTime("2026-12-29T12:00:00Z");
    await answer(page);
    await isAt(page, 2);
    await expect(page.getByText(CLOSED)).toBeVisible();
    for (const trial of [2, 3, 4, 5, 6]) {
      await isAt(page, trial);
      await answer(page);
    }
    // Some of these answers counted, and those of somebody who was done earlier all did.
    await expect(title(page)).toHaveText("Thank you.");
    await expect(page.getByText(CLOSED)).toHaveCount(0);
  });

  test("a text that was changed meanwhile has to be read again", async ({ page }) => {
    const old = { version: "2026-01-01", text: "This is a short study with six pretend orders. An earlier text." };
    await page.route(
      "**/api/v1/experiment/results",
      async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, json: { ...(await response.json()), consent: old } });
      },
      { times: 1 },
    );
    await page.goto("/study");
    await expect(page.getByText(old.text)).toBeVisible();
    await agreed(page).check();
    await start(page).click();
    await expect(page.getByText(old.text)).toHaveCount(0);
    await expect(agreed(page)).not.toBeChecked();
    await expect(agreed(page)).toBeFocused();
    await expect(agreed(page)).toHaveAccessibleDescription("Tick the box to go on.");
    await agreed(page).check();
    await start(page).click();
    await isAt(page, 1);
  });

  test("a place that no longer counts leads back to the text", async ({ page }) => {
    await page.goto("/study");
    await page.evaluate(() => localStorage.setItem("sts-study", "a-place-in-an-earlier-study"));
    await page.reload();
    await expect(agreed(page)).toBeVisible();

    await agreed(page).check();
    await start(page).click();
    await isAt(page, 1);
    const isOver = { type: "/problems/not-found", title: "Not found", status: 404, detail: "It is over." };
    await page.route(
      "**/experiment/answers",
      (route) => route.fulfill({ status: 404, contentType: "application/problem+json", json: isOver }),
      { times: 1 },
    );
    await answer(page);
    await expect(agreed(page)).toBeVisible();
    await expect(agreed(page)).not.toBeChecked();
    await expect(title(page)).toBeFocused();

    // Another place has other orders. Those of the earlier one must be gone.
    await agreed(page).check();
    await start(page).click();
    await isAt(page, 1);
    const { trials } = await place(page);
    await expect(message(page)).toHaveText(trials[0]?.message_text ?? "");
  });

  test("an answer that did not arrive can be sent again", async ({ page }) => {
    await begin(page);
    let isOffline = true;
    await page.route("**/experiment/answers", (route) => (isOffline ? route.abort() : route.continue()));
    await answer(page, "Cancel it", 2);
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      "We can't reach the service. Check your connection and try again.",
    );
    await expect(page.getByRole("radio", { name: "Cancel it" })).toBeChecked();
    await expect(next(page)).toBeFocused();
    isOffline = false;
    await next(page).click();
    await isAt(page, 2);
  });
});

test("the page keeps out of search results and does not give away what the study compares", async ({ page }) => {
  await page.goto("/study");
  await expect(page).toHaveTitle("Six pretend orders · SeeThenSend");
  await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", /noindex/);
  await expect(page.locator("meta[name=description]")).toHaveAttribute(
    "content",
    "A short study. Nothing is bought or sent.",
  );
});

test.describe("what moves", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("nothing", async ({ page }) => {
    const moves = await recordMoves(page);
    await begin(page);
    await answer(page);
    await isAt(page, 2);
    await answer(page);
    await isAt(page, 3);
    expect(await moves()).toEqual([]);
  });
});
