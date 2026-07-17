import type { StateStorage } from 'zustand/middleware';

export const memoryStorage = (): StateStorage & { dump(): Record<string, string> } => {
  const data: Record<string, string> = {};
  return {
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
    dump: () => data,
  };
};
