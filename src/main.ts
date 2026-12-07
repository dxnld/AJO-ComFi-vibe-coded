import './neon/neon.env';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'fs';
import { join } from 'path';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });

  app.use(
    helmet({
      contentSecurityPolicy: false,
      xFrameOptions: false,
      crossOriginEmbedderPolicy: false,
    }),
  );

  const corsOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)
    : false;
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  const clientDist = join(process.cwd(), 'client', 'dist');
  const publicDir = join(process.cwd(), 'public');
  const distIndex = join(clientDist, 'index.html');
  const rootIndex = join(process.cwd(), 'index.html');

  if (existsSync(clientDist)) {
    app.useStaticAssets(clientDist);
  }
  if (existsSync(publicDir)) {
    app.useStaticAssets(publicDir);
  }

  const expressApp = app.getHttpAdapter().getInstance();

  expressApp.get('/health', (_req: any, res: any) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  expressApp.get('/', (_req: any, res: any) => {
    if (existsSync(distIndex)) {
      return res.sendFile(distIndex);
    }
    return res.sendFile(rootIndex);
  });

  const port = Number(process.env.PORT || 3000);
  await app.listen(port, '0.0.0.0');
}

bootstrap();