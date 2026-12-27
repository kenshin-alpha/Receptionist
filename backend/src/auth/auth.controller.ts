import {
    BadRequestException,
    Body,
    ConflictException,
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
import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { Request, Response } from 'express';

import { Clinic } from '../entities/clinic.entity';
import { makeSessionCookie, SESSION_COOKIE } from './session';
import { ClinicGuard, ClinicId } from './clinic.guard';
import { hashPassword, verifyPassword } from './password';
import { RateLimit, RateLimitGuard } from '../common/rate-limit';

class LoginDto {
    @IsString() @MinLength(1) @MaxLength(40) slug: string;
    @IsString() @MinLength(1) @MaxLength(200) password: string;
}

class SignupDto {
    @IsString() @MinLength(2) @MaxLength(80) name: string;

    @IsString()
    @MinLength(3)
    @MaxLength(40)
    @Matches(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, {
        message: 'slug must be lowercase letters, digits, and dashes',
    })
    slug: string;

    @IsString() @MinLength(8) @MaxLength(200) password: string;

    @IsOptional() @IsString() @MaxLength(60) timezone?: string;
}

@Controller('auth')
export class AuthController {
    constructor(
        private readonly config: ConfigService,
        @InjectRepository(Clinic) private readonly clinics: Repository<Clinic>,
    ) {}

    @UseGuards(RateLimitGuard)
    @RateLimit({ name: 'login', limit: 10, windowSec: 60 })
    @Post('login')
    async login(@Body() body: LoginDto, @Res({ passthrough: true }) res: Response) {
        const clinic = await this.clinics
            .createQueryBuilder('c')
            .addSelect('c.passwordHash')
            .where('c.slug = :slug', { slug: body.slug })
            .getOne();

        if (!clinic || !clinic.passwordHash) throw new UnauthorizedException();
        const { valid, needsRehash } = await verifyPassword(body.password, clinic.passwordHash);
        if (!valid) throw new UnauthorizedException();
        if (needsRehash) {
            const upgraded = await hashPassword(body.password);
            await this.clinics.update({ id: clinic.id }, { passwordHash: upgraded });
        }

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

    @UseGuards(RateLimitGuard)
    @RateLimit({ name: 'signup', limit: 5, windowSec: 3600 })
    @Post('signup')
    async signup(@Body() body: SignupDto, @Res({ passthrough: true }) res: Response) {
        const existing = await this.clinics.findOne({ where: { slug: body.slug } });
        if (existing) throw new ConflictException('Slug already taken');

        const passwordHash = await hashPassword(body.password);
        const clinic = this.clinics.create({
            name: body.name,
            slug: body.slug,
            passwordHash,
            timezone: body.timezone || 'Europe/Dublin',
            depositCents: 0,
        });

        try {
            await this.clinics.save(clinic);
        } catch (err: any) {
            if (err?.code === '23505') throw new ConflictException('Slug already taken');
            throw new BadRequestException('Could not create account');
        }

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
