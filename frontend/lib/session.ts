/** Used only when the browser blocks storage: the token then lives as long as the page. */
const memory = new Map<string, string>();
const listeners = new Set<() => void>();

/** Where this device keeps the token of its demo store, or of its place in the study. */
export function tokenStore(name: "workspace" | "study") {
  const key = `sts-${name}`;
  const changed = () => listeners.forEach((listener) => listener());
  return {
    get(): string | null {
      try {
        return memory.get(key) ?? localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set(token: string) {
      try {
        localStorage.setItem(key, token);
      } catch {
        memory.set(key, token);
      }
      changed();
    },
    clear() {
      memory.delete(key);
      try {
        localStorage.removeItem(key);
      } catch {
        // Nothing was stored there.
      }
      changed();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** Where this device keeps the key of its demo store. */
export const storeKey = tokenStore("workspace");
