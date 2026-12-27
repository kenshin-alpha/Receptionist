import { IsDateString, IsOptional, IsUUID } from 'class-validator';

export class AvailabilityQueryDto {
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
