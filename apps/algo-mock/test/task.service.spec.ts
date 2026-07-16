import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TaskService } from '../src/task.service';

const PAGES = [{ page_id: 'p1' }, { page_id: 'p2' }];
const REQ = { menu_id: 'menu-x', pages: [{ page_id: 'p1', image_url: 'u1' }, { page_id: 'p2', image_url: 'u2' }] };

describe('algo-mock TaskService', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: 0 });
    process.env.ALGO_MOCK_DELAY_MS = '1000';
    process.env.ALGO_MOCK_TIMEOUT_DONE_MS = '5000';
  });
  afterEach(() => {
    jest.useRealTimers();
    delete process.env.ALGO_MOCK_DELAY_MS;
    delete process.env.ALGO_MOCK_TIMEOUT_DONE_MS;
    delete process.env.ALGO_MOCK_SCENARIO;
  });

  it('rejects empty pages and unknown scenario/fixture', () => {
    const svc = new TaskService();
    expect(() => svc.create({ menu_id: 'm', pages: [] })).toThrow(BadRequestException);
    expect(() => svc.create(REQ, 'nope')).toThrow(BadRequestException);
    expect(() => svc.create(REQ, 'normal', 'nope')).toThrow(BadRequestException);
    expect(() => svc.get('missing')).toThrow(NotFoundException);
  });

  it('normal: running before delay, done with fixture dishes after', () => {
    const svc = new TaskService();
    const { task_id } = svc.create(REQ, 'normal', 'jp_print');
    expect(svc.get(task_id).status).toBe('running');
    jest.setSystemTime(1500);
    const r = svc.get(task_id);
    expect(r.status).toBe('done');
    expect(r.dishes!.length).toBeGreaterThanOrEqual(15);
    expect(r.dishes![0]).not.toHaveProperty('mock_case');
    expect(r.dishes![0]).not.toHaveProperty('page_index');
    expect(PAGES.map((p) => p.page_id)).toContain(r.dishes![0].page_id);
  });

  it('low_conf: confidences scaled below auto-pass threshold for most dishes', () => {
    const svc = new TaskService();
    const dishes = svc.buildDishes({ scenario: 'low_conf', fixture: 'jp_print', pages: PAGES });
    const below = dishes.filter((d) => d.confidence.overall < 0.85);
    expect(below.length).toBe(dishes.length);
  });

  it('fail: reports failed with error after delay', () => {
    const svc = new TaskService();
    const { task_id } = svc.create(REQ, 'fail');
    jest.setSystemTime(1500);
    expect(svc.get(task_id)).toMatchObject({ status: 'failed', error: 'UNREADABLE_IMAGE' });
  });

  it('timeout: still running after normal delay, done after hold', () => {
    const svc = new TaskService();
    const { task_id } = svc.create(REQ, 'timeout');
    jest.setSystemTime(3000);
    expect(svc.get(task_id).status).toBe('running');
    jest.setSystemTime(6000);
    expect(svc.get(task_id).status).toBe('done');
  });

  it('spreads dishes across provided pages by page_index hint', () => {
    const svc = new TaskService();
    const dishes = svc.buildDishes({ scenario: 'normal', fixture: 'jp_print', pages: PAGES });
    const pageIds = new Set(dishes.map((d) => d.page_id));
    expect(pageIds).toEqual(new Set(['p1', 'p2']));
  });
});
