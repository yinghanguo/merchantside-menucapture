import { AUTO_RETRY_LIMIT } from '../constants';
import type { PageEntry, UploadQueueStore } from '../stores/uploadQueue';
import { backoffMs, hashSeed } from './backoff';

export interface UploaderDeps {
  store: UploadQueueStore;
  presign(
    menuId: string,
    pageIndex: number,
    fileSize: number,
    md5: string,
  ): Promise<{ page_id: string; upload_urls: string[] }>;
  putFile(url: string, localUri: string): Promise<void>;
  complete(
    menuId: string,
    pageId: string,
  ): Promise<{ quality: { passed: boolean } | null; enhanced_image_url: string | null }>;
  fileSize(localUri: string): Promise<number>;
  sleep?(ms: number): Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// 单页全流程：presign → PUT → complete(质检/增强)；失败指数退避自动重试 ≤3 次
export async function processEntry(deps: UploaderDeps, localId: string): Promise<PageEntry> {
  const sleep = deps.sleep ?? defaultSleep;
  const s = () => deps.store.getState();

  for (;;) {
    const entry = s().entries[localId];
    if (!entry || entry.status !== 'captured') return entry;
    try {
      const size = await deps.fileSize(entry.local_uri);
      const md5 = hashSeed(`${entry.local_uri}:${size}:${entry.page_index}`);
      const pre = await deps.presign(entry.menu_id, entry.page_index, size, md5);
      s().transition(localId, 'presigned', { page_id: pre.page_id, upload_url: pre.upload_urls[0] });

      s().transition(localId, 'uploading');
      await deps.putFile(pre.upload_urls[0], entry.local_uri);
      s().transition(localId, 'uploaded');

      s().transition(localId, 'checking');
      const done = await deps.complete(entry.menu_id, pre.page_id);
      if (done.quality?.passed) {
        s().transition(localId, 'ready', {
          quality: done.quality as PageEntry['quality'],
          enhanced_url: done.enhanced_image_url ?? undefined,
          error_key: undefined,
        });
      } else {
        s().transition(localId, 'quality_failed', {
          quality: (done.quality ?? undefined) as PageEntry['quality'],
          error_key: 'menu_capture.pages.quality_failed_reason',
        });
      }
      return s().entries[localId];
    } catch {
      const current = s().entries[localId];
      if (!current) return current;
      const attempts = current.attempts + 1;
      s().transition(localId, 'upload_failed', {
        attempts,
        error_key: 'menu_capture.pages.upload_failed_hint',
      });
      if (attempts >= AUTO_RETRY_LIMIT) return s().entries[localId];
      await sleep(backoffMs(attempts));
      s().transition(localId, 'captured', { attempts });
    }
  }
}

// 整单顺序消费（并发 1，行为可预期；进度聚合由 UI 从 store 读取）
export async function runQueue(deps: UploaderDeps, menuId: string) {
  const pages = deps.store.getState().pagesOf(menuId);
  for (const p of pages) {
    if (p.status === 'captured') {
      await processEntry(deps, p.local_id);
    }
  }
  const after = deps.store.getState().pagesOf(menuId);
  return {
    total: after.length,
    ready: after.filter((p) => p.status === 'ready').length,
    quality_failed: after.filter((p) => p.status === 'quality_failed').length,
    upload_failed: after.filter((p) => p.status === 'upload_failed').length,
  };
}
