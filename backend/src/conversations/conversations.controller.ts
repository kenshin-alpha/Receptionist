import {
    Controller,
    Get,
    NotFoundException,
    Param,
    ParseUUIDPipe,
    UseGuards,
} from '@nestjs/common';
import { ConversationsService } from './conversations.service';
import { ClinicGuard, ClinicId } from '../auth/clinic.guard';

@UseGuards(ClinicGuard)
@Controller('conversations')
export class ConversationsController {
    constructor(private readonly convos: ConversationsService) {}

    @Get()
    async list(@ClinicId() clinicId: string) {
        return this.convos.listForClinic(clinicId);
    }

    @Get(':id')
    async get(
        @ClinicId() clinicId: string,
        @Param('id', new ParseUUIDPipe()) id: string,
    ) {
        const full = await this.convos.getFull(id);
        if (full.conversation.clinic?.id !== clinicId) {
            throw new NotFoundException('Conversation not found');
        }
        return full;
    }
}
