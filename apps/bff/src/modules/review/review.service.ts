import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { applyEvent } from '../../common/menu-access';
import { envInt } from '../../common/env';
import { PrismaService } from '../../prisma/prisma.service';
import { MessageStubService } from './message.stub';

// 机审打桩（decision-log）：提交后延迟 REVIEW_DELAY_MS 自动裁决；
// 任一菜品名含 "REJECT" 触发驳回，否则通过。真实审核系统对接为 Out of Scope。
const REJECT_TRIGGER = 'REJECT';
const REJECT_REASON_KEY = 'menu_capture.reject.forbidden_content_mock';

@Injectable()
export class ReviewService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReviewService.name);
  private readonly timers = new Set<NodeJS.Timeout>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly messages: MessageStubService,
  ) {}

  // 进程重启后恢复挂起的审核任务（模拟真实审核系统的独立性）
  async onModuleInit(): Promise<void> {
    const pending = await this.prisma.menu.findMany({
      where: { status: 'reviewing', deleted_at: null },
    });
    for (const menu of pending) this.schedule(menu.menu_id);
  }

  onModuleDestroy(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }

  schedule(menuId: string): void {
    const delay = envInt('REVIEW_DELAY_MS', 3000);
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      void this.decide(menuId).catch((e) =>
        this.logger.error(`mock review failed for ${menuId}: ${e}`),
      );
    }, delay);
    this.timers.add(timer);
  }

  async decide(menuId: string): Promise<void> {
    const menu = await this.prisma.menu.findFirst({
      where: { menu_id: menuId, deleted_at: null },
    });
    if (!menu || menu.status !== 'reviewing') return;

    const dishes = await this.prisma.dishItem.findMany({
      where: { menu_id: menuId, deleted_at: null },
    });
    const rejected = dishes.some((d) =>
      `${d.name_original} ${d.name_zh ?? ''} ${d.name_en ?? ''}`.includes(REJECT_TRIGGER),
    );

    if (rejected) {
      await applyEvent(this.prisma, menu, 'review_reject', { reject_reason: REJECT_REASON_KEY });
      await this.messages.record(menu.shop_id, 'menu_review_rejected', { menu_id: menuId });
    } else {
      await applyEvent(this.prisma, menu, 'review_pass', {
        live_at: new Date(),
        reject_reason: null,
      });
      await this.messages.record(menu.shop_id, 'menu_review_passed', { menu_id: menuId });
    }
  }
}
