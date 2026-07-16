import { Injectable } from '@nestjs/common';
import type { AlgoParseRequest, AlgoTaskResult } from '@menu-capture/shared';
import { envStr } from '../../common/env';

// BFF ↔ 算法服务（Mock）：契约见任务书第五章；A8 采用轮询
@Injectable()
export class AlgoClient {
  private base(): string {
    return envStr('ALGO_BASE_URL', 'http://localhost:4100');
  }

  async parse(
    req: AlgoParseRequest,
    mockHeaders: { scenario?: string; fixture?: string } = {},
  ): Promise<{ task_id: string }> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (mockHeaders.scenario) headers['x-mock-scenario'] = mockHeaders.scenario;
    if (mockHeaders.fixture) headers['x-mock-fixture'] = mockHeaders.fixture;
    const res = await fetch(`${this.base()}/algo/v1/parse`, {
      method: 'POST',
      headers,
      body: JSON.stringify(req),
    });
    if (!res.ok) throw new Error(`algo parse failed: ${res.status}`);
    return (await res.json()) as { task_id: string };
  }

  async getTask(algoTaskId: string): Promise<AlgoTaskResult> {
    const res = await fetch(`${this.base()}/algo/v1/tasks/${algoTaskId}`);
    if (!res.ok) throw new Error(`algo task query failed: ${res.status}`);
    return (await res.json()) as AlgoTaskResult;
  }
}
