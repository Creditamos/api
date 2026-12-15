import 'reflect-metadata';
import { isAbsolute, join } from 'node:path';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { validationErrorsToMessages } from './common/i18n/error-messages';
import { HttpExceptionFilter } from './filters/http-exception.filter';

function parseCorsOrigins(): string[] {
  return (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // P46: o IP do visitante vem no X-Forwarded-For posto pelos proxies da rede
  // interna (painel, Caddy/Traefik). Confiar só neles evita que o visitante
  // forje o próprio IP. TRUST_PROXY aceita a sintaxe do Express (lista ou nº).
  const trustProxy: string = process.env.TRUST_PROXY?.trim() || 'loopback, linklocal, uniquelocal';
  app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);
  // A assinatura do aceite chega como data URL PNG no JSON (até ~700 KB).
  app.useBodyParser('json', { limit: '1mb' });

  // O browser fala apenas com o BFF same-origin. CORS só é habilitado com
  // origens explícitas (nunca `*` em produção); sem CORS_ORIGINS, a API não
  // aceita requisições cross-origin de browser.
  const corsOrigins: string[] = parseCorsOrigins();

  if (corsOrigins.length > 0) {
    app.enableCors({ origin: corsOrigins, credentials: true });
  }

  app.setGlobalPrefix('api');
  const uploadsDir: string = process.env.STORAGE_LOCAL_DIR ?? './uploads';
  const uploadsPrefix: string = (process.env.STORAGE_LOCAL_PREFIX ?? '/uploads').replace(/\/$/, '');
  // Assinaturas do aceite, documentos dos cadastros da landing e cotações (F24)
  // são privados:
  // só saem por rotas da API, com login (ou pelo token do aceite).
  for (const folder of ['signatures', 'leads', 'proposals']) {
    app.use(
      `${uploadsPrefix}/${folder}`,
      (_req: unknown, res: { status(code: number): { end(): void } }) => {
        res.status(404).end();
      },
    );
  }
  app.useStaticAssets(isAbsolute(uploadsDir) ? uploadsDir : join(process.cwd(), uploadsDir), {
    prefix: uploadsPrefix,
  });
  app.enableShutdownHooks();

  const swaggerEnabled: boolean =
    process.env.SWAGGER_ENABLED === 'true' || process.env.NODE_ENV !== 'production';

  if (swaggerEnabled) {
    const config = new DocumentBuilder()
      .setTitle('Creditamos API')
      .setDescription('Creditamos backend API')
      .setVersion('1.0')
      .addApiKey({ type: 'apiKey', name: 'x-api-key', in: 'header' }, 'x-api-key')
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      // P52: mensagens em português, com o nome do campo.
      exceptionFactory: (errors) => {
        const translated = validationErrorsToMessages(errors);
        return new BadRequestException({ message: translated.messages, errors: translated.errors });
      },
    }),
  );

  app.useGlobalFilters(new HttpExceptionFilter());

  const port = process.env.PORT || 3001;
  await app.listen(port, '0.0.0.0');
  console.log(`Backend running on http://0.0.0.0:${port}`);
}
bootstrap();
