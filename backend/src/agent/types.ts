export type ChatRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ChatMessage {
    role: ChatRole;
    content: string | null;
    tool_calls?: {
        id: string;
        type: 'function';
        function: { name: string; arguments: string };
    }[];
    tool_call_id?: string;
    name?: string;
}

export interface AgentContext {
    clinicId: string;
    patientId: string;
    clinicName: string;
    clinicTimezone: string;
    practitioners: { id: string; name: string }[];
    services: { id: string; name: string; durationMinutes: number; priceCents: number }[];
    upcomingAppointments: {
        id: string;
        serviceName: string;
        practitionerName: string;
        startsAtUtc: string;
    }[];
}

export interface AgentReply {
    reply: string;
    toolCalls: {
        name: string;
        args: unknown;
        result: unknown;
        succeeded: boolean;
    }[];
    /** True when the final failure mode was an upstream 429 from the model provider. */
    rateLimited?: boolean;
}
