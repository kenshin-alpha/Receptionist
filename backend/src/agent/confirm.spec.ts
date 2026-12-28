import { AgentService } from './agent.service';
import { Conversation } from '../entities/conversation.entity';

const SERVICE_ID = '11111111-1111-4111-8111-111111111111';
const PRACT_ID = '22222222-2222-4222-8222-222222222222';
const STARTS_AT = '2027-07-02T08:00:00Z';

function stubs() {
    const config = { get: () => 'dummy', getOrThrow: () => 'x' } as any;
    const booking = { book: jest.fn(async () => ({ id: 'appt-1', startsAt: new Date(STARTS_AT), endsAt: new Date() })) } as any;
    const appointments = { findOne: jest.fn(async () => null) } as any;
    const convos = {
        appendMessage: jest.fn(),
        appendAction: jest.fn(),
        getHistoryForLLM: jest.fn(async () => []),
    } as any;
    const convoRepo = { update: jest.fn() } as any;
    return { config, booking, appointments, convos, convoRepo };
}

function fakeGroq(responses: any[]) {
    let i = 0;
    return () => ({
        chat: {
            completions: {
                create: async () => ({ choices: [{ message: responses[i++] }] }),
            },
        },
    });
}

const bookCall = {
    content: null,
    tool_calls: [
        {
            id: 't1',
            function: {
                name: 'book_appointment',
                arguments: JSON.stringify({
                    serviceId: SERVICE_ID,
                    practitionerId: PRACT_ID,
                    startsAtUtc: STARTS_AT,
                }),
            },
        },
    ],
};

const ctx: any = {
    clinicId: 'c',
    patientId: 'p',
    clinicName: 'C',
    clinicTimezone: 'Europe/Dublin',
    practitioners: [],
    services: [],
    upcomingAppointments: [],
};

describe('Confirmation flow enforced in code', () => {
    it('does NOT book on the first tool call; stores pending_action', async () => {
        const { config, booking, appointments, convos, convoRepo } = stubs();
        const convo: any = { id: 'conv1', pendingAction: null };
        const svc = new AgentService(config, booking, convos, appointments, convoRepo);
        (svc as any).getClient = fakeGroq([
            bookCall,
            { content: 'Just to confirm — Thursday 2 July, 09:00. Shall I book?', tool_calls: null },
        ]);
        await svc.handleMessage(ctx, convo as Conversation, 'book me for Thursday 9am');
        expect(booking.book).not.toHaveBeenCalled();
        expect(convoRepo.update).toHaveBeenCalledWith(
            { id: 'conv1' },
            expect.objectContaining({ pendingAction: expect.objectContaining({ type: 'book' }) }),
        );
    });

    it('books on the second tool call when the pending_action matches', async () => {
        const { config, booking, appointments, convos, convoRepo } = stubs();
        const convo: any = {
            id: 'conv1',
            pendingAction: {
                type: 'book',
                serviceId: SERVICE_ID,
                practitionerId: PRACT_ID,
                startsAtUtc: STARTS_AT,
                label: 'Thursday 2 July, 09:00',
            },
        };
        const svc = new AgentService(config, booking, convos, appointments, convoRepo);
        (svc as any).getClient = fakeGroq([bookCall, { content: 'Booked!', tool_calls: null }]);
        await svc.handleMessage(ctx, convo as Conversation, 'yes please confirm');
        expect(booking.book).toHaveBeenCalledTimes(1);
        // Pending cleared after execution
        expect(convoRepo.update).toHaveBeenCalledWith({ id: 'conv1' }, { pendingAction: null });
    });

    it('is idempotent on retry: a matching existing booking is reused, not recreated', async () => {
        const { config, booking, convos, convoRepo } = stubs();
        const existingAppt = { id: 'appt-existing', startsAt: new Date(STARTS_AT), endsAt: new Date(), status: 'booked' };
        const appointments = { findOne: jest.fn(async () => existingAppt) } as any;
        const convo: any = {
            id: 'conv1',
            pendingAction: {
                type: 'book',
                serviceId: SERVICE_ID,
                practitionerId: PRACT_ID,
                startsAtUtc: STARTS_AT,
                label: 'x',
            },
        };
        const svc = new AgentService(config, booking, convos, appointments, convoRepo);
        (svc as any).getClient = fakeGroq([bookCall, { content: 'Already booked.', tool_calls: null }]);
        await svc.handleMessage(ctx, convo as Conversation, 'yes');
        expect(booking.book).not.toHaveBeenCalled();
    });
});
