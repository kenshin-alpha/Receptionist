import 'reflect-metadata';
import expressDefault from 'express';
import { NestFactory as NestFactoryImport } from '@nestjs/core';
import { ExpressAdapter as ExpressAdapterImport } from '@nestjs/platform-express';
import { ValidationPipe as ValidationPipeImport } from '@nestjs/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 30;

let cachedApp: any = null;
let bootPromise: Promise<any> | null = null;

async function bootstrap(): Promise<any> {
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const realRequire: NodeRequire = (0, eval)('require');
  const path = realRequire('path');
  const fs = realRequire('fs');

  const cwd = process.cwd();
  const candidates = [
    path.join(cwd, 'backend', 'dist', 'app.module.js'),
    path.join(cwd, '..', 'backend', 'dist', 'app.module.js'),
    path.join('/var/task', 'backend', 'dist', 'app.module.js'),
    path.join('/var/task', 'frontend', '..', 'backend', 'dist', 'app.module.js'),
  ];
  let backendPath: string | null = null;
  for (const p of candidates) {
    if (fs.existsSync(p)) { backendPath = p; break; }
  }
  if (!backendPath) {
    throw new Error(`backend/dist/app.module.js not found. cwd=${cwd}. Tried: ${candidates.join(' | ')}`);
  }

  const express = (expressDefault as any);
  const NestFactory = NestFactoryImport;
  const ExpressAdapter = ExpressAdapterImport;
  const ValidationPipe = ValidationPipeImport;
  const { AppModule } = realRequire(backendPath);

  const expressApp = express();
  const nest = await NestFactory.create(AppModule, new ExpressAdapter(expressApp), {
    logger: ['error', 'warn', 'log'],
  });
  nest.use(express.urlencoded({ extended: true }));
  nest.use(
    express.json({
      verify: (req: any, _res: any, buf: Buffer) => {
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

async function getApp(): Promise<any> {
  if (cachedApp) return cachedApp;
  if (!bootPromise) bootPromise = bootstrap();
  cachedApp = await bootPromise;
  return cachedApp;
}

async function handle(req: Request): Promise<Response> {
  let app: any;
  try {
    app = await getApp();
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        error: 'bootstrap_failed',
        message: err?.message ?? String(err),
        stack: (err?.stack ?? '').split('\n').slice(0, 20).join('\n'),
      }),
      { status: 500, headers: { 'content-type': 'application/json' } },
    );
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const realRequire: NodeRequire = (0, eval)('require');
    const { IncomingMessage, ServerResponse } = realRequire('http');
    const { Socket } = realRequire('net');

    const url = new URL(req.url);
    let pathname = url.pathname;
    if (pathname.startsWith('/api/')) pathname = pathname.slice(4);
    else if (pathname === '/api') pathname = '/';

    const bodyBuf =
      req.method === 'GET' || req.method === 'HEAD'
        ? Buffer.alloc(0)
        : Buffer.from(await req.arrayBuffer());

    const socket = new Socket();
    const nodeReq = new IncomingMessage(socket);
    nodeReq.method = req.method;
    nodeReq.url = pathname + url.search;
    const headers: Record<string, string> = {};
    req.headers.forEach((value, key) => {
      headers[key] = value;
    });
    if (bodyBuf.length && !headers['content-length']) {
      headers['content-length'] = String(bodyBuf.length);
    }
    nodeReq.headers = headers;
    (nodeReq as any).push(bodyBuf);
    (nodeReq as any).push(null);

    return await new Promise<Response>((resolve) => {
      const chunks: Buffer[] = [];
      const nodeRes = new ServerResponse(nodeReq);

      nodeRes.write = ((chunk: any, ...args: any[]) => {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        const cb = args.find((a) => typeof a === 'function');
        if (cb) cb();
        return true;
      }) as any;

      nodeRes.end = ((chunk?: any, ...args: any[]) => {
        if (chunk && typeof chunk !== 'function') {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const outHeaders = new Headers();
        const raw = nodeRes.getHeaders();
        for (const [key, value] of Object.entries(raw)) {
          if (value === undefined) continue;
          if (Array.isArray(value)) {
            for (const v of value) outHeaders.append(key, String(v));
          } else {
            outHeaders.set(key, String(value));
          }
        }
        resolve(
          new Response(chunks.length ? Buffer.concat(chunks) : null, {
            status: nodeRes.statusCode || 200,
            statusText: nodeRes.statusMessage,
            headers: outHeaders,
          }),
        );
        const cb = [chunk, ...args].find((a) => typeof a === 'function');
        if (cb) (cb as () => void)();
        return nodeRes as any;
      }) as any;

      try {
        app(nodeReq, nodeRes);
      } catch (err: any) {
        resolve(
          new Response(
            JSON.stringify({
              error: 'dispatch_sync_throw',
              message: err?.message ?? String(err),
              stack: (err?.stack ?? '').split('\n').slice(0, 20).join('\n'),
            }),
            { status: 500, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
    });
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        error: 'adapter_failed',
        message: err?.message ?? String(err),
        stack: (err?.stack ?? '').split('\n').slice(0, 20).join('\n'),
      }),
      { status: 500, headers: { 'content-type': 'application/json' } },
    );
  }
}

export async function GET(req: Request) {
  return handle(req);
}
export async function POST(req: Request) {
  return handle(req);
}
export async function PUT(req: Request) {
  return handle(req);
}
export async function PATCH(req: Request) {
  return handle(req);
}
export async function DELETE(req: Request) {
  return handle(req);
}
export async function OPTIONS(req: Request) {
  return handle(req);
}
export async function HEAD(req: Request) {
  return handle(req);
}
