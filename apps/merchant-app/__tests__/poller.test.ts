import type { ParseResultDto } from '../src/api/parse';
import { createParsePoller, PollerState } from '../src/parse/poller';

// 假定时器下不能用 setTimeout 冲刷；排空微任务即可让 async tick 前进
const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('parse poller (M2)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const run = async (
    results: ParseResultDto[],
    opts: { timeoutMs?: number; nowStep?: number } = {},
  ) => {
    const states: PollerState[] = [];
    let i = 0;
    let clock = 0;
    const poller = createParsePoller({
      fetchResult: async () => {
        clock += opts.nowStep ?? 3000;
        return results[Math.min(i++, results.length - 1)];
      },
      onUpdate: (s) => states.push(s),
      intervalMs: 3000,
      timeoutMs: opts.timeoutMs ?? 120_000,
      now: () => clock,
    });
    poller.start('m', 't');
    for (let k = 0; k < results.length + 2; k++) {
      await flush();
      jest.advanceTimersByTime(3000);
    }
    await flush();
    poller.stop();
    return states;
  };

  it('polls until done and reports dish count', async () => {
    const states = await run([
      { status: 'running', progress: 30 },
      { status: 'running', progress: 70 },
      { status: 'done', progress: 100, dishes: Array(20).fill({}) as never },
    ]);
    expect(states.map((s) => s.status)).toEqual(['running', 'running', 'done']);
    expect(states.at(-1)).toMatchObject({ status: 'done', dishCount: 20 });
  });

  it('flags background after timeout (>120s 转后台)', async () => {
    const states = await run(
      [
        { status: 'running', progress: 10 },
        { status: 'running', progress: 20 },
        { status: 'done', progress: 100, dishes: [] },
      ],
      { timeoutMs: 5000, nowStep: 4000 }, // 第二次轮询即超时
    );
    expect(states[0].background).toBe(false);
    expect(states[1].background).toBe(true);
  });

  it('respects server-side background flag', async () => {
    const states = await run([
      { status: 'running', progress: 10, background: true },
      { status: 'done', progress: 100, dishes: [] },
    ]);
    expect(states[0].background).toBe(true);
  });

  it('stops on failed with error passthrough', async () => {
    const states = await run([{ status: 'failed', progress: 100, error: 'UNREADABLE_IMAGE' }]);
    expect(states).toHaveLength(1);
    expect(states[0]).toMatchObject({ status: 'failed', error: 'UNREADABLE_IMAGE' });
  });

  it('tolerates transient fetch errors and keeps polling (弱网)', async () => {
    let calls = 0;
    const states: PollerState[] = [];
    const poller = createParsePoller({
      fetchResult: async () => {
        calls++;
        if (calls === 1) throw new Error('network');
        return { status: 'done', progress: 100, dishes: [] };
      },
      onUpdate: (s) => states.push(s),
      intervalMs: 3000,
      now: () => 0,
    });
    poller.start('m', 't');
    await flush();
    jest.advanceTimersByTime(3000);
    await flush();
    poller.stop();
    expect(states.map((s) => s.status)).toEqual(['error', 'done']);
  });
});
