/**
 * Tests only: an empty in-memory localStorage. Newer Node versions have their own localStorage, which is
 * switched off unless Node is started with a storage file and then hides the browser one, so specs that
 * use the cart install this instead: vi.stubGlobal('localStorage', memoryStorage()).
 */
export function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  };
}
