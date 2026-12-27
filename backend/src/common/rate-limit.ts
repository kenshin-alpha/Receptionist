import {
    CanActivate,
    ExecutionContext,
    HttpException,
    HttpStatus,
    Injectable,
    Logger,
    SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Redis } from '@upstash/redis';
import { Ratelimit } from '@upstash/ratelimit';

export interface RateLimitOptions {
    limit: number;
    windowSec: number;
    name: string; // short key, e.g. 'login'
}

const RATE_LIMIT_META = 'rate-limit-options';

export const RateLimit = (opts: RateLimitOptions) => SetMetadata(RATE_LIMIT_META, opts);

let cached: Redis | null | undefined;
let warned = false;

function getRedis(): Redis | null {
    if (cached !== undefined) return cached;
    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) {
        cached = null;
        if (!warned) {
            new Logger('RateLimit').warn(
                'UPSTASH_REDIS_REST_URL / _TOKEN not set — rate limits disabled',
            );
            warned = true;
        }
        return cached;
    }
    cached = new Redis({ url, token });
    return cached;
}

/**
 * True when rate limiting is actually wired up. Use at request boundaries
 * that MUST be limited in production (e.g. the anonymous public demo chat).
 */
export function isRateLimitEnabled(): boolean {
    return getRedis() !== null;
}

const limiters = new Map<string, Ratelimit>();
function getLimiter(opts: RateLimitOptions): Ratelimit | null {
    const redis = getRedis();
    if (!redis) return null;
    const key = `${opts.name}:${opts.limit}:${opts.windowSec}`;
    let l = limiters.get(key);
    if (!l) {
        l = new Ratelimit({
            redis,
            limiter: Ratelimit.slidingWindow(opts.limit, `${opts.windowSec} s`),
            prefix: `rl:${opts.name}`,
            analytics: false,
        });
        limiters.set(key, l);
    }
    return l;
}

function clientKey(req: any): string {
    const xff = req.headers?.['x-forwarded-for'];
    if (typeof xff === 'string' && xff.length > 0) return xff.split(',')[0].trim();
    return req.ip ?? req.socket?.remoteAddress ?? 'unknown';
}

@Injectable()
export class RateLimitGuard implements CanActivate {
    constructor(private readonly reflector: Reflector) {}

    async canActivate(ctx: ExecutionContext): Promise<boolean> {
        const opts =
            this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_META, [
                ctx.getHandler(),
                ctx.getClass(),
            ]);
        if (!opts) return true;
        const limiter = getLimiter(opts);
        if (!limiter) return true; // fail-open when Redis is not configured

        const req = ctx.switchToHttp().getRequest();
        const key = clientKey(req);
        const { success, limit, remaining, reset } = await limiter.limit(key);
        const res = ctx.switchToHttp().getResponse();
        res.setHeader('X-RateLimit-Limit', String(limit));
        res.setHeader('X-RateLimit-Remaining', String(remaining));
        res.setHeader('X-RateLimit-Reset', String(reset));
        if (!success) {
            throw new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS);
        }
        return true;
    }
}
