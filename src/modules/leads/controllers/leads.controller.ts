import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { ApiConsumes } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { IsPublic } from '../../../common/decorators/public.decorator';
import { Scope } from '../../../common/decorators/scope.decorator';
import { KYC_MAX_FILE_SIZE, type UploadedKycFile } from '../../storage/storage.service';
import { CompleteRegistrationDto } from '../dto/complete-registration.dto';
import { CreateLeadDto } from '../dto/create-lead.dto';
import { UpdateLeadDto } from '../dto/update-lead.dto';
import { LEAD_MAX_FILES, LeadsService, type PublicRegistration } from '../services/leads.service';

/** Envio público: até 10 formulários por minuto por IP. */
const SUBMIT_RATE_LIMIT = { default: { limit: 10, ttl: 60_000 } };

/**
 * Formulários da landing.
 * - `POST /leads` é público (a landing envia direto, como o aceite).
 * - Listar, ver e atualizar ficam com o painel (sessão de administrador).
 */
@Controller('leads')
export class LeadsController {
  public constructor(private readonly leadsService: LeadsService) {}

  @Post()
  @IsPublic()
  @HttpCode(201)
  @Throttle(SUBMIT_RATE_LIMIT)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    AnyFilesInterceptor({
      storage: undefined, // memória: o StorageService decide local ou S3
      limits: { fileSize: KYC_MAX_FILE_SIZE, files: LEAD_MAX_FILES, fields: 30 },
    }),
  )
  public async create(
    @Body() dto: CreateLeadDto,
    @UploadedFiles() files: UploadedKycFile[] = [],
  ): Promise<{ ok: true }> {
    // Robô preencheu o campo escondido: responde como sucesso e não grava nada.
    if (dto.website?.trim()) return { ok: true };
    await this.leadsService.create(dto, files);
    return { ok: true };
  }

  @Get()
  @Scope('leads:read')
  @AdminAuth()
  public findAll(
    @Query('kind') kind?: string,
    @Query('status') status?: string,
    @Query('inviter') inviter?: string,
  ) {
    return this.leadsService.findAll({ kind, status, inviter });
  }

  @Get('new-count')
  @Scope('leads:read')
  @AdminAuth()
  public countNew() {
    return this.leadsService.countNew();
  }

  @Get(':id')
  @Scope('leads:read')
  @AdminAuth()
  public findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.leadsService.findOne(id);
  }

  /** Documento anexado ao contato. Só com login: os arquivos não ficam em `/uploads`. */
  @Get(':id/documents/:index')
  @Scope('leads:read')
  @AdminAuth()
  public async document(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('index', ParseIntPipe) index: number,
  ): Promise<StreamableFile> {
    const { data, mimeType, fileName } = await this.leadsService.getDocument(id, index);
    return new StreamableFile(data, {
      type: mimeType,
      length: data.byteLength,
      disposition: `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    });
  }

  @Patch(':id')
  @Scope('leads:update')
  @AdminAuth()
  public update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeadDto) {
    return this.leadsService.update(id, dto);
  }
}

/** Aberturas da página do Link 2: até 30 por minuto por IP. */
const OPEN_RATE_LIMIT = { default: { limit: 30, ttl: 60_000 } };

/**
 * F60: Link 2, público. A landing mostra o primeiro nome e recebe o cadastro
 * completo (CPF/CNPJ, dados e documentos) do contato aprovado.
 */
@Controller('registrations')
export class RegistrationsController {
  public constructor(private readonly leadsService: LeadsService) {}

  @Get(':token')
  @IsPublic()
  @Throttle(OPEN_RATE_LIMIT)
  public open(@Param('token') token: string): Promise<PublicRegistration> {
    return this.leadsService.openRegistration(token);
  }

  @Post(':token')
  @IsPublic()
  @HttpCode(201)
  @Throttle(SUBMIT_RATE_LIMIT)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    AnyFilesInterceptor({
      storage: undefined,
      limits: { fileSize: KYC_MAX_FILE_SIZE, files: LEAD_MAX_FILES, fields: 30 },
    }),
  )
  public async complete(
    @Param('token') token: string,
    @Body() dto: CompleteRegistrationDto,
    @UploadedFiles() files: UploadedKycFile[] = [],
  ): Promise<{ ok: true }> {
    if (dto.website?.trim()) return { ok: true };
    await this.leadsService.completeRegistration(token, dto, files);
    return { ok: true };
  }
}
