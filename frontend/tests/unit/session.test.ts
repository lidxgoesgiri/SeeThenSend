import { afterEach, describe, expect, test, vi } from "vitest";
import { tokenStore } from "@/lib/session";

function fakeStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("tokenStore", () => {
  test("remembers a token on this device until it is cleared", () => {
    vi.stubGlobal("localStorage", fakeStorage());
    tokenStore("workspace").set("w-1");
    expect(tokenStore("workspace").get()).toBe("w-1");
    tokenStore("workspace").clear();
    expect(tokenStore("workspace").get()).toBeNull();
  });

  test("keeps the tokens of the store and the study apart", () => {
    vi.stubGlobal("localStorage", fakeStorage());
    tokenStore("workspace").set("w-1");
    expect(tokenStore("study").get()).toBeNull();
  });

  test("keeps working in memory when the browser blocks storage", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new DOMException("denied", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("denied", "SecurityError");
      },
      removeItem: () => {
        throw new DOMException("denied", "SecurityError");
      },
    });
    const store = tokenStore("workspace");
    store.set("w-2");
    expect(store.get()).toBe("w-2");
    store.clear();
    expect(store.get()).toBeNull();
  });

  test("tells its listeners about every change", () => {
    vi.stubGlobal("localStorage", fakeStorage());
    const store = tokenStore("workspace");
    const heard = vi.fn();
    const stop = store.subscribe(heard);
    store.set("w-3");
    store.clear();
    stop();
    store.set("w-4");
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
