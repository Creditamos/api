import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { Scope } from '../../../common/decorators/scope.decorator';
import { parseActiveFilter } from '../../../common/utils/active-filter.util';
import {
  KYC_MAX_FILE_SIZE,
  StorageService,
  type UploadedKycFile,
} from '../../storage/storage.service';
import { CreateClientDto } from '../dto/create-client.dto';
import { UpdateClientDto } from '../dto/update-client.dto';
import { UpdateProductLinesDto } from '../dto/update-product-lines.dto';
import { ClientsService } from '../services/clients.service';
import { ProductLinesService } from '../services/product-lines.service';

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
    private readonly productLinesService: ProductLinesService,
  ) {}

  @Get()
  @Scope('clients:read')
  /** P49/P51: `?active=all` traz também os inativos; `false`, só os inativos. Padrão: ativos. */
  public findAll(@Query('active') active?: string) {
    return this.clientsService.findAll(parseActiveFilter(active));
  }

  /**
   * Busca para os seletores de cliente (Empresa, Matriz, Representante): no máximo 20
   * clientes ativos por nome, código ou documento (P32, P38).
   */
  @Get('lookup')
  @Scope('clients:read', 'proposals:create')
  public lookup(
    @Query('q') q?: string,
    @Query('person_type') personType?: string,
    @Query('partners') partners?: string,
    @Query('exclude') exclude?: string,
    @Query('limit') limit?: string,
  ) {
    if (personType && personType !== 'CORPORATE' && personType !== 'INDIVIDUAL') {
      throw new BadRequestException('person_type must be CORPORATE or INDIVIDUAL');
    }
    return this.clientsService.searchClients({
      query: q ?? '',
      personType: personType as 'CORPORATE' | 'INDIVIDUAL' | undefined,
      partnersOnly: partners === 'true' || partners === '1',
      excludeId: exclude || undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('network')
  @Scope('clients:read')
  public getNetwork() {
    return this.clientsService.getNetwork();
  }

  @Get('classifications')
  @Scope('clients:read')
  public getClassifications() {
    return this.clientsService.getClassifications();
  }

  @Get('document/:documentNumber')
  @Scope('clients:read', 'proposals:create')
  public async findByDocument(@Param('documentNumber') documentNumber: string) {
    const client = await this.clientsService.findByDocument(documentNumber);
    if (!client) {
      throw new HttpException('Client not found', HttpStatus.NOT_FOUND);
    }
    return client;
  }

  @Get(':id/dependents')
  @Scope('clients:read')
  public findDependents(@Param('id', ParseUUIDPipe) id: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new BadRequestException('Invalid client id');
    }
    return this.clientsService.findDependents(id);
  }

  /** F23: linhas de produto que o parceiro pode indicar. */
  @Get(':id/product-lines')
  @Scope('clients:read')
  public listProductLines(@Param('id', ParseUUIDPipe) id: string) {
    return this.productLinesService.list(id);
  }

  @Put(':id/product-lines')
  @Scope('clients:update')
  public replaceProductLines(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductLinesDto,
  ) {
    return this.productLinesService.replace(id, dto.product_subclass_ids);
  }

  @Get(':id')
  @Scope('clients:read')
  public async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const client = await this.clientsService.findOne(id);
    if (!client) {
      throw new HttpException('Client not found', HttpStatus.NOT_FOUND);
    }
    return client;
  }

  @Post()
  @Scope('clients:create')
  create(@Body() createClientDto: CreateClientDto) {
    return this.clientsService.create(createClientDto);
  }

  /**
   * Onboarding KYC em uma chamada: JSON + multipart (frente/verso do documento).
   * Campos de arquivo: `front` e `back` (imagem/PDF, máx 10MB cada).
   */
  @Post(':id/kyc-documents')
  @Scope('clients:create', 'clients:update')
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
  public async uploadKycDocuments(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFiles() files: KycUploadFiles,
  ) {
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
  @Scope('clients:update')
  public async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateClientDto: UpdateClientDto,
  ) {
    const client = await this.clientsService.update(id, updateClientDto);
    if (!client) {
      throw new HttpException('Client not found', HttpStatus.NOT_FOUND);
    }
    return client;
  }

  @Delete(':id')
  @Scope('clients:delete')
  public async deactivate(@Param('id', ParseUUIDPipe) id: string) {
    const success = await this.clientsService.deactivate(id);
    if (!success) {
      throw new HttpException('Client not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Client deactivated successfully' };
  }
}
