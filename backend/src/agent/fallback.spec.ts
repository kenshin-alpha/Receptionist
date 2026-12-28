import { AgentService } from './agent.service';

const SERVICE_ID = '11111111-1111-4111-8111-111111111111';
const PRACT_ID = '22222222-2222-4222-8222-222222222222';
const STARTS_AT = '2027-07-02T08:00:00Z';

/**
 * Regression: when the model's final narrating call fails after the FIRST
 * book_appointment call (which only proposes), the agent must NOT tell the
 * patient "I've got that done for you" — nothing was booked. It must ask
 * them to confirm instead.
 */
describe('finishWithFallback does not treat awaiting_confirmation as success', () => {
    it('writes a confirmation question, not a success message, when only a proposal was made', async () => {
        const config = { get: () => 'dummy', getOrThrow: () => 'x' } as any;
        const booking = { book: jest.fn() } as any;
        const appointments = { findOne: jest.fn() } as any;
        const savedReplies: string[] = [];
        const convos = {
            appendMessage: jest.fn(async (_c: any, role: string, content: string) => {
                if (role === 'agent') savedReplies.push(content);
                return { id: 'msg-current' };
            }),
            appendAction: jest.fn(),
            getHistoryForLLM: jest.fn(async () => []),
        } as any;
        const convoRepo = { update: jest.fn() } as any;

        const svc = new AgentService(config, booking, convos, appointments, convoRepo);

        let call = 0;
        (svc as any).getClient = () => ({
            chat: {
                completions: {
                    create: async () => {
                        call++;
                        if (call === 1) {
                            return {
                                choices: [
                                    {
                                        message: {
                                            content: null,
                                            tool_calls: [
                                                {
                                                    id: 't1',
                                                    function: {
                                                        name: 'book_appointment',
                                                        arguments: JSON.stringify({
                                                            serviceId: SERVICE_ID,
                                                            practitionerId: PRACT_ID,
                                                            date: '2027-07-02',
                                                            time: '09:00',
                                                        }),
                                                    },
                                                },
                                            ],
                                        },
                                    },
                                ],
                            };
                        }
                        throw Object.assign(new Error('timed out'), { status: 408 });
                    },
                },
            },
        });

        const convo: any = { id: 'conv1', pendingAction: null };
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
            convo,
            'book Thursday 9am',
        );

        expect(booking.book).not.toHaveBeenCalled();
        expect(result.reply).not.toMatch(/booked|got that done/i);
        expect(result.reply).toMatch(/confirm|shall i|would you like/i);
    });
});
