import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Post,
  ParseIntPipe,
  Put,
  Query,
} from '@nestjs/common';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { CreateProposalDto } from '../dto/create-proposal.dto';
import { UpdateProposalOperatorDto } from '../dto/update-proposal-operator.dto';
import { UpdateProposalStatusDto } from '../dto/update-proposal-status.dto';
import { UpdateProposalSupplierDto } from '../dto/update-proposal-supplier.dto';
import { ProposalsService } from '../services/proposals.service';

@AdminAuth()
@Controller('proposals')
export class ProposalsController {
  public constructor(private readonly proposalsService: ProposalsService) {}

  @Get()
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
  findByClientId(@Param('clientId') clientId: string) {
    return this.proposalsService.findByClientId(clientId);
  }

  @Get('status/:status')
  findByStatus(@Param('status') status: string) {
    return this.proposalsService.findByStatus(status);
  }

  @Get(':id')
  public async findOne(@Param('id') id: string) {
    const proposal = await this.proposalsService.findOne(id);
    if (!proposal) {
      throw new HttpException('Proposal not found', HttpStatus.NOT_FOUND);
    }
    return proposal;
  }

  @Post()
  create(@Body() createProposalDto: CreateProposalDto) {
    return this.proposalsService.create(createProposalDto);
  }

  @Put(':id/status')
  public async updateStatus(
    @Param('id') id: string,
    @Body() updateStatusDto: UpdateProposalStatusDto,
  ) {
    const proposal = await this.proposalsService.updateStatus(id, updateStatusDto.status);
    if (!proposal) {
      throw new HttpException('Proposal not found', HttpStatus.NOT_FOUND);
    }
    return proposal;
  }

  @Put(':id/operator')
  public async updateOperator(
    @Param('id') id: string,
    @Body() updateOperatorDto: UpdateProposalOperatorDto,
  ) {
    const proposal = await this.proposalsService.updateOperator(id, updateOperatorDto.operator_id);
    if (!proposal) {
      throw new HttpException('Proposal not found', HttpStatus.NOT_FOUND);
    }
    return proposal;
  }

  @Put(':id/supplier')
  public async updateSupplier(
    @Param('id') id: string,
    @Body() updateSupplierDto: UpdateProposalSupplierDto,
  ) {
    const proposal = await this.proposalsService.updateSupplier(id, updateSupplierDto.supplier_id);
    if (!proposal) {
      throw new HttpException('Proposal not found', HttpStatus.NOT_FOUND);
    }
    return proposal;
  }

  @Delete(':id')
  public async delete(@Param('id') id: string) {
    const success = await this.proposalsService.delete(id);
    if (!success) {
      throw new HttpException('Proposal not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Proposal deleted successfully' };
  }
}
