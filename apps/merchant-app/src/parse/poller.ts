import { PARSE_TIMEOUT_MS, POLL_INTERVAL_MS } from '../constants';
import type { ParseResultDto } from '../api/parse';

export interface PollerState {
  status: 'running' | 'done' | 'failed' | 'error';
  progress: number;
  background: boolean;
  error?: string | null;
  dishCount?: number;
}

export interface PollerDeps {
  fetchResult(menuId: string, taskId: string): Promise<ParseResultDto>;
  onUpdate(state: PollerState): void;
  intervalMs?: number;
  timeoutMs?: number;
  now?(): number;
}

// M2：3s 轮询；>120s 转后台（服务端 background 标记为准，客户端超时兜底）；网络错误不中断轮询
export function createParsePoller(deps: PollerDeps) {
  const interval = deps.intervalMs ?? POLL_INTERVAL_MS;
  const timeout = deps.timeoutMs ?? PARSE_TIMEOUT_MS;
  const now = deps.now ?? Date.now;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  let startedAt = 0;

  const tick = async (menuId: string, taskId: string): Promise<void> => {
    if (stopped) return;
    let state: PollerState | null = null;
    try {
      const r = await deps.fetchResult(menuId, taskId);
      if (r.status === 'done') {
        state = {
          status: 'done',
          progress: 100,
          background: r.background ?? false,
          dishCount: r.dishes?.length ?? 0,
        };
      } else if (r.status === 'failed') {
        state = { status: 'failed', progress: r.progress, background: false, error: r.error };
      } else {
        const background = (r.background ?? false) || now() - startedAt > timeout;
        state = { status: 'running', progress: r.progress, background };
      }
    } catch {
      // 单次轮询失败不终止任务（弱网容忍）
      state = { status: 'error', progress: 0, background: now() - startedAt > timeout };
    }
    if (stopped) return;
    deps.onUpdate(state);
    if (state.status === 'running' || state.status === 'error') {
      timer = setTimeout(() => void tick(menuId, taskId), interval);
    }
  };

  return {
    start(menuId: string, taskId: string): void {
      stopped = false;
      startedAt = now();
      void tick(menuId, taskId);
    },
    stop(): void {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
