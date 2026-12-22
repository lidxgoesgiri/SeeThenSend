import type { Page } from "@playwright/test";
import type { Schema } from "../../lib/api/client";
import { answerWithSampleData, barriers, expect, groundOf, movesOf, openShopper, recordMoves, sidewaysOverflow, test } from "./app";
import { recordUploads, takePhoto } from "./camera";

type TryOn = Schema<"TryOn">;

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const heading = (page: Page) => page.getByRole("heading", { name: "Add your photo" });
const tick = (page: Page) => page.getByRole("checkbox", { name: /^I am 18 or older/ });
const picture = (page: Page) => page.locator("[data-slot=proof] img:visible");
const news = (page: Page) => page.locator("[data-slot=news]");

test.use({ viewport: { width: 390, height: 844 } });

/** From the button to the preview being made, the way somebody who reads the page does it. */
async function addPhoto(page: Page) {
  await button(page, "See it on me").click();
  await expect(heading(page)).toBeFocused();
  await page.getByLabel(/^Choose/).setInputFiles(await takePhoto(page));
  await expect(page.getByText("Your photo. It isn't sent yet.")).toBeVisible();
  await tick(page).check();
  await button(page, "Make my preview").click();
}

/** Every question about a try-on: when it was asked and what the answer was. */
function recordQuestions(page: Page) {
  const questions: { asked: number; answered: number; answer: TryOn }[] = [];
  page.on("response", async (response) => {
    if (response.request().method() !== "GET" || !response.url().includes("/shopper/tryons/")) return;
    const answered = Date.now();
    const { startTime, responseEnd } = response.request().timing();
    questions.push({ asked: startTime, answered: responseEnd > 0 ? startTime + responseEnd : answered, answer: await response.json() });
  });
  return questions;
}

test.describe("a preview on the shopper's own photo", () => {
  test("nothing leaves the phone without the photo and the tick", async ({ page, request }) => {
    const uploads = await recordUploads(page);
    await openShopper(page, request);
    await button(page, "See it on me").click();
    await expect(heading(page)).toBeFocused();
    await expect(page.getByText("Your preview will be in Cobalt.")).toBeVisible();

    await button(page, "Make my preview").click();
    const file = page.getByLabel("Choose a photo");
    await expect(file).toBeFocused();
    await expect(file).toHaveAccessibleDescription("Add your photo first.");
    await expect(tick(page)).toHaveAccessibleDescription("Tick the box to go on.");

    await file.setInputFiles(await takePhoto(page));
    await expect(page.getByText("Your photo. It isn't sent yet.")).toBeVisible();
    await button(page, "Make my preview").click();
    await expect(tick(page)).toBeFocused();
    expect(await uploads()).toEqual([]);
  });

  test("while a photo is being read the button is closed, but keeps the focus", async ({ page, request }) => {
    await page.addInitScript(() => {
      const read = window.createImageBitmap;
      const isRead = new Promise((resolve) => Object.assign(window, { finishReading: resolve }));
      window.createImageBitmap = async (file: ImageBitmapSource) => {
        await isRead;
        return read(file);
      };
    });
    await openShopper(page, request);
    await button(page, "See it on me").click();
    await page.getByLabel("Choose a photo").setInputFiles(await takePhoto(page));
    await expect(page.getByText("Reading your photo…")).toBeVisible();
    const make = button(page, "Make my preview");
    await make.focus();
    await page.keyboard.press("Enter");
    await expect(make).toBeFocused();
    await expect(make).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByText(/^Add your photo first|^Tick the box/)).toHaveCount(0);

    await page.evaluate(() => (window as unknown as { finishReading: () => void }).finishReading());
    await expect(page.getByText("Your photo. It isn't sent yet.")).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(tick(page)).toBeFocused();
  });

  test("a phone photo goes out upright, small and without where it was taken", async ({ page, request }) => {
    const uploads = await recordUploads(page);
    await openShopper(page, request);
    const { buffer } = await takePhoto(page);
    expect(buffer.length).toBeGreaterThan(4_000_000);
    await page.getByRole("radio", { name: "Mustard" }).check();
    await addPhoto(page);
    await expect(news(page)).toHaveText("Making your preview.");

    const [upload, ...others] = await uploads();
    expect(others).toEqual([]);
    expect(upload).toMatchObject({ type: "image/jpeg", width: 1200, height: 1600, isUpright: true, hasMetadata: false });
    expect(upload?.size).toBeLessThanOrEqual(4_000_000);
    expect(upload?.fields).toMatchObject({ consent: "true", adult: "true", variant_id: "dress-mustard" });
  });

  test("it is waited for politely, and the answer can be given all the while", async ({ page, request }) => {
    const questions = recordQuestions(page);
    await openShopper(page, request);
    expect(await groundOf(picture(page))).toBe("studio");
    await addPhoto(page);

    await expect(news(page)).toHaveText("Making your preview.");
    await expect(news(page)).toBeFocused();
    await expect(page.locator("[data-slot=proof]")).toBeInViewport({ ratio: 1 });
    await expect(page.getByText(/^\d+ s so far\.$/)).toBeVisible();
    await expect(page.getByText("You can answer now, or wait for it.")).toBeVisible();
    await expect(button(page, "Send it in Cobalt")).toBeEnabled();
    await expect(page.locator("[data-slot=preview-button]")).toHaveCount(0);

    await expect(news(page)).toHaveText("Your preview is ready.", { timeout: 15_000 });
    await expect(news(page)).toBeFocused();
    await expect(picture(page)).toHaveAttribute("alt", "AI-generated try-on: the A-line midi dress in cobalt on your photo");
    expect(await groundOf(picture(page)), "nobody knows the wall behind a shopper").toBe("neither");
    await expect(page.getByText(/^AI-generated try-on\. The real fit may differ\./)).toBeVisible();
    await expect(page.getByText(/Made in \d+ s\./)).toBeVisible();
    await expect(button(page, "Use another photo")).toBeVisible();

    expect(questions.length).toBeGreaterThan(0);
    expect(questions.at(-1)?.answer.poll_after_ms).toBeNull();
    questions.slice(1).forEach(({ asked }, i) => {
      const { answered, answer } = questions[i]!;
      // Once it is over there is no wait to keep to.
      if (answer.poll_after_ms !== null) expect(asked - answered).toBeGreaterThanOrEqual(answer.poll_after_ms - 50);
    });
    const asked = questions.length;
    await page.waitForTimeout(3000);
    expect(questions.length).toBe(asked);
  });

  test("another colour is only tried when asked for, and the picture always is the chosen colour", async ({ page, request }) => {
    const started: string[] = [];
    page.on("request", (asked) => {
      if (asked.method() === "POST" && asked.url().endsWith("/shopper/tryons")) started.push(asked.postData() ?? "");
    });
    await openShopper(page, request);
    await addPhoto(page);
    await expect(news(page)).toHaveText("Making your preview.");

    await page.getByRole("radio", { name: "Mustard" }).check();
    await expect(picture(page)).toHaveAttribute("alt", /mustard/);
    await expect(button(page, "See Mustard on me")).toBeVisible();
    expect(started).toEqual([]);
    await button(page, "See Mustard on me").click();
    await expect(news(page)).toHaveText("Making your preview.");
    await expect(news(page)).toBeFocused();
    expect(started).toEqual(['{"variant_id":"dress-mustard"}']);

    // Cobalt was first. It says so without pushing itself into the frame.
    await expect(page.getByText("Your preview in Cobalt is ready.")).toBeVisible({ timeout: 15_000 });
    await expect(news(page)).toHaveText("Your preview is ready.", { timeout: 15_000 });
    await expect(picture(page)).toHaveAttribute("alt", /in mustard on your photo$/);
    await button(page, "See it").click();
    await expect(page.getByRole("radio", { name: "Cobalt" })).toBeChecked();
    await expect(picture(page)).toHaveAttribute("alt", /in cobalt on your photo$/);
    await expect(news(page)).toBeFocused();
    await expect(page.getByText("Your preview in Cobalt is ready.")).toHaveCount(0);
  });

  test("an answer ends the wait and the questions", async ({ page, request }) => {
    const questions = recordQuestions(page);
    await openShopper(page, request);
    await addPhoto(page);
    await expect(news(page)).toHaveText("Making your preview.");
    await button(page, "Send it in Cobalt").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Thanks, Ritu.");
    await expect(page.getByText(/^We delete your photo and the previews /)).toBeVisible();
    const asked = questions.length;
    await page.waitForTimeout(4000);
    expect(questions.length).toBe(asked);
    await expect(page.getByText("Sent in Cobalt")).toBeVisible();
  });

  test("deleting the photo takes the preview with it, for good", async ({ page, request }) => {
    await openShopper(page, request);
    await addPhoto(page);
    await expect(news(page)).toHaveText("Your preview is ready.", { timeout: 15_000 });
    await button(page, "Delete my photo").click();
    await expect(page.getByText("Your photo and previews are deleted.")).toBeFocused();
    await expect(picture(page)).toHaveAttribute("alt", /^AI-generated try-on: .*(?<!your photo)$/);
    await expect(button(page, "See it on me")).toBeVisible();
    await page.reload();
    await expect(button(page, "See it on me")).toBeVisible();
    await expect(page.locator("img[alt*='your photo']")).toHaveCount(0);
    await expect(button(page, "Delete my photo")).toHaveCount(0);
  });

  test("a picture whose address ran out comes back by itself", async ({ page, request }) => {
    await openShopper(page, request);
    await addPhoto(page);
    await expect(news(page)).toHaveText("Your preview is ready.", { timeout: 15_000 });

    let refused = 0;
    await page.route("**/api/v1/images/**", (route) => {
      if (!route.request().url().includes("exp=") || refused > 0) return route.continue();
      refused++;
      return route.fulfill({ status: 404, contentType: "application/problem+json", body: '{"type":"/problems/not-found"}' });
    });
    await page.reload();
    await expect
      .poll(() => picture(page).evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true);
    expect(refused).toBe(1);
    await expect(picture(page)).toHaveAttribute("alt", /on your photo$/);
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  });

  test("leaving the step keeps the photo but not the consent", async ({ page, request }) => {
    await openShopper(page, request);
    await button(page, "See it on me").click();
    await page.getByLabel("Choose a photo").setInputFiles(await takePhoto(page));
    await tick(page).check();
    await button(page, "Not now").click();
    await expect(button(page, "See it on me")).toBeFocused();
    await expect(page.getByRole("radio", { name: "Cobalt" })).toBeVisible();

    await page.keyboard.press("Enter");
    await expect(page.getByText("Your photo. It isn't sent yet.")).toBeVisible();
    await expect(tick(page)).not.toBeChecked();
  });

  test("a photo is ready at once, whatever is touched next", async ({ page, request }) => {
    // Chrome encodes for `toBlob` while nobody uses the page. Ticking the box can put it off by seven seconds.
    await page.addInitScript(() => (HTMLCanvasElement.prototype.toBlob = () => {}));
    await openShopper(page, request);
    await button(page, "See it on me").click();
    await page.getByLabel("Choose a photo").setInputFiles(await takePhoto(page));
    await tick(page).check();
    await expect(page.getByText("Your photo. It isn't sent yet.")).toBeVisible();
  });

  test("a page that is older than the last open preview asks for the code after all", async ({ page, request }) => {
    await openShopper(page, request);
    let isUsedUp = false;
    await page.route("**/shopper/order", async (route) => {
      const response = await route.fetch();
      const order: Schema<"ShopperOrder"> = await response.json();
      await route.fulfill({ response, json: { ...order, live_tryon: { ...order.live_tryon, needs_code: isUsedUp } } });
    });
    await page.route("**/shopper/photo", (route) => {
      isUsedUp = true;
      return route.fulfill({
        status: 403,
        contentType: "application/problem+json",
        json: { type: "/problems/access-code-invalid", title: "Access code needed", status: 403, detail: "The open ones are used up." },
      });
    });
    await addPhoto(page);
    const code = page.getByRole("textbox", { name: "Access code" });
    await expect(code).toBeFocused();
    await expect(code).toHaveAccessibleDescription(/Enter the access code/);
    await expect(page.getByText("Your photo. It isn't sent yet.")).toBeVisible();

    await code.fill("not the one");
    await button(page, "Make my preview").click();
    await expect(code).toHaveAccessibleDescription(/That code isn't right/);
  });

  test("a file that is no photo is refused on the spot", async ({ page, request }) => {
    await openShopper(page, request);
    await button(page, "See it on me").click();
    const file = page.getByLabel("Choose a photo");
    await file.setInputFiles({ name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a photo") });
    await expect(file).toHaveAccessibleDescription("We can't read that photo. Use a JPEG, PNG or WebP.");
    await expect(page.getByText("Your photo. It isn't sent yet.")).toHaveCount(0);
  });
});

test.describe("rare outcomes from the sample data", () => {
  test.beforeEach(({ page }) => answerWithSampleData(page));

  for (const [state, news, note] of [
    ["shifted", "Your preview came out in the wrong colour, so we're not using it.", "The colour in this picture is wrong."],
    ["shortened", "Your preview came out with sleeves that are too short, so we're not using it.", "The sleeves in this picture are too short."],
  ] as const) {
    test(`a preview that came out ${state} never takes the frame by itself`, async ({ page }) => {
      await page.goto(`/o#${state}`);
      await expect(page.getByText(news)).toBeVisible();
      await expect(picture(page)).toHaveAttribute("alt", /^AI-generated try-on: (?!.*your photo)/);
      await button(page, "Show it anyway").click();
      await expect(picture(page)).toHaveAttribute("alt", /on your photo$/);
      await expect(page.getByText(`AI-generated try-on. The real fit may differ. ${note}`)).toBeVisible();
      await button(page, "Hide it").click();
      await expect(picture(page)).not.toHaveAttribute("alt", /your photo/);
    });
  }

  test("a colour nobody could check is said in the caption", async ({ page }) => {
    await page.goto("/o#unchecked");
    await expect(page.getByText(/We couldn't check the colour in this picture\.$/)).toBeVisible();
  });

  for (const [state, title, what, repair] of [
    ["retry", "The preview didn't finish.", "This preview did not work out. Please try again.", "Try again"],
    ["new-photo", "That photo didn't work.", "This photo did not work. Please use a clear photo of one standing person.", "Choose another photo"],
    ["gave-up", "We can't make this preview.", "Previews of this garment are not possible right now.", null],
  ] as const) {
    test(`a failure says what to do: ${state}`, async ({ page }) => {
      await page.goto(`/o#${state}`);
      await expect(news(page)).toHaveText(title);
      await expect(page.getByText(what)).toBeVisible();
      if (repair) await expect(button(page, repair)).toBeVisible();
      await expect(button(page, "Send it in Plum")).toBeEnabled();
    });
  }

  for (const [state, reason] of [
    ["off", "Live previews are switched off right now."],
    ["order-cap", "You've used the live previews for this order."],
    ["workspace-cap", "This demo store has used its live previews for today."],
    ["no-credits", "Live previews are used up for now."],
    ["engine-down", "The try-on service isn't answering."],
  ] as const) {
    test(`without live previews there is an example shopper: ${state}`, async ({ page }) => {
      await page.goto(`/o#${state}`);
      await expect(page.getByText(`${reason} You can still see it on a model and answer.`)).toBeVisible();
      await expect(button(page, "See it on me")).toHaveCount(0);
      await button(page, "See it on an example shopper").click();
      await expect(page.getByText(/On an example shopper, recorded /)).toBeVisible();
      await button(page, "Back to the model").click();
      await expect(page.getByText(/On a model, recorded /)).toBeVisible();
    });
  }

  test("where a code is needed, the step says where it is and what works without one", async ({ page }) => {
    await page.goto("/o#code");
    await button(page, "See it on me").click();
    const code = page.getByRole("textbox", { name: "Access code" });
    await expect(page.getByText("The open previews are used up. Judges: the code is in the testing instructions.")).toBeVisible();
    await expect(page.getByText("2 live previews with the code")).toBeVisible();
    await page.getByLabel("Choose a photo").setInputFiles(await takePhoto(page));
    await tick(page).check();
    await button(page, "Make my preview").click();
    await expect(code).toBeFocused();
    await expect(code).toHaveAccessibleDescription(/Enter the access code/);

    await button(page, "No code? See it on an example shopper.").click();
    await expect(page.getByText(/On an example shopper, recorded /)).toBeVisible();
    await expect(button(page, "Back to the model")).toBeFocused();
  });

  test("a page opened during the wait shows the garment alone and how long it has been", async ({ page }) => {
    await page.goto("/o#making");
    await expect(news(page)).toHaveText("Making your preview.");
    await expect(page.getByText(/^1\d s so far\.$/)).toBeVisible();
    await expect(picture(page)).toHaveCount(1);
    await expect(picture(page)).not.toHaveAttribute("alt", /try-on/);
  });

  test("nobody is kept from using it", async ({ page }) => {
    for (const state of ["making", "shifted", "shortened", "retry", "off", "tried"]) {
      await page.goto(`/o#${state}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await barriers(page), state).toEqual([]);
    }
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto("/o#code");
    await button(page, "See it on me").click();
    await button(page, "Make my preview").click();
    await expect(page.getByText("Add your photo first.")).toBeVisible();
    expect(await barriers(page), "the photo step").toEqual([]);
    expect(await sidewaysOverflow(page)).toEqual([]);
  });
});

test.describe("what moves", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("the garment comes out from behind the photo, a line passes with every answer, the parcel opens once", async ({ page, request }) => {
    const moves = await recordMoves(page);
    const questions = recordQuestions(page);
    await openShopper(page, request);
    await addPhoto(page);
    await expect(news(page)).toHaveText("Your preview is ready.", { timeout: 15_000 });
    await expect(page.locator("[data-slot^=flap]")).toHaveCount(0);

    const made = await moves();
    const of = (slot: string) => movesOf(made, slot);
    expect(of("making-garment")).toEqual([[620, 0]]);
    expect(of("making-plus")).toEqual([[260, 380]]);
    const answers = questions.filter(({ answer }) => answer.poll_after_ms !== null).length;
    expect(of("making-line")).toEqual(Array(answers).fill([900, 0]));
    expect(of("flap-left")).toEqual([[900, 60]]);
    expect(of("flap-right")).toEqual([[860, 140]]);
    expect(of("edge")).toEqual([[300, 640]]);

    await page.reload();
    await expect(picture(page)).toHaveAttribute("alt", /on your photo$/);
    expect(await moves()).toEqual([]);
  });
});
