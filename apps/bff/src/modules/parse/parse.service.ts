import { Injectable } from '@nestjs/common';
import type { MenuPage, ParseTask } from '@prisma/client';
import {
  AlgoDishOut,
  CONFIDENCE_AUTO_PASS_THRESHOLD,
  ERRORS,
  Quality,
} from '@menu-capture/shared';
import { AppException } from '../../common/app.exception';
import { envInt, envStr } from '../../common/env';
import { applyEvent, getOwnedMenu } from '../../common/menu-access';
import { requireString } from '../../common/validators';
import { dishToDto } from '../../mappers';
import { PrismaService } from '../../prisma/prisma.service';
import { MessageStubService } from '../review/message.stub';
import { AlgoClient } from './algo.client';

const parseQuality = (s: string | null): Quality | null =>
  s == null ? null : (JSON.parse(s) as Quality);

@Injectable()
export class ParseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly algo: AlgoClient,
    private readonly messages: MessageStubService,
  ) {}

  async start(
    shopId: string,
    menuId: string,
    mockHeaders: { scenario?: string; fixture?: string },
  ) {
    const menu = await getOwnedMenu(this.prisma, shopId, menuId);
    const pages = await this.prisma.menuPage.findMany({
      where: { menu_id: menuId, deleted_at: null },
      orderBy: { page_index: 'asc' },
    });
    this.assertPagesReady(pages);

    await applyEvent(this.prisma, menu, 'start_parse');
    const task = await this.prisma.parseTask.create({ data: { menu_id: menuId } });

    try {
      const { task_id: algoTaskId } = await this.algo.parse(
        {
          menu_id: menuId,
          pages: pages.map((p) => ({
            page_id: p.page_id,
            image_url: `${envStr('PUBLIC_BASE_URL', '')}${p.raw_image_url ?? ''}`,
          })),
        },
        mockHeaders,
      );
      await this.prisma.parseTask.update({
        where: { task_id: task.task_id },
        data: { algo_task_id: algoTaskId },
      });
    } catch {
      // 算法服务不可达：任务失败，菜单回落 draft（A2）
      await this.prisma.parseTask.update({
        where: { task_id: task.task_id },
        data: { status: 'failed', error: 'ALGO_UNAVAILABLE', finished_at: new Date() },
      });
      const fresh = await this.prisma.menu.findUnique({ where: { menu_id: menuId } });
      if (fresh) {
        await applyEvent(this.prisma, fresh, 'parse_failed', {
          last_parse_error: 'ALGO_UNAVAILABLE',
        });
      }
      throw new AppException(ERRORS.ALGO_UNAVAILABLE);
    }
    return { task_id: task.task_id };
  }

  async result(shopId: string, menuId: string, taskId: unknown) {
    await getOwnedMenu(this.prisma, shopId, menuId);
    const id = requireString(taskId, 'task_id');
    const task = await this.prisma.parseTask.findFirst({
      where: { task_id: id, menu_id: menuId },
    });
    if (!task) throw new AppException(ERRORS.TASK_NOT_FOUND);

    if (task.status === 'done') return this.doneResponse(task);
    if (task.status === 'failed') {
      return { status: 'failed' as const, progress: task.progress, error: task.error };
    }
    return this.pollAlgo(task);
  }

  private async pollAlgo(task: ParseTask) {
    if (!task.algo_task_id) {
      return { status: 'running' as const, progress: 0, background: task.background };
    }
    let algoResult;
    try {
      algoResult = await this.algo.getTask(task.algo_task_id);
    } catch {
      throw new AppException(ERRORS.ALGO_UNAVAILABLE);
    }

    if (algoResult.status === 'running') {
      let background = task.background;
      // M2：解析超时转后台，完成后走站内消息（打桩）提醒
      const elapsed = Date.now() - task.created_at.getTime();
      if (!background && elapsed > envInt('PARSE_TIMEOUT_MS', 120_000)) {
        background = true;
        await this.prisma.parseTask.update({
          where: { task_id: task.task_id },
          data: { background: true, progress: algoResult.progress },
        });
      } else {
        await this.prisma.parseTask.update({
          where: { task_id: task.task_id },
          data: { progress: algoResult.progress },
        });
      }
      return { status: 'running' as const, progress: algoResult.progress, background };
    }

    if (algoResult.status === 'failed') {
      await this.markFailed(task, algoResult.error ?? 'PARSE_FAILED');
      return {
        status: 'failed' as const,
        progress: 100,
        error: algoResult.error ?? 'PARSE_FAILED',
      };
    }

    await this.persistDone(task, algoResult.dishes ?? []);
    const fresh = await this.prisma.parseTask.findUnique({ where: { task_id: task.task_id } });
    return this.doneResponse(fresh ?? task);
  }

  private async markFailed(task: ParseTask, error: string): Promise<void> {
    const updated = await this.prisma.parseTask.updateMany({
      where: { task_id: task.task_id, status: 'running' },
      data: { status: 'failed', error, progress: 100, finished_at: new Date() },
    });
    if (updated.count === 0) return; // 并发轮询已处理
    const menu = await this.prisma.menu.findUnique({ where: { menu_id: task.menu_id } });
    if (menu && menu.status === 'parsing') {
      await applyEvent(this.prisma, menu, 'parse_failed', { last_parse_error: error });
    }
  }

  private async persistDone(task: ParseTask, algoDishes: AlgoDishOut[]): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // 条件更新兼并发锁：仅第一个把 running→done 的轮询负责落库
      const updated = await tx.parseTask.updateMany({
        where: { task_id: task.task_id, status: 'running' },
        data: { status: 'done', progress: 100, finished_at: new Date() },
      });
      if (updated.count === 0) return;

      await tx.dishItem.deleteMany({ where: { menu_id: task.menu_id } });
      await tx.dishItem.createMany({
        data: algoDishes.map((d, i) => ({
          menu_id: task.menu_id,
          page_id: d.page_id,
          bbox_json: JSON.stringify(d.bbox),
          name_original: d.name_original,
          lang: d.lang,
          name_zh: d.name_zh,
          name_en: d.name_en,
          translation_source: d.translation_source,
          description: d.description ?? null,
          category: d.category ?? null,
          category_std: d.category_std ?? null,
          prices_json: JSON.stringify(d.prices),
          tags_json: JSON.stringify(d.tags ?? []),
          confidence_json: JSON.stringify(d.confidence),
          confirm_status:
            d.confidence.overall >= CONFIDENCE_AUTO_PASS_THRESHOLD ? 'auto_pass' : 'need_confirm',
          sort_index: i,
        })),
      });

      const menu = await tx.menu.findUnique({ where: { menu_id: task.menu_id } });
      if (menu && menu.deleted_at == null && menu.status === 'parsing') {
        await tx.menu.update({
          where: { menu_id: task.menu_id },
          data: { status: 'pending_confirm', last_parse_error: null },
        });
      }
    });

    if (task.background) {
      const menu = await this.prisma.menu.findUnique({ where: { menu_id: task.menu_id } });
      if (menu) {
        await this.messages.record(menu.shop_id, 'menu_parse_done', { menu_id: task.menu_id });
      }
    }
  }

  private async doneResponse(task: ParseTask) {
    const dishes = await this.prisma.dishItem.findMany({
      where: { menu_id: task.menu_id, deleted_at: null },
      orderBy: { sort_index: 'asc' },
    });
    return {
      status: 'done' as const,
      progress: 100,
      background: task.background,
      dishes: dishes.map(dishToDto),
    };
  }

  private assertPagesReady(pages: MenuPage[]): void {
    if (pages.length === 0) {
      throw new AppException(ERRORS.PAGES_NOT_READY, { reason: 'no_pages' });
    }
    const notReady = pages
      .map((p) => {
        if (p.upload_status !== 'uploaded') return { page_id: p.page_id, reason: 'not_uploaded' };
        const q = parseQuality(p.quality_json);
        if (!q) return { page_id: p.page_id, reason: 'quality_not_checked' };
        if (!q.passed) return { page_id: p.page_id, reason: 'quality_failed' };
        return null;
      })
      .filter((x): x is { page_id: string; reason: string } => x != null);
    if (notReady.length > 0) {
      throw new AppException(ERRORS.PAGES_NOT_READY, { pages: notReady });
    }
  }
}
