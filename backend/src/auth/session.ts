import { createHmac, timingSafeEqual } from 'crypto';

export const SESSION_COOKIE = 'rc_sid';
const MAX_AGE_SEC = 60 * 60 * 24 * 7;

function b64url(buf: Buffer): string {
    return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sign(payload: string, secret: string): string {
    return b64url(createHmac('sha256', secret).update(payload).digest());
}

export function makeSessionCookie(clinicId: string, secret: string): string {
    const payload = b64url(Buffer.from(`${clinicId}:${Math.floor(Date.now() / 1000)}`));
    return `${payload}.${sign(payload, secret)}`;
}

export function readSessionCookie(cookie: string | undefined, secret: string): string | null {
    if (!cookie) return null;
    const [payload, sig] = cookie.split('.');
    if (!payload || !sig) return null;

    const expected = sign(payload, secret);
    if (expected.length !== sig.length) return null;
    if (!timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;

    const decoded = Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString();
    const [clinicId, issuedAt] = decoded.split(':');
    if (!clinicId || !issuedAt) return null;
    if (Math.floor(Date.now() / 1000) - Number(issuedAt) > MAX_AGE_SEC) return null;
    return clinicId;
}

export function parseCookies(header: string | undefined): Record<string, string> {
    const out: Record<string, string> = {};
    if (!header) return out;
    for (const part of header.split(';')) {
        const [k, ...rest] = part.trim().split('=');
        if (k) out[k] = decodeURIComponent(rest.join('='));
    }
    return out;
}
