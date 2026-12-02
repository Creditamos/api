import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import {
  KYC_MAX_FILE_SIZE,
  StorageService,
  type UploadedKycFile,
} from '../../storage/storage.service';
import { CreateClientDto } from '../dto/create-client.dto';
import { UpdateClientDto } from '../dto/update-client.dto';
import { ClientsService } from '../services/clients.service';

interface KycUploadFiles {
  front?: UploadedKycFile[];
  back?: UploadedKycFile[];
}

@AdminAuth()
@Controller('clients')
export class ClientsController {
  public constructor(
    private readonly clientsService: ClientsService,
    private readonly storageService: StorageService,
  ) {}

  @Get()
  public findAll() {
    return this.clientsService.findAll();
  }

  /** Seletor "Empresa" do modal Nova proposta: PJ ativas, com busca por nome ou CNPJ (P32). */
  @Get('companies')
  public searchCompanies(@Query('q') q?: string, @Query('limit') limit?: string) {
    return this.clientsService.searchCompanies(q ?? '', limit ? Number(limit) : undefined);
  }

  @Get('network')
  public getNetwork() {
    return this.clientsService.getNetwork();
  }

  @Get('classifications')
  public getClassifications() {
    return this.clientsService.getClassifications();
  }

  @Get('document/:documentNumber')
  public async findByDocument(@Param('documentNumber') documentNumber: string) {
    const client = await this.clientsService.findByDocument(documentNumber);
    if (!client) {
      throw new HttpException('Client not found', HttpStatus.NOT_FOUND);
    }
    return client;
  }

  @Get(':id')
  public async findOne(@Param('id') id: string) {
    const client = await this.clientsService.findOne(id);
    if (!client) {
      throw new HttpException('Client not found', HttpStatus.NOT_FOUND);
    }
    return client;
  }

  @Post()
  create(@Body() createClientDto: CreateClientDto) {
    return this.clientsService.create(createClientDto);
  }

  /**
   * Onboarding KYC em uma chamada: JSON + multipart (frente/verso do documento).
   * Campos de arquivo: `front` e `back` (imagem/PDF, máx 10MB cada).
   */
  @Post(':id/kyc-documents')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        front: { type: 'string', format: 'binary' },
        back: { type: 'string', format: 'binary' },
      },
    },
  })
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'front', maxCount: 1 },
        { name: 'back', maxCount: 1 },
      ],
      {
        storage: undefined, // memory storage: StorageService decide local vs S3
        limits: { fileSize: KYC_MAX_FILE_SIZE, files: 2 },
      },
    ),
  )
  public async uploadKycDocuments(@Param('id') id: string, @UploadedFiles() files: KycUploadFiles) {
    const front = files?.front?.[0];
    const back = files?.back?.[0];
    if (!front && !back) {
      throw new BadRequestException('Send at least one file: `front` and/or `back`');
    }
    const stored = await this.clientsService.attachKycDocuments(id, {
      ...(front
        ? { frontDocumentUrl: (await this.storageService.saveKycDocument(front, id, 'front')).url }
        : {}),
      ...(back
        ? { backDocumentUrl: (await this.storageService.saveKycDocument(back, id, 'back')).url }
        : {}),
    });
    return stored;
  }

  @Put(':id')
  public async update(@Param('id') id: string, @Body() updateClientDto: UpdateClientDto) {
    const client = await this.clientsService.update(id, updateClientDto);
    if (!client) {
      throw new HttpException('Client not found', HttpStatus.NOT_FOUND);
    }
    return client;
  }

  @Delete(':id')
  public async deactivate(@Param('id') id: string) {
    const success = await this.clientsService.deactivate(id);
    if (!success) {
      throw new HttpException('Client not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Client deactivated successfully' };
  }
}
