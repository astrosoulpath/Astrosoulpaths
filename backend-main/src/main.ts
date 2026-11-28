import './common/observability/production-log-init';
import { ProductionLogger } from './common/observability/production-logger';
import { SafeHttpExceptionFilter } from './common/observability/safe-http-exception.filter';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { createBullMQQueueOptions } from './infrastructure/bullmq/bullmq.config';
import { Queue } from 'bullmq';
import { setupBullBoard } from './infrastructure/bullmq/bull-board';
import { UserService } from './module/user/user.service';
import { createAdminHttpMiddleware } from './common/auth/admin-identity-policy';
import { createHttpCorsOptions } from './config/http-cors.config';
import { runtimePrismaOptions } from './config/runtime-database-isolation';

async function bootstrap() {
  runtimePrismaOptions();
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    ...(process.env.NODE_ENV === 'production'
      ? { logger: new ProductionLogger() }
      : {}),
  });
  app.useGlobalFilters(new SafeHttpExceptionFilter());
  app.enableCors(createHttpCorsOptions());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  const isBullBoardEnabled = process.env.ENABLE_BULL_BOARD === 'true';

  if (isBullBoardEnabled) {
    const kundliQueue = new Queue('Kundli', createBullMQQueueOptions());

    app.use('/admin/queues', createAdminHttpMiddleware(app.get(UserService)));

    setupBullBoard(app, [kundliQueue]);
  }

  const port = Number(process.env.PORT) || 3000;
  await app.listen(port, '0.0.0.0');

  console.log(`Server running on port ${port}`);
}
void bootstrap().catch(() => {
  process.stderr.write('{"event":"bootstrap_failed"}\n');
  process.exit(1);
});
