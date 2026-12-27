import { createHmac, timingSafeEqual } from 'crypto';

const TTL_SEC = 30 * 60; // 30 min window to pay the deposit

function b64url(buf: Buffer): string {
    return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function sign(payload: string, secret: string): string {
    return b64url(createHmac('sha256', secret).update(payload).digest());
}

export function makePaymentToken(appointmentId: string, secret: string): string {
    const payload = b64url(Buffer.from(`${appointmentId}:${Math.floor(Date.now() / 1000)}`));
    return `${payload}.${sign(payload, secret)}`;
}

export function readPaymentToken(token: string | undefined, secret: string): string | null {
    if (!token) return null;
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;

    const expected = sign(payload, secret);
    if (expected.length !== sig.length) return null;
    if (!timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;

    const decoded = Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString();
    const [appointmentId, issuedAt] = decoded.split(':');
    if (!appointmentId || !issuedAt) return null;
    if (Math.floor(Date.now() / 1000) - Number(issuedAt) > TTL_SEC) return null;
    return appointmentId;
}
