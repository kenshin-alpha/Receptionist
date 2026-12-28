import {
    Column,
    CreateDateColumn,
    Entity,
    JoinColumn,
    ManyToOne,
    OneToMany,
    PrimaryGeneratedColumn,
} from 'typeorm';
import { Clinic } from './clinic.entity';
import { Patient } from './patient.entity';
import { Message } from './message.entity';
import { AgentAction } from './agent-action.entity';

export type Channel = 'whatsapp' | 'web_chat';

/**
 * A side-effecting action proposed by the agent, held until the patient
 * confirms it in a FOLLOW-UP message. See AgentService confirmation flow.
 *
 * - createdForMessageId: the patient message that produced this proposal.
 *   confirm_pending_action is refused while handling the same message, so
 *   the model cannot book twice in one turn.
 * - createdAtIso: wall-clock; the pending expires after 15 minutes.
 */
export type PendingActionBase = {
    createdForMessageId: string;
    createdAtIso: string;
    label: string;
};
export type PendingAction =
    | (PendingActionBase & {
          type: 'book';
          serviceId: string;
          practitionerId: string;
          startsAtUtc: string;
      })
    | (PendingActionBase & {
          type: 'reschedule';
          appointmentId: string;
          newStartsAtUtc: string;
      })
    | (PendingActionBase & { type: 'cancel'; appointmentId: string });

@Entity({ name: 'conversations' })
export class Conversation {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @ManyToOne(() => Clinic, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'clinic_id' })
    clinic: Clinic;

    @ManyToOne(() => Patient, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'patient_id' })
    patient: Patient | null;

    @Column({ type: 'text' })
    channel: Channel;

    @Column({ type: 'text', name: 'channel_identifier' })
    channelIdentifier: string;

    @Column({ type: 'jsonb', name: 'pending_action', nullable: true })
    pendingAction: PendingAction | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz'})
    createdAt: Date;

    @OneToMany(() => Message, (m) => m.conversation)
    messages: Message[];

    @OneToMany(() => AgentAction, (a) => a.conversation)
    actions: AgentAction[];
}