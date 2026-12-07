import {
    Body,
    Controller,
    Get,
    Headers,
    Logger,
    Param,
    ParseUUIDPipe,
    Post,
    Req,
    BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsUUID } from 'class-validator';
import type { Request } from 'express';
import Stripe from 'stripe';

import { PaymentsService } from './payments.service';

class CreateIntentDto {
    @IsUUID() appointmentId: string;
}

@Controller('payments')
export class PaymentsController {
    private readonly logger = new Logger(PaymentsController.name);

    constructor(
        private readonly payments: PaymentsService,
        private readonly config: ConfigService,
    ) {}

    @Post('create-intent')
    createIntent(@Body() body: CreateIntentDto) {
        return this.payments.createIntent(body.appointmentId);
    }

    @Get('status/:id')
    status(@Param('id', new ParseUUIDPipe()) id: string) {
        return this.payments.status(id);
    }

    @Post('webhook')
    async webhook(
        @Req() req: Request & { rawBody?: Buffer },
        @Headers('stripe-signature') sig: string,
    ) {
        const secret = this.config.getOrThrow('STRIPE_WEBHOOK_SECRET');
        let event: Stripe.Event;
        try {
            event = this.payments.client.webhooks.constructEvent(req.rawBody!, sig, secret);
        } catch (err: any) {
            this.logger.warn(`Bad signature: ${err?.message}`);
            throw new BadRequestException('Bad signature');
        }

        if (event.type === 'payment_intent.succeeded') {
            const pi = event.data.object as Stripe.PaymentIntent;
            const apptId = pi.metadata?.appointmentId;
            if(apptId) await this.payments.markPaid(apptId);
        }       

        return { received: true };


    }
}