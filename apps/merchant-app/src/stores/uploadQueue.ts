import { create } from 'zustand';
import { createJSONStorage, persist, StateStorage } from 'zustand/middleware';
import type { Quality } from '@menu-capture/shared';
import { MAX_MENU_PAGES } from '@menu-capture/shared';
import { CAMERA_CAPTURE_LIMIT } from '../constants';

export type PageStatus =
  | 'captured'
  | 'presigned'
  | 'uploading'
  | 'uploaded'
  | 'checking'
  | 'ready'
  | 'quality_failed'
  | 'upload_failed';

export type PageSource = 'camera' | 'album' | 'pdf' | 'mock';

export interface PageEntry {
  local_id: string;
  menu_id: string;
  page_index: number;
  local_uri: string;
  source: PageSource;
  status: PageStatus;
  attempts: number;
  page_id?: string;
  upload_url?: string;
  enhanced_url?: string;
  quality?: Quality;
  error_key?: string;
}

export interface MenuParseState {
  task_id?: string;
  background?: boolean;
}

// 客户端页级状态机：弱网/杀进程恢复的依据。任何非法跳转直接抛错（单测覆盖全矩阵）
const PAGE_TRANSITIONS: Record<PageStatus, PageStatus[]> = {
  captured: ['presigned', 'upload_failed'], // presign 本身失败也计入上传失败

  presigned: ['uploading', 'upload_failed'],
  uploading: ['uploaded', 'upload_failed'],
  uploaded: ['checking'],
  checking: ['ready', 'quality_failed', 'upload_failed'],
  upload_failed: ['captured'], // 重试：回起点重新 presign（同 index 替换）
  quality_failed: ['captured'], // 重拍
  ready: ['captured'], // 重拍替换
};

export type AddPageResult =
  | { ok: true; entry: PageEntry }
  | { ok: false; reason: 'camera_limit' | 'page_limit' };

export interface UploadQueueState {
  entries: Record<string, PageEntry>;
  order: Record<string, string[]>;
  parse: Record<string, MenuParseState>;
  addPage(menuId: string, localUri: string, source: PageSource): AddPageResult;
  transition(localId: string, next: PageStatus, patch?: Partial<PageEntry>): void;
  retake(localId: string, newUri: string, source: PageSource): void;
  removeLocal(localId: string): void;
  move(menuId: string, localId: string, dir: -1 | 1): void;
  pagesOf(menuId: string): PageEntry[];
  cameraCountOf(menuId: string): number;
  setParse(menuId: string, patch: MenuParseState): void;
  clearMenu(menuId: string): void;
  // 杀进程恢复：进行中状态回退到可重跑的起点（presign 同 index 替换保证幂等）
  recoverInterrupted(): void;
}

let seq = 0;
const nextId = (): string => `p_${Date.now().toString(36)}_${(seq++).toString(36)}`;

export function createUploadQueueStore(storage: StateStorage, name = 'menu-capture-queue') {
  return create<UploadQueueState>()(
    persist(
      (set, get) => ({
        entries: {},
        order: {},
        parse: {},

        addPage(menuId, localUri, source) {
          const ids = get().order[menuId] ?? [];
          if (ids.length >= MAX_MENU_PAGES) return { ok: false, reason: 'page_limit' };
          if (source === 'camera' && get().cameraCountOf(menuId) >= CAMERA_CAPTURE_LIMIT) {
            return { ok: false, reason: 'camera_limit' };
          }
          const entry: PageEntry = {
            local_id: nextId(),
            menu_id: menuId,
            page_index: ids.length + 1,
            local_uri: localUri,
            source,
            status: 'captured',
            attempts: 0,
          };
          set((s) => ({
            entries: { ...s.entries, [entry.local_id]: entry },
            order: { ...s.order, [menuId]: [...ids, entry.local_id] },
          }));
          return { ok: true, entry };
        },

        transition(localId, next, patch = {}) {
          const entry = get().entries[localId];
          if (!entry) throw new Error(`unknown page entry: ${localId}`);
          if (!PAGE_TRANSITIONS[entry.status].includes(next)) {
            throw new Error(`illegal page transition: ${entry.status} -> ${next}`);
          }
          set((s) => ({
            entries: { ...s.entries, [localId]: { ...entry, ...patch, status: next } },
          }));
        },

        retake(localId, newUri, source) {
          const entry = get().entries[localId];
          if (!entry) throw new Error(`unknown page entry: ${localId}`);
          get().transition(localId, 'captured', {
            local_uri: newUri,
            source,
            attempts: 0,
            quality: undefined,
            error_key: undefined,
            page_id: undefined,
            upload_url: undefined,
            enhanced_url: undefined,
          });
        },

        removeLocal(localId) {
          const entry = get().entries[localId];
          if (!entry) return;
          set((s) => {
            const entries = { ...s.entries };
            delete entries[localId];
            const ids = (s.order[entry.menu_id] ?? []).filter((id) => id !== localId);
            // 全部未上传时保持 page_index 连续；已有上传后不重排（BFF 不要求连续）
            const allCaptured = ids.every((id) => entries[id]?.status === 'captured');
            if (allCaptured) {
              ids.forEach((id, i) => {
                entries[id] = { ...entries[id], page_index: i + 1 };
              });
            }
            return { entries, order: { ...s.order, [entry.menu_id]: ids } };
          });
        },

        move(menuId, localId, dir) {
          const ids = [...(get().order[menuId] ?? [])];
          const from = ids.indexOf(localId);
          const to = from + dir;
          if (from < 0 || to < 0 || to >= ids.length) return;
          const entries = get().entries;
          // M1 P0：仅在整单未开始上传前允许调序
          if (!ids.every((id) => entries[id]?.status === 'captured')) return;
          [ids[from], ids[to]] = [ids[to], ids[from]];
          set((s) => {
            const updated = { ...s.entries };
            ids.forEach((id, i) => {
              updated[id] = { ...updated[id], page_index: i + 1 };
            });
            return { order: { ...s.order, [menuId]: ids }, entries: updated };
          });
        },

        pagesOf(menuId) {
          const s = get();
          return (s.order[menuId] ?? []).map((id) => s.entries[id]).filter(Boolean);
        },

        cameraCountOf(menuId) {
          return get()
            .pagesOf(menuId)
            .filter((p) => p.source === 'camera').length;
        },

        setParse(menuId, patch) {
          set((s) => ({ parse: { ...s.parse, [menuId]: { ...s.parse[menuId], ...patch } } }));
        },

        clearMenu(menuId) {
          set((s) => {
            const entries = { ...s.entries };
            for (const id of s.order[menuId] ?? []) delete entries[id];
            const order = { ...s.order };
            delete order[menuId];
            const parse = { ...s.parse };
            delete parse[menuId];
            return { entries, order, parse };
          });
        },

        recoverInterrupted() {
          set((s) => {
            const entries = { ...s.entries };
            for (const [id, e] of Object.entries(entries)) {
              if (['presigned', 'uploading', 'uploaded', 'checking'].includes(e.status)) {
                entries[id] = { ...e, status: 'captured' };
              }
            }
            return { entries };
          });
        },
      }),
      { name, storage: createJSONStorage(() => storage) },
    ),
  );
}

export type UploadQueueStore = ReturnType<typeof createUploadQueueStore>;
