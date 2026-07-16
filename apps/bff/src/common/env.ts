import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

// 轻量 .env 加载（不引入 dotenv 依赖）；已存在的环境变量优先
export function loadDotEnv(dir = process.cwd()): void {
  const p = resolve(dir, '.env');
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    const [, key, raw] = m;
    if (process.env[key] !== undefined) continue;
    process.env[key] = raw.replace(/^["']|["']$/g, '');
  }
}

// 环境变量一律在调用时读取，保证测试可在建应用前注入
export const envStr = (key: string, def: string): string => process.env[key] ?? def;

export const envInt = (key: string, def: number): number => {
  const v = process.env[key];
  const n = v ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? n : def;
};
