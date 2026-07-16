import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  ALGO_SCENARIOS,
  AlgoDish,
  AlgoDishOut,
  AlgoParseRequest,
  AlgoScenario,
  AlgoTaskResult,
  FIXTURE_NAMES,
  FIXTURES,
  FixtureName,
} from '@menu-capture/shared';

interface MockTask {
  task_id: string;
  scenario: AlgoScenario;
  fixture: FixtureName;
  pages: { page_id: string }[];
  created_at: number;
}

const envInt = (key: string, def: number): number => {
  const v = process.env[key];
  const n = v ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? n : def;
};

// 低置信场景：整体压低置信度，制造大量 need_confirm 条目
const LOW_CONF_FACTOR = 0.55;

@Injectable()
export class TaskService {
  private readonly tasks = new Map<string, MockTask>();

  create(req: AlgoParseRequest, scenarioHeader?: string, fixtureHeader?: string): { task_id: string } {
    if (!req?.menu_id || !Array.isArray(req.pages) || req.pages.length === 0) {
      throw new BadRequestException('menu_id and non-empty pages are required');
    }
    const scenario = (scenarioHeader ||
      process.env.ALGO_MOCK_SCENARIO ||
      'normal') as AlgoScenario;
    if (!ALGO_SCENARIOS.includes(scenario)) {
      throw new BadRequestException(`unknown scenario: ${scenario}`);
    }
    let fixture = fixtureHeader as FixtureName | undefined;
    if (fixture && !FIXTURE_NAMES.includes(fixture)) {
      throw new BadRequestException(`unknown fixture: ${fixture}`);
    }
    if (!fixture) {
      fixture = FIXTURE_NAMES[this.hash(req.menu_id) % FIXTURE_NAMES.length];
    }
    const task: MockTask = {
      task_id: randomUUID(),
      scenario,
      fixture,
      pages: req.pages.map((p) => ({ page_id: p.page_id })),
      created_at: Date.now(),
    };
    this.tasks.set(task.task_id, task);
    return { task_id: task.task_id };
  }

  get(taskId: string): AlgoTaskResult {
    const task = this.tasks.get(taskId);
    if (!task) throw new NotFoundException(`task not found: ${taskId}`);

    const delay = envInt('ALGO_MOCK_DELAY_MS', 1500);
    const timeoutDone = envInt('ALGO_MOCK_TIMEOUT_DONE_MS', 300_000);
    const elapsed = Date.now() - task.created_at;
    const base = { task_id: task.task_id, scenario: task.scenario };

    switch (task.scenario) {
      case 'timeout': {
        if (elapsed < timeoutDone) {
          return { ...base, status: 'running', progress: this.progress(elapsed, timeoutDone) };
        }
        return { ...base, status: 'done', progress: 100, dishes: this.buildDishes(task) };
      }
      case 'fail': {
        if (elapsed < delay) {
          return { ...base, status: 'running', progress: this.progress(elapsed, delay) };
        }
        return { ...base, status: 'failed', progress: 100, error: 'UNREADABLE_IMAGE' };
      }
      case 'normal':
      case 'low_conf': {
        if (elapsed < delay) {
          return { ...base, status: 'running', progress: this.progress(elapsed, delay) };
        }
        return { ...base, status: 'done', progress: 100, dishes: this.buildDishes(task) };
      }
    }
  }

  buildDishes(task: Pick<MockTask, 'scenario' | 'fixture' | 'pages'>): AlgoDishOut[] {
    const dishes = FIXTURES[task.fixture];
    return dishes.map((d) => this.toOut(d, task.pages, task.scenario));
  }

  private toOut(d: AlgoDish, pages: { page_id: string }[], scenario: AlgoScenario): AlgoDishOut {
    const { page_index, mock_case, ...rest } = d;
    void mock_case; // fixture 自描述字段，返回前剥离
    const idx = Math.min((page_index ?? 1) - 1, pages.length - 1);
    const scale = scenario === 'low_conf' ? LOW_CONF_FACTOR : 1;
    return {
      ...rest,
      page_id: pages[Math.max(idx, 0)].page_id,
      confidence: {
        overall: this.round(d.confidence.overall * scale),
        name: this.round(d.confidence.name * scale),
        price: this.round(d.confidence.price * scale),
      },
    };
  }

  private progress(elapsed: number, total: number): number {
    return Math.min(99, Math.floor((elapsed / total) * 100));
  }

  private round(n: number): number {
    return Math.round(n * 100) / 100;
  }

  private hash(s: string): number {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  }
}
