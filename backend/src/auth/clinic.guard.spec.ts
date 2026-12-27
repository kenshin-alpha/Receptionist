import { UnauthorizedException } from '@nestjs/common';
import { ClinicGuard } from './clinic.guard';
import { makeSessionCookie } from './session';

function ctx(cookieHeader?: string) {
    return {
        switchToHttp: () => ({
            getRequest: () => ({ headers: { cookie: cookieHeader } }),
        }),
    } as any;
}

const SECRET = 'test-secret';
const config = { getOrThrow: () => SECRET } as any;

describe('ClinicGuard', () => {
    it('throws 401 when there is no cookie', () => {
        const g = new ClinicGuard(config);
        expect(() => g.canActivate(ctx(undefined))).toThrow(UnauthorizedException);
    });

    it('throws 401 when the cookie is garbage', () => {
        const g = new ClinicGuard(config);
        expect(() => g.canActivate(ctx('rc_sid=not-a-real-cookie'))).toThrow(UnauthorizedException);
    });

    it('throws 401 when the cookie has a bad signature', () => {
        const g = new ClinicGuard(config);
        const forged = makeSessionCookie('clinic-abc', 'different-secret');
        expect(() => g.canActivate(ctx(`rc_sid=${forged}`))).toThrow(UnauthorizedException);
    });

    it('passes a valid cookie and surfaces the clinic id', () => {
        const g = new ClinicGuard(config);
        const good = makeSessionCookie('clinic-abc', SECRET);
        const req: any = { headers: { cookie: `rc_sid=${good}` } };
        const execCtx = { switchToHttp: () => ({ getRequest: () => req }) } as any;
        expect(g.canActivate(execCtx)).toBe(true);
        expect(req.clinicId).toBe('clinic-abc');
    });
});
