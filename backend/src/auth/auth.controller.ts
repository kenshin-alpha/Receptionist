import {
    Body,
    Controller,
    Get,
    Post,
    Res,
    Req,
    UnauthorizedException,
    UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { createHash } from 'crypto';
import { IsString } from 'class-validator';
import type { Request, Response } from 'express';

import { Clinic } from '../entities/clinic.entity';
import { makeSessionCookie, SESSION_COOKIE } from './session';
import { ClinicGuard, ClinicId } from './clinic.guard';

class LoginDto {
    @IsString() slug: string;
    @IsString() password: string;
}

@Controller('auth')
export class AuthController {
    constructor(
        private readonly config: ConfigService,
        @InjectRepository(Clinic) private readonly clinics: Repository<Clinic>,
    ) {}

    @Post('login')
    async login(@Body() body: LoginDto, @Res({ passthrough: true }) res: Response) {
        const clinic = await this.clinics
            .createQueryBuilder('c')
            .addSelect('c.passwordHash')
            .where('c.slug = :slug', { slug: body.slug })
            .getOne();

        if (!clinic || !clinic.passwordHash) throw new UnauthorizedException();
        const hash = createHash('sha256').update(body.password).digest('hex');
        if (hash !== clinic.passwordHash) throw new UnauthorizedException();

        const cookie = makeSessionCookie(clinic.id, this.config.getOrThrow('SESSION_SECRET'));
        const isProd = process.env.NODE_ENV === 'production';
        res.cookie(SESSION_COOKIE, cookie, {
            httpOnly: true,
            sameSite: isProd ? 'none' : 'lax',
            secure: isProd,
            path: '/',
            maxAge: 1000 * 60 * 60 * 24 * 7,
        });
        return { id: clinic.id, slug: clinic.slug, name: clinic.name };
    }

    @Post('logout')
    logout(@Res({ passthrough: true }) res: Response) {
        const isProd = process.env.NODE_ENV === 'production';
        res.clearCookie(SESSION_COOKIE, {
            path: '/',
            sameSite: isProd ? 'none' : 'lax',
            secure: isProd,
        });
        return { ok: true };
    }

    @UseGuards(ClinicGuard)
    @Get('me')
    async me(@ClinicId() clinicId: string) {
        const clinic = await this.clinics.findOneBy({ id: clinicId });
        if (!clinic) throw new UnauthorizedException();
        return { clinic: { id: clinic.id, slug: clinic.slug, name: clinic.name, timezone: clinic.timezone } };
    }
}
