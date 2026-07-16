import 'reflect-metadata';
import { loadDotEnv, envInt } from './common/env';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  loadDotEnv(__dirname + '/..');
  const app = await NestFactory.create(AppModule);
  const port = envInt('PORT', 4000);
  await app.listen(port);
  console.log(`[bff] listening on :${port}`);
}

void bootstrap();
