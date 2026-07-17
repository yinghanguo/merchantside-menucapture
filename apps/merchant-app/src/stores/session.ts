import { create } from 'zustand';
import { createJSONStorage, persist, StateStorage } from 'zustand/middleware';
import { DEMO_SHOPS } from '../constants';

export type Lang = 'en' | 'ja' | 'th' | 'zh-Hant';
export const LANGS: Lang[] = ['en', 'ja', 'th', 'zh-Hant'];

export interface SessionState {
  shopId: string;
  lang: Lang;
  switchShop(): void;
  setLang(lang: Lang): void;
}

export function createSessionStore(storage: StateStorage, name = 'menu-capture-session') {
  return create<SessionState>()(
    persist(
      (set, get) => ({
        shopId: DEMO_SHOPS[0],
        lang: 'zh-Hant',
        switchShop() {
          const i = DEMO_SHOPS.indexOf(get().shopId as (typeof DEMO_SHOPS)[number]);
          set({ shopId: DEMO_SHOPS[(i + 1) % DEMO_SHOPS.length] });
        },
        setLang(lang) {
          set({ lang });
        },
      }),
      { name, storage: createJSONStorage(() => storage) },
    ),
  );
}

export type SessionStore = ReturnType<typeof createSessionStore>;
