import 'reflect-metadata';
import type { IncomingMessage, ServerResponse } from 'http';
import express, { Express, urlencoded, json } from 'express';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
// Import the compiled build so @vercel/node's ncc bundler doesn't try to
// re-process the TypeScript decorators (which trip Turbopack's class hoisting).
// backend/package.json's build script runs `nest build` to produce dist/.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { AppModule } = require('../dist/app.module.js');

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
  const origins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (origins.length) {
    nest.enableCors({
      origin: origins,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      credentials: true,
    });
  }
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
    (app as any)(req, res);
  } catch (err: any) {
    console.error('Nest bootstrap failed', err);
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify({
        error: 'internal_server_error',
        message: err?.message ?? String(err),
      }),
    );
  }
}

export const config = {
  api: { bodyParser: false },
  maxDuration: 30,
};
