import { IsDateString, IsOptional, IsUUID } from 'class-validator';

export class AvailabilityQueryDto {
    @IsUUID()
    clinicId: string;

    @IsOptional()
    @IsUUID()
    practitionerId?: string;

    @IsUUID()
    serviceId: string;

    @IsDateString()
    from: string;

    @IsDateString()
    to: string;
}