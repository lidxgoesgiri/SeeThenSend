import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./app";

/** One part of every scene that follows the page, and what of it changes on the way. */
const SCENES = [
  { scene: "the link unfolds", part: ".opening .piece .shade", changes: "opacity" },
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

/** For how many pixels of scrolling a step can be read from start to end while the picture is done telling it. */
const toldTogether = (page: Page) =>
  page.evaluate(async () => {
    const steps = [...document.querySelectorAll(".how .step")];
    const part = (selector: string) => getComputedStyle(document.querySelector(`.how ${selector}`)!);
    const isIn = (value: number) => value > 0.99;
    const told = {
      colour: () => isIn(Number(part(".in-colour").opacity)),
      waiting: () => isIn(Number(part(".tag").opacity)) && /-180deg/.test(part(".turns").rotate),
      released: () => !/[1-9]/.test(part(".seal").clipPath),
    };
    const isRead = (step: Element) =>
      [...step.querySelectorAll("h3, p")].every((text) => {
        const { x, top, bottom } = text.getBoundingClientRect();
        return [top + 2, bottom - 2].every((y) => y > 0 && y < innerHeight && text.contains(document.elementFromPoint(x + 4, y)));
      });
    const list = document.querySelector(".how .steps")!;
    const from = list.getBoundingClientRect().top + scrollY - innerHeight;
    const pixels = { colour: 0, waiting: 0, released: 0 };
    const early: string[] = [];
    const every = 20;
    for (let y = from; y < from + list.clientHeight + innerHeight; y += every) {
      scrollTo({ top: y, behavior: "instant" });
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      (["colour", "waiting", "released"] as const).forEach((what, i) => {
        if (!told[what]()) return;
        if (isRead(steps[i + 1]!)) pixels[what] += every;
        else if (steps[i + 1]!.getBoundingClientRect().top > innerHeight) early.push(`${what} at ${Math.round(y)}`);
      });
    }
    return { pixels, early };
  });

/** Moves the page until this stands in the middle of the screen. */
const readAt = (page: Page, selector: string) =>
  page.locator(selector).evaluate(async (element) => {
    scrollBy({ top: element.getBoundingClientRect().top - innerHeight / 2, behavior: "instant" });
    await new Promise((done) => setTimeout(done, 150));
  });

/** The bar with the switch is there again as soon as somebody scrolls up. */
const turnRound = async (page: Page) => {
  await page.evaluate(() => scrollBy({ top: -40, behavior: "instant" }));
  await expect.poll(() => page.getByRole("banner").evaluate((bar) => bar.getBoundingClientRect().top)).toBe(0);
};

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
    await expect(page.locator("[data-enter=waiting]")).toHaveCount(0);
  });

  test("on a phone every word stays upright on its way", async ({ page }) => {
    await page.setViewportSize(SIZES[0]!);
    await page.goto("/");
    await expect(bars(page)).toHaveCount(5);
    const tilted = await page.evaluate(async () => {
      const words = [...document.querySelectorAll<HTMLElement>("main :is(h1, h2, h3, p, dt, dd, summary, button, a)")].filter(
        (it) => it.checkVisibility({ visibilityProperty: true }) && !it.closest("[aria-hidden]"),
      );
      await Promise.all(document.querySelector("#opening")!.getAnimations({ subtree: true }).filter(({ timeline }) => timeline instanceof DocumentTimeline).map(({ finished }) => finished));
      const found = new Set<string>();
      for (let y = 0; y < document.documentElement.scrollHeight - innerHeight; y += 60) {
        scrollTo({ top: y, behavior: "instant" });
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        for (const it of words) {
          const { top, bottom, width, height } = it.getBoundingClientRect();
          if (bottom < 0 || top > innerHeight) continue;
          // Whatever is turned in space is drawn in another size than it was laid out in.
          if (Math.abs(height - it.offsetHeight) > 1 || Math.abs(width - it.offsetWidth) > 1) found.add(it.textContent.trim().slice(0, 50));
        }
      }
      return [...found];
    });
    expect(tilted).toEqual([]);
  });

  for (const size of [...SIZES, { width: 360, height: 640 }]) {
    test(`the picture tells the step that is being read at ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto("/");
      const { pixels, early } = await toldTogether(page);
      expect(early).toEqual([]);
      for (const [what, together] of Object.entries(pixels)) expect.soft(together, what).toBeGreaterThanOrEqual(80);
      expect(pixels.waiting, "that the parcel waits is what this is about").toBeGreaterThanOrEqual(120);
    });
  }

  for (const size of SIZES) {
    test(`the stage is never empty and the picture never without a head at ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto("/");
      const { unfolded, cuts } = await page.evaluate(async () => {
        const goTo = async (y: number) => {
          scrollTo({ top: y, behavior: "instant" });
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        };
        const topOf = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().top + scrollY;
        const area = ({ width, height }: DOMRect) => width * height;
        await goTo(topOf(".opening .second"));
        const pieces = [...document.querySelectorAll(".opening .piece")];
        const seen = pieces.reduce((sum, piece) => sum + area(piece.getBoundingClientRect()), 0);
        const unfolded = seen / area(pieces[0]!.parentElement!.getBoundingClientRect());

        const cuts = new Set<string>();
        const from = topOf(".how .steps") - innerHeight;
        for (let y = from; y < from + 2 * innerHeight; y += 40) {
          await goTo(y);
          cuts.add(getComputedStyle(document.querySelector(".how .card")!).clipPath);
        }
        return { unfolded, cuts: [...cuts] };
      });
      expect(unfolded, "the leaflet opens while the stage stands up").toBeGreaterThan(0.3);
      expect(cuts.length).toBeGreaterThan(3);
      expect(cuts.filter((cut) => !/^(none|inset\(0)/.test(cut)), "the frame opens from the top").toEqual([]);
    });
  }

  test("what came in does not come in again when the keys leave it, or when motion is switched on again", async ({ page }) => {
    await page.goto("/");
    await expect(bars(page)).toHaveCount(5);
    await walk(page);
    await readAt(page, "#faq details:nth-of-type(3)");
    await expect.poll(async () => page.evaluate(() => document.getAnimations().filter((move) => move instanceof CSSAnimation && move.timeline instanceof DocumentTimeline).length)).toBe(0);
    await page.evaluate(() => {
      const again: string[] = [];
      Object.assign(window, { again });
      addEventListener("animationstart", ({ animationName, target }) => again.push(`${animationName} ${(target as Element).textContent?.slice(0, 20)}`));
    });
    await page.locator("#faq summary").first().focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press("Tab");
    const motion = page.getByRole("switch", { name: "Motion" }).first();
    await motion.click();
    await motion.click();
    await page.waitForTimeout(200);
    const again = await page.evaluate(() => (window as unknown as { again: string[] }).again);
    expect(again.filter((name) => /^(unfold|crease)/.test(name))).toEqual([]);
  });

  test("whoever switches motion off in the middle of the page goes on reading where they were", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(bars(page)).toHaveCount(5);
    const motion = page.getByRole("switch", { name: "Motion" }).first();
    for (const place of ["#how .step:nth-child(3) h3", "#worn h2", "#wont li:nth-child(3)", "#meas h2", "#faq h2"]) {
      await readAt(page, place);
      await turnRound(page);
      const top = () => page.locator(place).evaluate((element) => element.getBoundingClientRect().top);
      const before = await top();
      for (const next of ["off", "on"]) {
        await motion.click();
        await page.waitForTimeout(120);
        expect.soft(Math.abs((await top()) - before), `${place}, switched ${next}`).toBeLessThan(24);
      }
    }
  });

  for (const size of [...SIZES, { width: 1366, height: 650 }]) {
    test(`the bar that comes back leaves the picture alone at ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto("/");
      await readAt(page, "#how .step:nth-child(3) h3");
      await turnRound(page);
      const { bottom } = await page.getByRole("banner").evaluate((it) => it.getBoundingClientRect().toJSON());
      expect(await page.locator(".how [data-slot=proof]").evaluate((it) => it.getBoundingClientRect().top)).toBeGreaterThanOrEqual(bottom);
    });
  }

  for (const width of [1024, 1180]) {
    test(`no sentence leaves the screen on its way at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      const furthest = await page.evaluate(async () => {
        let right = 0;
        const section = document.querySelector("#wont")!;
        const from = section.getBoundingClientRect().top + scrollY - innerHeight;
        for (let y = from; y < from + section.clientHeight + innerHeight; y += 40) {
          scrollTo({ top: y, behavior: "instant" });
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          for (const truth of section.querySelectorAll(".truth")) right = Math.max(right, truth.getBoundingClientRect().right);
        }
        return right;
      });
      expect(furthest).toBeLessThan(width + 1);
    });
  }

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
            // The bar needs a moment to come back.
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
      // On a phone it stands still for everybody.
      await expect.poll(() => turned(".opening .phone")).toMatch(size.width < 768 ? /^none$/ : /^y -\d/);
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
