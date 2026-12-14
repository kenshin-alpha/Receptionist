import 'reflect-metadata';
import type { IncomingMessage, ServerResponse } from 'http';
import express, { Express, urlencoded, json } from 'express';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from '../../backend/src/app.module';

let cachedApp: Express | null = null;
let bootPromise: Promise<Express> | null = null;

async function bootstrap(): Promise<Express> {
  const expressApp = express();
  const nest = await NestFactory.create(AppModule, new ExpressAdapter(expressApp), {
    logger: ['error', 'warn', 'log'],
  });
  nest.use(urlencoded({ extended: true }));
  nest.use(
    json({
      verify: (req: any, _res, buf) => {
        const u: string = req.originalUrl || req.url || '';
        if (u.includes('/payments/webhook')) req.rawBody = buf;
      },
    }),
  );
  nest.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  await nest.init();
  return expressApp;
}

async function getApp(): Promise<Express> {
  if (cachedApp) return cachedApp;
  if (!bootPromise) bootPromise = bootstrap();
  cachedApp = await bootPromise;
  return cachedApp;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const app = await getApp();
    // Strip the /api prefix so Nest controllers see their declared paths.
    if (req.url) {
      if (req.url === '/api') req.url = '/';
      else if (req.url.startsWith('/api/')) req.url = req.url.slice(4);
    }
    (app as any)(req, res);
  } catch (err) {
    console.error('Nest bootstrap failed', err);
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ error: 'internal_server_error' }));
  }
}

export const config = {
  api: { bodyParser: false },
  maxDuration: 30,
};
