import { hashPassword, verifyPassword } from './password';

describe('verifyPassword', () => {
    it('rejects an empty password even if the stored hash was computed from one', async () => {
        const stored = await hashPassword('');
        const { valid } = await verifyPassword('', stored);
        expect(valid).toBe(false);
    });

    it('rejects an empty password against a valid stored hash', async () => {
        const stored = await hashPassword('correct-horse-battery-staple');
        const { valid } = await verifyPassword('', stored);
        expect(valid).toBe(false);
    });

    it('accepts the correct password', async () => {
        const stored = await hashPassword('correct-horse-battery-staple');
        const { valid } = await verifyPassword('correct-horse-battery-staple', stored);
        expect(valid).toBe(true);
    });

    it('rejects the wrong password', async () => {
        const stored = await hashPassword('right-one');
        const { valid } = await verifyPassword('wrong-one', stored);
        expect(valid).toBe(false);
    });
});
