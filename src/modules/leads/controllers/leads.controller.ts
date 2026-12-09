import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { ApiConsumes } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { IsPublic } from '../../../common/decorators/public.decorator';
import { KYC_MAX_FILE_SIZE, type UploadedKycFile } from '../../storage/storage.service';
import { CreateLeadDto } from '../dto/create-lead.dto';
import { UpdateLeadDto } from '../dto/update-lead.dto';
import { LEAD_MAX_FILES, LeadsService } from '../services/leads.service';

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
  @AdminAuth()
  public findAll(@Query('kind') kind?: string, @Query('status') status?: string) {
    return this.leadsService.findAll({ kind, status });
  }

  @Get('new-count')
  @AdminAuth()
  public countNew() {
    return this.leadsService.countNew();
  }

  @Get(':id')
  @AdminAuth()
  public findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.leadsService.findOne(id);
  }

  @Patch(':id')
  @AdminAuth()
  public update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeadDto) {
    return this.leadsService.update(id, dto);
  }
}
