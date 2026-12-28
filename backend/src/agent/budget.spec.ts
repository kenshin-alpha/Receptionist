import { AgentService } from './agent.service';

describe('Per-call timeout is capped by remaining budget', () => {
    it('does not start a new model call when the remaining budget is below 2s', async () => {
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

        // First call appears to take 19 seconds.
        const nowSpy = jest.spyOn(Date, 'now');
        let step = 0;
        nowSpy.mockImplementation(() => {
            // start=0, iter0 start=100, iter0 end=19_000, iter1 check reads remaining <2s → bail
            const vals = [0, 50, 100, 19_000, 19_500, 19_700, 19_900, 19_950];
            const v = vals[Math.min(step, vals.length - 1)];
            step++;
            return v;
        });

        const create = jest.fn(async () => ({
            choices: [{ message: { content: null, tool_calls: [] } }],
        }));
        (svc as any).getClient = () => ({ chat: { completions: { create } } });

        try {
            await svc.handleMessage(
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
        } finally {
            nowSpy.mockRestore();
        }

        // We must never attempt a second model call when <2s remained,
        // because a 10s call could easily reach 30s and trip Vercel.
        expect(create).toHaveBeenCalledTimes(1);
    });

    it('passes a per-request timeout no larger than the remaining budget', async () => {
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

        const create = jest.fn(async () => ({
            choices: [{ message: { content: 'ok', tool_calls: [] } }],
        }));
        (svc as any).getClient = () => ({ chat: { completions: { create } } });

        await svc.handleMessage(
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

        const opts = (create.mock.calls[0] as any[])[1] as { timeout?: number } | undefined;
        expect(opts).toBeTruthy();
        expect(opts!.timeout).toBeLessThanOrEqual(20_000);
        expect(opts!.timeout).toBeGreaterThan(0);
    });
});
