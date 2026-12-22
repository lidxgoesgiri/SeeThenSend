import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./app";

/** One part of every scene that follows the page, and what of it changes on the way. */
const SCENES = [
  { scene: "the link unfolds", part: ".opening .piece", changes: "rotate" },
  { scene: "the tape is pulled", part: ".how .seal", changes: "clipPath" },
  { scene: "the garment sweeps over the shop photo", part: ".worn .swept", changes: "clipPath" },
  { scene: "the squares fill", part: ".hundred .square", changes: "opacity" },
  { scene: "what is true slides in", part: ".wont .truth", changes: "translate" },
  { scene: "the bars grow", part: ".measured .bar", changes: "scale" },
  { scene: "the box opens", part: ".gate .flap", changes: "rotate" },
] as const;

const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

/** How a part looks at even steps down the page, and at the same steps on the way back. */
const scrub = (page: Page, { part, changes }: (typeof SCENES)[number]) =>
  page.evaluate(
    async ({ part, changes }) => {
      const moving = document.querySelector(part);
      const scene = moving?.closest("section");
      if (!moving || !scene) throw new Error(`There is no ${part}.`);
      const frame = () => new Promise(requestAnimationFrame);
      const { top, height } = scene.getBoundingClientRect();
      // Close enough together for the shortest move, a bar that grows within a tenth of the screen.
      const steps = Array.from({ length: 31 }, (_, i) => top + scrollY - innerHeight + ((height + innerHeight) * i) / 30);
      const look = async (y: number) => {
        scrollTo({ top: y, behavior: "instant" });
        await frame();
        await frame();
        return getComputedStyle(moving)[changes];
      };
      const down: string[] = [];
      for (const y of steps) down.push(await look(y));
      const up: string[] = [];
      for (const y of steps.toReversed()) up.unshift(await look(y));
      return { down, up };
    },
    { part, changes },
  );

/** Down to the end in steps of half a screen, and back to the top. */
const walk = (page: Page) =>
  page.evaluate(async () => {
    const pause = () => new Promise((done) => setTimeout(done, 40));
    for (const direction of [1, -1]) {
      for (let i = 0; i < (2 * document.documentElement.scrollHeight) / innerHeight; i++) {
        scrollBy({ top: (direction * innerHeight) / 2, behavior: "instant" });
        await pause();
      }
    }
  });

/** Where everything stands on the page. The switch for motion is only there where there is something to switch. */
const layout = (page: Page) =>
  page.evaluate(async () => {
    scrollTo({ top: 0, behavior: "instant" });
    await new Promise(requestAnimationFrame);
    return [...document.querySelectorAll("main *, footer *")]
      .filter((element) => element.checkVisibility() && !element.closest("[role=switch]"))
      .map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return `${element.localName}.${element.classList[0]} ${[x, y, width, height].map(Math.round)}`;
      });
  });

/** Every line of text that is there to be read and cannot be read. */
const unreadable = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("h1, h2, h3, p, dt, dd, summary, button, a")]
      .filter((element) => element.checkVisibility({ visibilityProperty: true }) && !element.closest("[aria-hidden]"))
      .filter((element) => {
        for (let it: Element | null = element; it; it = it.parentElement) {
          const { opacity, clipPath, rotate } = getComputedStyle(it);
          if (Number(opacity) < 0.6 || clipPath !== "none" || !["none", "0deg"].includes(rotate)) return true;
        }
        return false;
      })
      .map((element) => element.outerHTML.slice(0, 120)),
  );

/** What follows the scroll, and what goes on for ever. */
const animations = (page: Page) =>
  page.evaluate(() => {
    const all = document.getAnimations();
    return {
      scrolled: all.filter(({ timeline }) => !(timeline instanceof DocumentTimeline)).length,
      endless: all.filter(({ effect }) => effect?.getComputedTiming().iterations === Infinity).length,
      all: all.length,
    };
  });

const bars = (page: Page) => page.locator(".measured .bar");

test.describe("on a device without a wish", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  for (const size of SIZES) {
    test(`every scene follows the page down and back up at ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto("/");
      await expect(bars(page)).toHaveCount(5);
      for (const scene of SCENES) {
        const { down, up } = await scrub(page, scene);
        expect.soft(new Set(down).size, scene.scene).toBeGreaterThan(2);
        expect.soft(up, `${scene.scene}, backwards`).toEqual(down);
      }
      expect((await animations(page)).endless).toBe(0);
    });
  }

  test("the opening moves when the page opens, a heading when it is first seen, and neither again", async ({ page }) => {
    await page.addInitScript(() => {
      const moved = new Map<EventTarget | null, string[]>();
      Object.assign(window, { moved });
      addEventListener("animationstart", ({ animationName, target }) => {
        if (/^(rise|lift|unfold|crease)$/.test(animationName)) moved.set(target, [...(moved.get(target) ?? []), animationName]);
      });
    });
    await page.goto("/");
    await walk(page);
    await walk(page);
    const moved = await page.evaluate(() => [...(window as unknown as { moved: Map<Element, string[]> }).moved.values()]);
    expect(moved.filter((names) => names.length > 1)).toEqual([]);
    expect(new Set(moved.flat())).toEqual(new Set(["rise", "lift", "unfold", "crease"]));
    await expect(page.locator("[data-enter]")).toHaveCount(await page.locator("[data-enter=in]").count());
  });

  test("the wheel of a mouse glides", async ({ page }) => {
    await page.goto("/");
    await expect(bars(page)).toHaveCount(5);
    await page.mouse.move(700, 400);
    const stops = page.evaluate(
      () =>
        new Promise<number[]>((done) => {
          const passed: number[] = [];
          (function look() {
            if (passed.at(-1) !== scrollY) passed.push(scrollY);
            if (scrollY < 114) requestAnimationFrame(look);
            else done(passed);
          })();
        }),
    );
    await page.mouse.wheel(0, 120);
    const passed = await stops;
    expect(passed.at(-1)).toBe(114);
    expect(passed.length).toBeGreaterThan(5);
  });

  test("a browser that cannot tie a move to the scroll shows the same page as one without motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(bars(page)).toHaveCount(5);
    const still = await layout(page);

    await page.emulateMedia({ reducedMotion: "no-preference" });
    let rewritten = 0;
    await page.route("**/*.css", async (route) => {
      const response = await route.fetch();
      const css = (await response.text()).replaceAll(/\(animation-timeline:\s*view\(\)\)/g, () => {
        rewritten++;
        return "(display:nothing)";
      });
      await route.fulfill({ response, body: css });
    });
    await page.reload();
    await expect(bars(page)).toHaveCount(5);
    expect(rewritten).toBeGreaterThan(5);
    await walk(page);
    await expect.poll(async () => (await animations(page)).all).toBe(0);
    expect(await layout(page)).toEqual(still);
    expect(await unreadable(page)).toEqual([]);
  });

  for (const size of SIZES) {
    test(`whoever uses the keys sees every stop at ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto("/");
      await expect(bars(page)).toHaveCount(5);
      for (const key of ["Tab", "Shift+Tab"]) {
        const stops: { name: string; isSeen: boolean }[] = [];
        for (;;) {
          await page.keyboard.press(key);
          const stop = await page.evaluate(async () => {
            const focused = document.activeElement;
            if (!focused || focused === document.body) return null;
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
            // The bar of a phone needs a moment to come back.
            await Promise.all(document.querySelector("header")!.getAnimations().map(({ finished }) => finished));
            const target = focused.closest("label") ?? focused;
            const { x, y, width, height } = target.getBoundingClientRect();
            const front = document.elementFromPoint(x + width / 2, y + height / 2);
            let opacity = 1;
            for (let it: Element | null = target; it; it = it.parentElement) opacity *= Number(getComputedStyle(it).opacity);
            return { name: target.textContent ?? "", isSeen: target.contains(front) && opacity === 1 };
          });
          if (!stop) break;
          stops.push(stop);
        }
        expect(stops.length).toBeGreaterThan(15);
        expect(stops.filter(({ isSeen }) => !isSeen).map(({ name }) => `${key}: ${name}`)).toEqual([]);
      }
    });
  }

  for (const size of SIZES) {
    test(`a scene stands still while the keys are used in it at ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto("/");
      await expect(bars(page)).toHaveCount(5);
      /** The page moves until this stands just above the edge of the screen, so that the focus does not move it again. */
      const bringIn = (it: Locator) =>
        it.evaluate(async (element) => {
          scrollBy({ top: element.getBoundingClientRect().bottom - innerHeight + 12, behavior: "instant" });
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        });
      const isInFront = (element: Element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      };
      const turned = (part: string) => page.locator(part).evaluate((it) => getComputedStyle(it).rotate);

      const enter = page.locator("#open").getByRole("button");
      await page.locator("#meas").getByRole("link").focus();
      await bringIn(enter);
      expect(await turned(".gate .flap.first")).toMatch(/ -?\d/);
      await page.keyboard.press("Tab");
      await expect(enter).toBeFocused();
      expect(await turned(".gate .flap.first")).toBe("none");
      expect(await enter.evaluate(isInFront)).toBe(true);

      const cancel = page.locator("#opening").getByRole("button", { name: "Cancel my order" });
      await cancel.focus();
      await page.evaluate(() => scrollBy({ top: innerHeight / 2, behavior: "instant" }));
      expect(await turned(".opening .phone")).toBe("none");
      await cancel.blur();
      await expect.poll(() => turned(".opening .phone")).toMatch(/^y -\d/);
    });
  }
});

for (const size of SIZES) {
  test(`with motion switched off everything is there and stays where it is at ${size.width} px`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/");
    await expect(bars(page)).toHaveCount(5);
    const asked = await layout(page);
    expect(await unreadable(page)).toEqual([]);
    expect((await animations(page)).all).toBe(0);
    // No room is left for scenes that are not played.
    expect(await page.evaluate(() => document.querySelector(".opening .second")!.clientHeight / innerHeight)).toBeLessThan(1.2);

    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect.poll(async () => (await animations(page)).scrolled).toBeGreaterThan(20);
    expect(await layout(page)).not.toEqual(asked);
    await page.getByRole("switch", { name: "Motion" }).first().press("Space");
    await expect.poll(async () => (await animations(page)).all).toBe(0);
    expect(await layout(page)).toEqual(asked);
    expect(await unreadable(page)).toEqual([]);
  });
}
