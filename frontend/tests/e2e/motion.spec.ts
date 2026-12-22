import { expect, test } from "./app";

/** What moves while the pointer rests on the link back. */
const moves = async (page: import("@playwright/test").Page) => {
  await page.goto("/nowhere");
  await page.getByRole("main").getByRole("link").hover();
  return page.evaluate(() => document.getAnimations().length);
};

test.describe("on a device without a wish", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("the switch works from the keyboard, stops every move and is remembered", async ({ page }) => {
    expect(await moves(page)).toBeGreaterThan(0);

    await page.goto("/");
    const motion = page.getByRole("banner").getByRole("switch", { name: "Motion" });
    // How far the lever stands from the left end.
    const lever = () =>
      motion.locator("span span").evaluate((it) => it.getBoundingClientRect().left - it.parentElement!.getBoundingClientRect().left);
    await expect(motion).toBeChecked();
    expect(await lever()).toBe(20);
    for (let i = 0; i < 20 && !(await motion.evaluate((it) => it === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
    }
    await page.keyboard.press("Space");
    await expect(motion).not.toBeChecked();
    expect(await lever()).toBe(4);

    await page.reload();
    await expect(motion).not.toBeChecked();
    expect(await moves(page)).toBe(0);
  });
});

test("a device that asks for less motion always wins, so there is nothing to switch", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "on");
  await expect(page.getByRole("switch", { name: "Motion" })).toHaveCount(0);
  expect(await moves(page)).toBe(0);
});
