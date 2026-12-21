import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import type { Request } from 'express';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { Scope } from '../../../common/decorators/scope.decorator';
import { ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';
import { KYC_MAX_FILE_SIZE, type UploadedKycFile } from '../../storage/storage.service';
import { BankDecisionDto, ChooseBankDto } from '../dto/bank-action.dto';
import { CreateProposalDto } from '../dto/create-proposal.dto';
import { UpdateProposalOperatorDto } from '../dto/update-proposal-operator.dto';
import { UpdateProposalStatusDto } from '../dto/update-proposal-status.dto';
import { UpdateProposalSupplierDto } from '../dto/update-proposal-supplier.dto';
import { AcceptanceService } from '../services/acceptance.service';
import { EvidenceService, type ProposalEvidence } from '../services/evidence.service';
import {
  type BankAttemptResponse,
  OperatorAssignmentService,
} from '../services/operator-assignment.service';
import { ProposalsService } from '../services/proposals.service';

/** Aprovar e rejeitar exigem scopes próprios; as demais transições, `proposals:update`. */
export function statusTransitionScope(status: string): string {
  if (status === 'APPROVED') return 'proposals:approve';
  if (status === 'REJECTED') return 'proposals:reject';
  return 'proposals:update';
}

/** Quem fez a ação no painel, para o histórico. */
function actorOf(request: Request): string {
  return request.user?.name || request.user?.email || 'Painel';
}

@AdminAuth()
@Controller('proposals')
export class ProposalsController {
  public constructor(
    private readonly proposalsService: ProposalsService,
    private readonly acceptanceService: AcceptanceService,
    private readonly assignment: OperatorAssignmentService,
    private readonly evidence: EvidenceService,
  ) {}

  @Get()
  @Scope('proposals:read')
  findAll(
    @Query('status') status?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ) {
    return this.proposalsService.findAll({
      status: status || undefined,
      limit: limit && limit > 0 ? Math.min(limit, 100) : undefined,
    });
  }

  @Get('client/:clientId')
  @Scope('proposals:read')
  findByClientId(@Param('clientId', ParseUUIDPipe) clientId: string) {
    return this.proposalsService.findByClientId(clientId);
  }

  @Get('status/:status')
  @Scope('proposals:read')
  findByStatus(@Param('status') status: string) {
    // P57: status desconhecido é erro de quem chamou, não uma lista vazia.
    if (!(Object.values(ProposalStatusEnum) as string[]).includes(status)) {
      throw new HttpException('Status inválido.', HttpStatus.BAD_REQUEST);
    }
    return this.proposalsService.findByStatus(status);
  }

  /** Imagem da assinatura que o cliente usou no aceite. */
  @Get(':id/acceptance-signature')
  @Scope('proposals:read')
  public async acceptanceSignature(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StreamableFile> {
    const image: Uint8Array | null = await this.acceptanceService.getAcceptanceSignature(id);
    if (!image) throw new HttpException('Signature not found', HttpStatus.NOT_FOUND);
    return new StreamableFile(image, { type: 'image/png', length: image.byteLength });
  }

  @Get(':id')
  @Scope('proposals:read')
  public async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const proposal = await this.proposalsService.findOne(id);
    if (!proposal) {
      throw new HttpException('Proposal not found', HttpStatus.NOT_FOUND);
    }
    return proposal;
  }

  @Post()
  @Scope('proposals:create')
  create(@Body() createProposalDto: CreateProposalDto) {
    return this.proposalsService.create(createProposalDto);
  }

  /** F10: comprovantes da proposta (termos aceitos, números, IPs e conversa). */
  @Get(':id/evidence')
  @Scope('proposals:read')
  public async evidenceOf(@Param('id', ParseUUIDPipe) id: string): Promise<ProposalEvidence> {
    const found: ProposalEvidence | null = await this.evidence.gather(id);
    if (!found) throw new HttpException('Proposal not found', HttpStatus.NOT_FOUND);
    return found;
  }

  /** F10: assinatura usada pelo parceiro no termo da indicação. */
  @Get(':id/partner-signature')
  @Scope('proposals:read')
  public async partnerSignature(@Param('id', ParseUUIDPipe) id: string): Promise<StreamableFile> {
    const image: Uint8Array | null = await this.evidence.partnerSignature(id);
    if (!image) throw new HttpException('Signature not found', HttpStatus.NOT_FOUND);
    return new StreamableFile(image, { type: 'image/png', length: image.byteLength });
  }

  /** F21: assinatura usada pelo operador no termo desta proposta. */
  @Get(':id/operator-signature/:acceptanceId')
  @Scope('proposals:read')
  public async operatorSignature(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('acceptanceId', ParseUUIDPipe) acceptanceId: string,
  ): Promise<StreamableFile> {
    const image: Uint8Array | null = await this.evidence.operatorSignature(id, acceptanceId);
    if (!image) throw new HttpException('Signature not found', HttpStatus.NOT_FOUND);
    return new StreamableFile(image, { type: 'image/png', length: image.byteLength });
  }

  /** F24: anexa a cotação (PDF, até 10 MB) do Seguro Saúde. Campo `file`. */
  @Post(':id/quote-document')
  @Scope('proposals:update')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: KYC_MAX_FILE_SIZE, files: 1 } }))
  public async attachQuoteDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: Request,
    @UploadedFile() file?: UploadedKycFile,
  ): Promise<{ name: string; at: string }> {
    if (!file) throw new HttpException('Envie o PDF no campo `file`.', HttpStatus.BAD_REQUEST);
    const saved = await this.proposalsService.attachQuoteDocument(id, file, actorOf(request));
    if (!saved) throw new HttpException('Proposal not found', HttpStatus.NOT_FOUND);
    return saved;
  }

  /** F24: PDF da cotação anexada. */
  @Get(':id/quote-document')
  @Scope('proposals:read')
  public async quoteDocument(@Param('id', ParseUUIDPipe) id: string): Promise<StreamableFile> {
    const document = await this.proposalsService.quoteDocument(id);
    if (!document) throw new HttpException('Quote not found', HttpStatus.NOT_FOUND);
    return new StreamableFile(document.bytes, {
      type: 'application/pdf',
      length: document.bytes.byteLength,
      disposition: `inline; filename="${encodeURIComponent(document.name)}"`,
    });
  }

  /** F52: arquivo do documento do veículo (foto ou PDF), pela posição na lista. */
  @Get(':id/vehicle-documents/:index')
  @Scope('proposals:read')
  public async vehicleDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('index', ParseIntPipe) index: number,
  ): Promise<StreamableFile> {
    const document = await this.proposalsService.vehicleDocument(id, index);
    if (!document) throw new HttpException('Document not found', HttpStatus.NOT_FOUND);
    return new StreamableFile(document.bytes, {
      type: document.mimeType,
      length: document.bytes.byteLength,
      disposition: `inline; filename="${encodeURIComponent(document.name)}"`,
    });
  }

  /** F09: conversa da indicação com o parceiro e os avisos de etapa. */
  @Get(':id/conversation')
  @Scope('proposals:read')
  public async conversation(@Param('id', ParseUUIDPipe) id: string) {
    const messages = await this.proposalsService.conversation(id);
    if (!messages) throw new HttpException('Proposal not found', HttpStatus.NOT_FOUND);
    return messages;
  }

  /** F17: bancos por onde a proposta passou. */
  @Get(':id/bank-attempts')
  @Scope('proposals:read')
  public bankAttempts(@Param('id', ParseUUIDPipe) id: string): Promise<BankAttemptResponse[]> {
    return this.assignment.bankAttempts(id);
  }

  /** F17: decisão do banco da vez (aprovar ou recusar com motivo). */
  @Post(':id/bank-decision')
  @Scope('proposals:approve', 'proposals:reject')
  public async bankDecision(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: BankDecisionDto,
    @Req() request: Request,
  ): Promise<{ outcome: string }> {
    const required: string = body.decision === 'approve' ? 'proposals:approve' : 'proposals:reject';
    if (!request.userScopes?.has(required)) {
      throw new HttpException('Você não tem permissão para esta ação.', HttpStatus.FORBIDDEN);
    }
    if (body.decision === 'reject' && !body.reason) {
      throw new HttpException('Informe o motivo da recusa.', HttpStatus.BAD_REQUEST);
    }
    const outcome: string = await this.assignment.bankDecision(id, {
      decision: body.decision,
      reason: body.reason,
      note: body.note,
      approvedAmount: body.approved_amount,
      actor: actorOf(request),
    });
    return { outcome };
  }

  /** F17: o operador não respondeu; passa para o próximo banco da ordem. */
  @Post(':id/next-bank')
  @Scope('proposals:update')
  public async nextBank(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: Request,
  ): Promise<{ outcome: string }> {
    return { outcome: await this.assignment.nextBank(id, actorOf(request)) };
  }

  /** F17: manda a proposta para um banco escolhido, fora da ordem. */
  @Post(':id/choose-bank')
  @Scope('proposals:update')
  public async chooseBank(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ChooseBankDto,
    @Req() request: Request,
  ): Promise<{ outcome: string }> {
    return {
      outcome: await this.assignment.chooseBank(id, body.product_id, actorOf(request)),
    };
  }

  @Put(':id/status')
  @Scope('proposals:update', 'proposals:approve', 'proposals:reject')
  public async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateStatusDto: UpdateProposalStatusDto,
    @Req() request: Request,
  ) {
    const required: string = statusTransitionScope(updateStatusDto.status);
    if (!request.userScopes?.has(required)) {
      throw new HttpException('Você não tem permissão para esta ação.', HttpStatus.FORBIDDEN);
    }
    const proposal = await this.proposalsService.updateStatus(
      id,
      updateStatusDto.status,
      actorOf(request),
      { approvedAmount: updateStatusDto.approved_amount, documents: updateStatusDto.documents },
    );
    if (!proposal) {
      throw new HttpException('Proposal not found', HttpStatus.NOT_FOUND);
    }
    return proposal;
  }

  @Put(':id/operator')
  @Scope('proposals:update')
  public async updateOperator(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateOperatorDto: UpdateProposalOperatorDto,
  ) {
    const proposal = await this.proposalsService.updateOperator(id, updateOperatorDto.operator_id);
    if (!proposal) {
      throw new HttpException('Proposal not found', HttpStatus.NOT_FOUND);
    }
    return proposal;
  }

  @Put(':id/supplier')
  @Scope('proposals:update')
  public async updateSupplier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateSupplierDto: UpdateProposalSupplierDto,
  ) {
    const proposal = await this.proposalsService.updateSupplier(id, updateSupplierDto.supplier_id);
    if (!proposal) {
      throw new HttpException('Proposal not found', HttpStatus.NOT_FOUND);
    }
    return proposal;
  }

  @Delete(':id')
  @Scope('proposals:delete')
  public async delete(@Param('id', ParseUUIDPipe) id: string) {
    const success = await this.proposalsService.delete(id);
    if (!success) {
      throw new HttpException('Proposal not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Proposal deleted successfully' };
  }
}
