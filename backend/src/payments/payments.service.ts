import { Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from 'typeorm';
import Stripe from 'stripe';

import { Appointment } from '../entities/appointment.entity';
import { Clinic } from '../entities/clinic.entity';


@Injectable()
export class PaymentsService {
    private readonly stripe: Stripe;

    constructor(
        config: ConfigService,
        @InjectRepository(Appointment) private readonly appointments: Repository<Appointment>,
        @InjectRepository(Clinic) private readonly clinics: Repository<Clinic>,
    ) {
        this.stripe = new Stripe(config.getOrThrow('STRIPE_SECRET_KEY'))
    }

    get client(): Stripe {
        return this.stripe;
    }

    async createIntent(appointmentId: string): Promise<{ clientSecret: string; amount: number }> {
        const appt = await this.appointments.findOne({
            where: { id: appointmentId },
            relations: { clinic: true },
        });
        if (!appt) throw new NotFoundException('Appointment not found');
        if (appt.depositStatus === 'paid') {
            return { clientSecret: '', amount: 0 };
        }


        const amount = appt.clinic.depositCents;
        if( amount <= 0) return { clientSecret: '', amount : 0};

        const intent = await this.stripe.paymentIntents.create({
            amount,
            currency: 'eur',
            metadata: { appointmentId:appt.id, clinicId: appt.clinic.id},
            automatic_payment_methods: { enabled: true },
        });

        appt.stripePaymentIntentId = intent.id;
        appt.depositStatus = 'required';
        await this.appointments.save(appt);

        return { clientSecret: intent.client_secret!, amount };

        
    }

    async markPaid(appointmentId: string): Promise<void> {
        await this.appointments.update({ id: appointmentId }, { depositStatus: 'paid'});
    }

    async status(appointmentId: string) {
        const appt = await this.appointments.findOneBy({ id: appointmentId });
        if(!appt) throw new NotFoundException();
        return { depositStatus: appt.depositStatus };
    }
}