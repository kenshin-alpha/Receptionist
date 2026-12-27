import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'crypto';
import { promisify } from 'util';

const scrypt = promisify(scryptCallback) as (
    password: string,
    salt: Buffer,
    keylen: number,
) => Promise<Buffer>;

const KEYLEN = 64;

/** Hash a password with scrypt. Encoded as "scrypt$<saltHex>$<hashHex>". */
export async function hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16);
    const derived = await scrypt(password, salt, KEYLEN);
    return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

/**
 * Verify a password against a stored hash.
 *
 * Supports two formats:
 *   - "scrypt$<saltHex>$<hashHex>"  (current; salted, constant-time)
 *   - "<64-char hex>"               (legacy sha256, unsalted — accepted so
 *     existing users can log in; the caller should rehash and save on success)
 *
 * Returns { valid, needsRehash }.
 */
export async function verifyPassword(
    password: string,
    stored: string,
): Promise<{ valid: boolean; needsRehash: boolean }> {
    // An empty password is never valid, regardless of what is stored.
    // Belt-and-braces against a DB row that was created with an empty-string
    // hash (e.g. an un-loginable "demo" tenant) matching a blank login form.
    if (!password) return { valid: false, needsRehash: false };

    if (stored.startsWith('scrypt$')) {
        const [, saltHex, hashHex] = stored.split('$');
        if (!saltHex || !hashHex) return { valid: false, needsRehash: false };
        const salt = Buffer.from(saltHex, 'hex');
        const expected = Buffer.from(hashHex, 'hex');
        const derived = await scrypt(password, salt, expected.length);
        const valid = derived.length === expected.length && timingSafeEqual(derived, expected);
        return { valid, needsRehash: false };
    }

    // Legacy: raw hex sha256 (64 chars). Accept once, so we can migrate the row.
    if (/^[0-9a-f]{64}$/i.test(stored)) {
        const legacy = createHash('sha256').update(password).digest();
        const expected = Buffer.from(stored, 'hex');
        const valid = legacy.length === expected.length && timingSafeEqual(legacy, expected);
        return { valid, needsRehash: valid };
    }

    return { valid: false, needsRehash: false };
}
