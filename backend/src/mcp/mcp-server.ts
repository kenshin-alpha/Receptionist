import 'reflect-metadata';
import 'pg';

import { NestFactory } from '@nestjs/core';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
    CallToolRequestSchema,
    ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

import { AppModule } from '../app.module';
import { BookingService } from '../booking/booking.service';
import { Clinic } from '../entities/clinic.entity';
import { Appointment } from '../entities/appointment.entity';

import {
    checkAvailabilityTool,
    runCheckAvailability,
    type CheckAvailabilityArgs,
} from './tools/check-availability.tool';
import {
    bookAppointmentTool,
    runBookAppointment,
    type BookAppointmentArgs,
} from './tools/book-appointment.tool';
import {
    rescheduleAppointmentTool,
    runRescheduleAppointment,
    type RescheduleAppointmentArgs,
} from './tools/reschedule-appointment.tool';
import {
    cancelAppointmentTool,
    runCancelAppointment,
    type CancelAppointmentArgs,
} from './tools/cancel-appointment.tool';

const log = (msg: string) => process.stderr.write(`[mcp] ${msg}\n`);

async function main() {
    const slug = process.env.MCP_CLINIC_SLUG;
    if (!slug) {
        throw new Error('MCP_CLINIC_SLUG is required (one clinic per MCP server process).');
    }

    // Standalone context — no HTTP server. logger:false keeps Nest's output off
    // stdout, which is reserved for MCP protocol frames on this transport.
    const app = await NestFactory.createApplicationContext(AppModule, { logger: false });

    const clinics = app.get<Repository<Clinic>>(getRepositoryToken(Clinic));
    const appointments = app.get<Repository<Appointment>>(getRepositoryToken(Appointment));
    const booking = app.get(BookingService);

    const clinic = await clinics.findOne({ where: { slug } });
    if (!clinic) {
        throw new Error(`Unknown MCP_CLINIC_SLUG: ${slug}`);
    }
    const clinicId = clinic.id;
    log(`Scoped to clinic "${clinic.name}" (slug=${clinic.slug}, id=${clinicId})`);

    const server = new Server(
        { name: 'receptionist-mcp', version: '0.1.0' },
        { capabilities: { tools: {} } },
    );

    server.setRequestHandler(ListToolsRequestSchema, async () => ({
        tools: [
            checkAvailabilityTool,
            bookAppointmentTool,
            rescheduleAppointmentTool,
            cancelAppointmentTool,
        ],
    }));

    server.setRequestHandler(CallToolRequestSchema, async (req) => {
        const { name, arguments: args } = req.params;
        try {
            const result = await dispatch(name, (args ?? {}) as Record<string, unknown>);
            return {
                content: [{ type: 'text', text: JSON.stringify(result) }],
            };
        } catch (err: any) {
            const message = err?.response?.message ?? err?.message ?? 'Tool failed';
            return {
                isError: true,
                content: [{ type: 'text', text: JSON.stringify({ error: message }) }],
            };
        }
    });

    async function dispatch(name: string, args: Record<string, unknown>) {
        switch (name) {
            case 'check_availability':
                return runCheckAvailability(booking, clinicId, args as unknown as CheckAvailabilityArgs);
            case 'book_appointment':
                return runBookAppointment(booking, clinicId, args as unknown as BookAppointmentArgs);
            case 'reschedule_appointment':
                return runRescheduleAppointment(
                    booking,
                    appointments,
                    clinicId,
                    args as unknown as RescheduleAppointmentArgs,
                );
            case 'cancel_appointment':
                return runCancelAppointment(
                    booking,
                    appointments,
                    clinicId,
                    args as unknown as CancelAppointmentArgs,
                );
            default:
                throw new Error(`Unknown tool: ${name}`);
        }
    }

    const transport = new StdioServerTransport();
    await server.connect(transport);
    log('MCP server ready on stdio');

    const shutdown = async () => {
        log('Shutting down');
        await server.close().catch(() => {});
        await app.close().catch(() => {});
        process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}

main().catch((err) => {
    process.stderr.write(`[mcp] fatal: ${err?.message ?? err}\n`);
    process.exit(1);
});
