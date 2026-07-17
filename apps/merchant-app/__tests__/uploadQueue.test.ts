import { MAX_MENU_PAGES } from '@menu-capture/shared';
import { CAMERA_CAPTURE_LIMIT } from '../src/constants';
import { createUploadQueueStore, PageStatus } from '../src/stores/uploadQueue';
import { memoryStorage } from './helpers';

const MENU = 'menu-1';
const newStore = () => createUploadQueueStore(memoryStorage(), `test-${Math.random()}`);

describe('uploadQueue store', () => {
  it('enforces camera limit (≤10, 产品确认) while album can continue', () => {
    const store = newStore();
    const s = store.getState();
    for (let i = 0; i < CAMERA_CAPTURE_LIMIT; i++) {
      expect(s.addPage(MENU, `u${i}`, 'camera').ok).toBe(true);
    }
    const over = s.addPage(MENU, 'u-over', 'camera');
    expect(over).toEqual({ ok: false, reason: 'camera_limit' });
    expect(s.addPage(MENU, 'u-album', 'album').ok).toBe(true);
    expect(store.getState().pagesOf(MENU)).toHaveLength(CAMERA_CAPTURE_LIMIT + 1);
  });

  it('enforces total page limit (契约 MAX_MENU_PAGES=30)', () => {
    const store = newStore();
    const s = store.getState();
    for (let i = 0; i < MAX_MENU_PAGES; i++) {
      expect(s.addPage(MENU, `u${i}`, 'album').ok).toBe(true);
    }
    expect(s.addPage(MENU, 'u-over', 'album')).toEqual({ ok: false, reason: 'page_limit' });
  });

  it('guards page status transitions (full matrix)', () => {
    const legal: Array<[PageStatus, PageStatus]> = [
      ['captured', 'presigned'],
      ['captured', 'upload_failed'],
      ['presigned', 'uploading'],
      ['presigned', 'upload_failed'],
      ['uploading', 'uploaded'],
      ['uploading', 'upload_failed'],
      ['uploaded', 'checking'],
      ['checking', 'ready'],
      ['checking', 'quality_failed'],
      ['checking', 'upload_failed'],
      ['upload_failed', 'captured'],
      ['quality_failed', 'captured'],
      ['ready', 'captured'],
    ];
    const all: PageStatus[] = [
      'captured',
      'presigned',
      'uploading',
      'uploaded',
      'checking',
      'ready',
      'quality_failed',
      'upload_failed',
    ];
    const legalSet = new Set(legal.map(([f, n]) => `${f}:${n}`));
    for (const from of all) {
      for (const next of all) {
        const store = newStore();
        const { entry } = store.getState().addPage(MENU, 'u', 'album') as {
          ok: true;
          entry: { local_id: string };
        };
        // 将条目直接置于 from 状态（绕过 guard 造起点）
        store.setState((s) => ({
          entries: { ...s.entries, [entry.local_id]: { ...s.entries[entry.local_id], status: from } },
        }));
        const act = () => store.getState().transition(entry.local_id, next);
        if (legalSet.has(`${from}:${next}`)) {
          expect(act).not.toThrow();
        } else {
          expect(act).toThrow(/illegal page transition/);
        }
      }
    }
  });

  it('reorders only while all pages are captured, keeping page_index contiguous', () => {
    const store = newStore();
    const s = store.getState();
    const a = (s.addPage(MENU, 'a', 'album') as { entry: { local_id: string } }).entry;
    const b = (s.addPage(MENU, 'b', 'album') as { entry: { local_id: string } }).entry;
    s.move(MENU, b.local_id, -1);
    let pages = store.getState().pagesOf(MENU);
    expect(pages.map((p) => p.local_uri)).toEqual(['b', 'a']);
    expect(pages.map((p) => p.page_index)).toEqual([1, 2]);

    store.getState().transition(pages[0].local_id, 'presigned');
    store.getState().move(MENU, a.local_id, -1); // 已开始上传：拒绝调序
    pages = store.getState().pagesOf(MENU);
    expect(pages.map((p) => p.local_uri)).toEqual(['b', 'a']);
  });

  it('removeLocal reindexes when all captured', () => {
    const store = newStore();
    const s = store.getState();
    const a = (s.addPage(MENU, 'a', 'album') as { entry: { local_id: string } }).entry;
    s.addPage(MENU, 'b', 'album');
    s.addPage(MENU, 'c', 'album');
    store.getState().removeLocal(a.local_id);
    const pages = store.getState().pagesOf(MENU);
    expect(pages.map((p) => [p.local_uri, p.page_index])).toEqual([
      ['b', 1],
      ['c', 2],
    ]);
  });

  it('retake resets entry to captured with fresh uri and cleared server fields', () => {
    const store = newStore();
    const { entry } = store.getState().addPage(MENU, 'old', 'camera') as {
      ok: true;
      entry: { local_id: string };
    };
    store.setState((st) => ({
      entries: {
        ...st.entries,
        [entry.local_id]: {
          ...st.entries[entry.local_id],
          status: 'quality_failed',
          page_id: 'srv-1',
          attempts: 2,
        },
      },
    }));
    store.getState().retake(entry.local_id, 'new', 'camera');
    const e = store.getState().entries[entry.local_id];
    expect(e).toMatchObject({ status: 'captured', local_uri: 'new', attempts: 0 });
    expect(e.page_id).toBeUndefined();
  });

  it('recoverInterrupted resets in-flight statuses to captured (杀进程恢复)', () => {
    const store = newStore();
    const uris = ['a', 'b', 'c', 'd', 'e', 'f'];
    const ids = uris.map(
      (u) =>
        (store.getState().addPage(MENU, u, 'album') as { entry: { local_id: string } }).entry
          .local_id,
    );
    const statuses: PageStatus[] = [
      'presigned',
      'uploading',
      'uploaded',
      'checking',
      'ready',
      'quality_failed',
    ];
    store.setState((st) => {
      const entries = { ...st.entries };
      ids.forEach((id, i) => {
        entries[id] = { ...entries[id], status: statuses[i] };
      });
      return { entries };
    });
    store.getState().recoverInterrupted();
    const after = store.getState().pagesOf(MENU);
    expect(after.map((p) => p.status)).toEqual([
      'captured',
      'captured',
      'captured',
      'captured',
      'ready', // 终态保留
      'quality_failed', // 终态保留
    ]);
  });

  it('persists queue state through storage (断点续传依据)', async () => {
    const storage = memoryStorage();
    const name = 'persist-test';
    const store = createUploadQueueStore(storage, name);
    store.getState().addPage(MENU, 'a', 'camera');
    store.getState().setParse(MENU, { task_id: 'task-1' });
    await new Promise((r) => setTimeout(r, 0)); // 等待异步持久化
    const revived = createUploadQueueStore(storage, name);
    await new Promise((r) => setTimeout(r, 0));
    expect(revived.getState().pagesOf(MENU)).toHaveLength(1);
    expect(revived.getState().parse[MENU]?.task_id).toBe('task-1');
  });
});
