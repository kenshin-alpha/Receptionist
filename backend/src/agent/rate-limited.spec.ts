import { AgentService } from './agent.service';

describe('Groq 429 → busy message; rateLimited flag so demo count is not burned', () => {
    it('returns the "demo is busy" reply and rateLimited=true when Groq responds 429', async () => {
        const config = { get: () => 'dummy', getOrThrow: () => 'x' } as any;
        const booking = {} as any;
        const appointments = { findOne: jest.fn() } as any;
        const convos = {
            appendMessage: jest.fn(async () => ({ id: 'msg-1' })),
            appendAction: jest.fn(),
            getHistoryForLLM: jest.fn(async () => []),
        } as any;
        const convoRepo = { update: jest.fn() } as any;

        const svc = new AgentService(config, booking, convos, appointments, convoRepo);
        (svc as any).getClient = () => ({
            chat: {
                completions: {
                    create: async () => {
                        throw Object.assign(new Error('rate limited'), { status: 429 });
                    },
                },
            },
        });

        const result = await svc.handleMessage(
            {
                clinicId: 'c',
                patientId: 'p',
                clinicName: 'C',
                clinicTimezone: 'Europe/Dublin',
                practitioners: [],
                services: [],
                upcomingAppointments: [],
            } as any,
            { id: 'c1', pendingAction: null } as any,
            'hello',
        );

        expect(result.reply).toBe('The demo is busy. Please try again in about a minute.');
        expect(result.rateLimited).toBe(true);
    });

    it('does not set rateLimited for other failures (timeout etc)', async () => {
        const config = { get: () => 'dummy', getOrThrow: () => 'x' } as any;
        const booking = {} as any;
        const appointments = { findOne: jest.fn() } as any;
        const convos = {
            appendMessage: jest.fn(async () => ({ id: 'msg-1' })),
            appendAction: jest.fn(),
            getHistoryForLLM: jest.fn(async () => []),
        } as any;
        const convoRepo = { update: jest.fn() } as any;

        const svc = new AgentService(config, booking, convos, appointments, convoRepo);
        (svc as any).getClient = () => ({
            chat: {
                completions: {
                    create: async () => {
                        throw Object.assign(new Error('timed out'), { status: 408 });
                    },
                },
            },
        });

        const result = await svc.handleMessage(
            {
                clinicId: 'c',
                patientId: 'p',
                clinicName: 'C',
                clinicTimezone: 'Europe/Dublin',
                practitioners: [],
                services: [],
                upcomingAppointments: [],
            } as any,
            { id: 'c1', pendingAction: null } as any,
            'hello',
        );

        expect(result.rateLimited).toBeFalsy();
        expect(result.reply).not.toMatch(/demo is busy/i);
    });
});
