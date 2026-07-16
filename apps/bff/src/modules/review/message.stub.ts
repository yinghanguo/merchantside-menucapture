import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

// 站内消息通道打桩（M2）：仅落库记录，真实通道由平台消息系统对接（Out of Scope）
@Injectable()
export class MessageStubService {
  constructor(private readonly prisma: PrismaService) {}

  async record(shopId: string, type: string, payload: Record<string, unknown>): Promise<void> {
    await this.prisma.stubMessage.create({
      data: { shop_id: shopId, type, payload: JSON.stringify(payload) },
    });
  }
}
