import type { DishItemDto } from '@menu-capture/shared';
import { api } from './client';

export interface ParseResultDto {
  status: 'running' | 'done' | 'failed';
  progress: number;
  background?: boolean;
  error?: string | null;
  dishes?: DishItemDto[];
}

// Mock 场景通道（decision-log）：x-mock-scenario / x-mock-fixture 透传给 algo-mock
export const startParse = (menuId: string, mock: { scenario?: string; fixture?: string } = {}) => {
  const headers: Record<string, string> = {};
  if (mock.scenario) headers['x-mock-scenario'] = mock.scenario;
  if (mock.fixture) headers['x-mock-fixture'] = mock.fixture;
  return api<{ task_id: string }>(`/v1/menus/${menuId}/parse`, {
    method: 'POST',
    body: {},
    headers,
  });
};

export const getParseResult = (menuId: string, taskId: string) =>
  api<ParseResultDto>(`/v1/menus/${menuId}/parse-result?task_id=${encodeURIComponent(taskId)}`);
