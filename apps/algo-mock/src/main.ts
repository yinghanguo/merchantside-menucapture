import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AlgoAppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AlgoAppModule);
  const port = parseInt(process.env.ALGO_PORT ?? '4100', 10);
  await app.listen(port);
  console.log(`[algo-mock] listening on :${port}`);
}

void bootstrap();
