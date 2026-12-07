import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common/pipes/index.js';
import { urlencoded, json } from 'express';

async function bootstrap() {
    const app = await NestFactory.create(AppModule);
    app.use(urlencoded({ extended: true }));
    app.use(json({
        verify: (req: any, _res, buf) => {
            if (req.originalUrl === '/payments/webhook') req.rawBody = buf;
        },
    }),
);
    app.enableCors({
        origin: ['http://localhost:3000'],
        methods: ['GET', 'POST', 'PATCH', 'DELETE'],
        credentials: true,
    });
    app.useGlobalPipes(
        new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.listen(process.env.PORT ?? 3001);
}
bootstrap();
