import {
    CanActivate,
    ExecutionContext,
    Injectable,
    Logger,
    UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Verifies the X-Twilio-Signature header per the Twilio webhook spec:
 * https://www.twilio.com/docs/usage/webhooks/webhooks-security
 *
 * Algorithm: HMAC-SHA1(authToken, fullUrl + sortedConcat(key+value for each POST param))
 * then base64, compared constant-time against X-Twilio-Signature.
 *
 * The URL must match the one Twilio POSTed to — set TWILIO_WEBHOOK_URL explicitly
 * (recommended; the public host behind Vercel is not visible from req.host alone).
 */
@Injectable()
export class TwilioSignatureGuard implements CanActivate {
    private readonly logger = new Logger(TwilioSignatureGuard.name);

    constructor(private readonly config: ConfigService) {}

    canActivate(ctx: ExecutionContext): boolean {
        const req = ctx.switchToHttp().getRequest();
        const token = this.config.get<string>('TWILIO_AUTH_TOKEN');
        if (!token) {
            if (process.env.NODE_ENV === 'production') {
                throw new UnauthorizedException('Webhook auth not configured');
            }
            this.logger.warn('TWILIO_AUTH_TOKEN not set — skipping signature check (dev only)');
            return true;
        }

        const sig = req.headers['x-twilio-signature'];
        if (typeof sig !== 'string' || !sig) throw new UnauthorizedException();

        const configuredUrl = this.config.get<string>('TWILIO_WEBHOOK_URL');
        const fullUrl = configuredUrl ?? this.buildUrlFromReq(req);

        const params = (req.body ?? {}) as Record<string, string>;
        const sortedKeys = Object.keys(params).sort();
        let data = fullUrl;
        for (const k of sortedKeys) data += k + String(params[k]);

        const expected = createHmac('sha1', token).update(data).digest('base64');

        const expectedBuf = Buffer.from(expected);
        const gotBuf = Buffer.from(sig);
        if (expectedBuf.length !== gotBuf.length || !timingSafeEqual(expectedBuf, gotBuf)) {
            throw new UnauthorizedException();
        }
        return true;
    }

    private buildUrlFromReq(req: any): string {
        const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
        const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
        return `${proto}://${host}${req.originalUrl ?? req.url}`;
    }
}
