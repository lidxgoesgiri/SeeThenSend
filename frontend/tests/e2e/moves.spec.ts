import type { Page } from "@playwright/test";
import { comesToRest, expect, movesOf, openBoard, recordMoves, test, type Move } from "./app";

test.use({ viewport: { width: 1440, height: 900 }, contextOptions: { reducedMotion: "no-preference" } });

const phone = (page: Page) => page.getByRole("region", { name: "Shopper's phone" });
const prepare = (page: Page) => page.getByRole("button", { name: "Prepare the message" });
const link = (page: Page) => phone(page).getByRole("button", { name: "Open the link" });
const row = (page: Page, name: RegExp) => page.getByRole("region", { name: "Orders", exact: true }).getByRole("link", { name });

/** The rows follow as soon as the list has been read again. */
const rowsMoved = (moves: () => Promise<Move[]>) =>
  expect.poll(async () => movesOf(await moves(), "row").length).toBeGreaterThan(1);
const atOnce = (moves: Move[], slot: string) => new Set(movesOf(moves, slot).map(String));
const at = (moves: Move[], slot: string) => moves.find((move) => move.slot === slot)?.at ?? NaN;

test("the message rises out of its envelope and then arrives on the phone; opened, it pulls the tape", async ({ page, request }) => {
  const moves = await recordMoves(page);
  await openBoard(page, request);
  await expect(prepare(page)).toBeVisible();
  await expect(page.getByText("Held until")).toBeVisible();
  expect(await moves()).toEqual([]);

  await prepare(page).click();
  await rowsMoved(moves);
  let made = await moves();
  expect(movesOf(made, "letter")).toEqual([[620, 0]]);
  expect(movesOf(made, "status")).toEqual([[420, 160]]);
  expect(movesOf(made, "log-time")).toEqual([[200, 240]]);
  expect(movesOf(made, "log-dot")).toEqual([[200, 240]]);
  expect(movesOf(made, "log-text")).toEqual([[220, 280]]);
  expect(movesOf(made, "bubble")).toEqual([[450, 380]]);
  expect(atOnce(made, "row")).toEqual(new Set(["320,0"]));
  expect(movesOf(made, "bar"), "carried along by its row").toEqual([]);
  expect(at(made, "row") - at(made, "status"), "the list follows the order").toBeGreaterThan(160);
  await comesToRest(page);

  const before = made.length;
  await link(page).click();
  await expect(page.getByText("Ritu opened it")).toBeVisible();
  made = (await moves()).slice(before);
  expect(made).toMatchObject([
    { slot: "tape", duration: 420, delay: 0 },
    { slot: "log-time", duration: 200, delay: 120 },
    { slot: "log-dot", duration: 200, delay: 120 },
    { slot: "log-text", duration: 220, delay: 160 },
  ]);
  await comesToRest(page);
});

test("the answer moves the phone first and then the store; a reload shows both lying still", async ({ page, request }) => {
  const moves = await recordMoves(page);
  await openBoard(page, request, 1006);
  await prepare(page).click();
  await link(page).click();
  await expect(page.getByText("Ritu opened it")).toBeVisible();
  await phone(page).getByRole("radio", { name: "Mustard" }).check();
  await rowsMoved(moves);
  await comesToRest(page);

  const before = (await moves()).length;
  await phone(page).getByRole("button", { name: "Send it in Mustard" }).click();
  await expect(phone(page).getByRole("heading", { name: "Thanks, Ritu." })).toBeFocused();
  const since = async () => (await moves()).slice(before);
  await rowsMoved(since);
  const made = await since();
  expect(movesOf(made, "tape")).toEqual([[420, 0]]);
  expect(movesOf(made, "stamp")).toEqual([[360, 220]]);
  expect(movesOf(made, "receipt")).toEqual([[140, 570]]);
  expect(movesOf(made, "status")).toEqual([[420, 0]]);
  expect(movesOf(made, "log-dot")).toEqual([[200, 120], [200, 200]]);
  expect(movesOf(made, "log-text")).toEqual([[220, 160], [220, 240]]);
  expect(atOnce(made, "row")).toEqual(new Set(["320,0"]));
  expect(movesOf(made, "letter")).toEqual([]);
  expect(at(made, "status") - at(made, "tape"), "the cause is seen before its effect").toBeGreaterThanOrEqual(120);
  expect(at(made, "row") - at(made, "status"), "the list follows the order").toBeGreaterThan(160);
  await comesToRest(page);

  await page.reload();
  await expect(phone(page).getByRole("heading", { name: "Thanks, Ritu." })).toBeVisible();
  await expect(page.getByText("Released by Ritu")).toBeVisible();
  expect(await moves()).toEqual([]);
});

test("another tab moves nothing, another order only the bar next to it", async ({ page, request }) => {
  const moves = await recordMoves(page);
  await openBoard(page, request, 1006);
  await expect(page.getByText("Held until")).toBeVisible();
  for (const [tab, orders] of [["Done", 2], ["All", 6]] as const) {
    await page.getByRole("link", { name: new RegExp(`^${tab} `) }).click();
    await expect(page.getByRole("region", { name: "Orders", exact: true }).getByRole("listitem")).toHaveCount(orders);
  }
  expect(await moves()).toEqual([]);

  await row(page, /Neha/).click();
  await expect(phone(page).getByRole("heading", { name: "Neha, shall we send it?" })).toBeVisible();
  expect(await moves()).toMatchObject([{ slot: "bar", duration: 320, delay: 0 }]);
  await comesToRest(page);
});

test("an order opens while the list is still moving", async ({ page, request }) => {
  await openBoard(page, request, 1006);
  await expect(prepare(page)).toBeVisible();
  const browser = await page.context().newCDPSession(page);
  await browser.send("Animation.enable");
  await browser.send("Animation.setPlaybackRate", { playbackRate: 0.05 });
  await prepare(page).click();
  await expect(row(page, /Waiting for Ritu/)).toBeVisible();
  // By keyboard: the row that is on its way may be passing over the others.
  await row(page, /Priya/).press("Enter");
  await expect(phone(page).getByRole("heading", { name: "Priya, shall we send it?" })).toBeVisible();
});

test("with motion switched off the same changes are simply there", async ({ page, request }) => {
  await page.addInitScript(() => localStorage.setItem("sts-motion", "off"));
  const moves = await recordMoves(page);
  await openBoard(page, request, 1006);
  await prepare(page).click();
  await expect(row(page, /Waiting for Ritu/)).toBeVisible();
  await expect(link(page)).toBeInViewport({ ratio: 1 });
  expect(await moves()).toEqual([]);
});
