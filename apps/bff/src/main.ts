import 'reflect-metadata';
import { loadDotEnv, envInt } from './common/env';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  loadDotEnv(__dirname + '/..');
  // Mock 阶段允许跨域：商家端 Web 预览（expo web，:8081）直连本地 BFF
  const app = await NestFactory.create(AppModule, { cors: true });
  const port = envInt('PORT', 4000);
  await app.listen(port);
  console.log(`[bff] listening on :${port}`);
}

void bootstrap();
