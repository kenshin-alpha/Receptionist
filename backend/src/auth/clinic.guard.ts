import {
    CanActivate,
    ExecutionContext,
    Injectable,
    UnauthorizedException,
    createParamDecorator,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { parseCookies, readSessionCookie, SESSION_COOKIE } from './session';

@Injectable()
export class ClinicGuard implements CanActivate {
    constructor(private readonly config: ConfigService) {}

    canActivate(ctx: ExecutionContext): boolean {
        const req = ctx.switchToHttp().getRequest();
        const cookies = parseCookies(req.headers?.cookie);
        const secret = this.config.getOrThrow<string>('SESSION_SECRET');
        const clinicId = readSessionCookie(cookies[SESSION_COOKIE], secret);
        if (!clinicId) throw new UnauthorizedException();
        req.clinicId = clinicId;
        return true;
    }
}

export const ClinicId = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest();
    return req.clinicId as string;
});
