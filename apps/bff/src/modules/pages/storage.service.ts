import { Injectable, OnModuleInit } from '@nestjs/common';
import { createHash } from 'crypto';
import { copyFileSync, existsSync, mkdirSync } from 'fs';
import { join, resolve } from 'path';
import { envStr } from '../../common/env';

export type FileKind = 'raw' | 'enhanced';

// 本地目录模拟对象存储（decision-log：presign 返回指向 BFF 自身的带 token 上传 URL）
@Injectable()
export class StorageService implements OnModuleInit {
  onModuleInit(): void {
    for (const kind of ['raw', 'enhanced'] as const) {
      mkdirSync(this.dir(kind), { recursive: true });
    }
  }

  root(): string {
    return resolve(process.cwd(), envStr('STORAGE_DIR', './storage'));
  }

  dir(kind: FileKind): string {
    return join(this.root(), kind);
  }

  filePath(kind: FileKind, pageId: string): string {
    return join(this.dir(kind), `${pageId}.bin`);
  }

  exists(kind: FileKind, pageId: string): boolean {
    return existsSync(this.filePath(kind, pageId));
  }

  // Mock 增强：直接复制原图作为“增强图”
  makeEnhanced(pageId: string): void {
    mkdirSync(this.dir('enhanced'), { recursive: true });
    copyFileSync(this.filePath('raw', pageId), this.filePath('enhanced', pageId));
  }

  uploadToken(pageId: string): string {
    const secret = envStr('UPLOAD_TOKEN_SECRET', 'mock-secret');
    return createHash('sha256').update(`${pageId}:${secret}`).digest('hex').slice(0, 32);
  }

  fileUrlPath(kind: FileKind, pageId: string): string {
    return `/v1/files/${kind}/${pageId}`;
  }
}
