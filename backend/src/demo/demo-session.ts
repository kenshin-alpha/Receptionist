import { createHmac, timingSafeEqual } from 'crypto';

export const DEMO_COOKIE = 'rc_demo';
const MAX_AGE_SEC = 60 * 60 * 24;

function b64url(buf: Buffer): string {
    return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function sign(payload: string, secret: string): string {
    return b64url(createHmac('sha256', secret).update(payload).digest());
}

export interface DemoSession {
    clinicId: string;
    patientId: string;
    count: number;
}

export function makeDemoCookie(s: DemoSession, secret: string): string {
    const payload = b64url(
        Buffer.from(`${s.clinicId}:${s.patientId}:${s.count}:${Math.floor(Date.now() / 1000)}`),
    );
    return `${payload}.${sign(payload, secret)}`;
}

export function readDemoCookie(cookie: string | undefined, secret: string): DemoSession | null {
    if (!cookie) return null;
    const [payload, sig] = cookie.split('.');
    if (!payload || !sig) return null;

    const expected = sign(payload, secret);
    if (expected.length !== sig.length) return null;
    if (!timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;

    const decoded = Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString();
    const [clinicId, patientId, countStr, issuedAt] = decoded.split(':');
    if (!clinicId || !patientId || !countStr || !issuedAt) return null;
    if (Math.floor(Date.now() / 1000) - Number(issuedAt) > MAX_AGE_SEC) return null;
    const count = Number(countStr);
    if (!Number.isFinite(count) || count < 0) return null;
    return { clinicId, patientId, count };
}
