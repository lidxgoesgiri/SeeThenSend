import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { play } from "@/lib/motion/play";

const root = { dataset: { motion: "on" } };
const device = { calm: false };

function moving() {
  const animations: { cancel: ReturnType<typeof vi.fn>; finished: Promise<unknown> }[] = [];
  const animate = vi.fn(() => {
    const animation = { cancel: vi.fn(), finished: Promise.resolve() };
    animations.push(animation);
    return animation;
  });
  const element = { animate } as unknown as Element;
  return { element, animate, animations };
}

beforeEach(() => {
  root.dataset.motion = "on";
  device.calm = false;
  vi.stubGlobal("document", { documentElement: root });
  vi.stubGlobal("matchMedia", () => ({ matches: device.calm }));
  vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: (name: string) => `value of ${name}` }));
});
afterEach(() => vi.unstubAllGlobals());

describe("play", () => {
  test("holds the first frame during the delay and lets the page decide the last one", async () => {
    const { element, animate } = moving();
    await play(element, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: 120, curve: "turn" });
    expect(animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], {
      easing: "value of --turn",
      duration: 420,
      delay: 120,
      fill: "backwards",
    });
  });

  test("a new move takes over from the one still running on the same element", () => {
    const { element, animations } = moving();
    void play(element, [{ opacity: 0 }], { duration: 420 });
    void play(element, [{ opacity: 1 }], { duration: 420 });
    expect(animations[0]?.cancel).toHaveBeenCalledOnce();
    expect(animations[1]?.cancel).not.toHaveBeenCalled();
  });

  test("does nothing when motion is off, on the page or on the device", async () => {
    const { element, animate } = moving();
    root.dataset.motion = "off";
    await expect(play(element, [{ opacity: 0 }], { duration: 420 })).resolves.toBe(true);
    root.dataset.motion = "on";
    device.calm = true;
    await expect(play(element, [{ opacity: 0 }], { duration: 420 })).resolves.toBe(true);
    expect(animate).not.toHaveBeenCalled();
  });

  test("a browser that refuses the move never breaks the screen", async () => {
    const element = {
      animate: () => {
        throw new Error("unsupported easing");
      },
    } as unknown as Element;
    await expect(play(element, [{ opacity: 0 }], { duration: 420 })).resolves.toBe(true);
    await expect(play(null, [{ opacity: 0 }], { duration: 420 })).resolves.toBe(true);
  });

  test("the move that was taken over knows it, so only the last one cleans up", async () => {
    const element = {
      animate: () => {
        let refuse: (reason: unknown) => void = () => {};
        const finished = new Promise((resolve, reject) => {
          refuse = reject;
          setTimeout(resolve, 10);
        });
        return { cancel: () => refuse(new DOMException("cancelled", "AbortError")), finished };
      },
    } as unknown as Element;
    const first = play(element, [{ opacity: 0 }], { duration: 10 });
    const second = play(element, [{ opacity: 1 }], { duration: 10 });
    expect([await first, await second]).toEqual([false, true]);
  });
});
