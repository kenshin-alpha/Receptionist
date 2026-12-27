import {
    Column,
    CreateDateColumn,
    Entity,
    Exclusion,
    Index,
    JoinColumn,
    ManyToOne,
    PrimaryGeneratedColumn,
} from 'typeorm';
import { Clinic } from './clinic.entity';
import { Practitioner } from './practitioner.entity';
import { Patient } from './patient.entity';
import { Service } from './service.entity';

export type AppointmentStatus = 'booked' | 'completed' | 'cancelled' | 'no_show';

export type DepositStatus = 'none' | 'required' | 'paid';

/**
 * Overlap-prevention is a DB-level invariant, not an app-level one. Declaring
 * the exclusion constraint on the entity means TypeORM's schema sync will
 * (re)create it if it is missing, rather than silently dropping it on boot.
 *
 * Expression matches what DbBootstrapService used to create imperatively:
 *   EXCLUDE USING gist (
 *     practitioner_id WITH =,
 *     tstzrange(starts_at, ends_at, '[)') WITH &&
 *   ) WHERE (status = 'booked')
 *
 * btree_gist is required for the WITH = clause on uuid; the extension is
 * created at app startup before TypeOrmModule initialises.
 */
@Entity({ name: 'appointments' })
@Index(['practitioner', 'startsAt'])
@Exclusion('no_overlapping_appointments', `USING gist ("practitioner_id" WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE (status = 'booked')`)
export class Appointment {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @ManyToOne(() => Clinic, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'clinic_id' })
    clinic: Clinic;

    @ManyToOne(() => Practitioner, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'practitioner_id' })
    practitioner: Practitioner;

    @ManyToOne(() => Patient, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'patient_id' })
    patient: Patient;

    @ManyToOne(() => Service, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'service_id' })
    service: Service;

    @Column({ type: 'timestamptz', name: 'starts_at' })
    startsAt: Date;

    @Column({ type: 'timestamptz', name: 'ends_at' })
    endsAt: Date;

    @Column({ type: 'text', default: 'booked' })
    status: AppointmentStatus;

    @Column({ type: 'text', name: 'deposit_status', default: 'none' })
    depositStatus: DepositStatus;

    @Column({type: 'text', name: 'stripe_payment_intent_id', nullable: true })
    stripePaymentIntentId : string | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}