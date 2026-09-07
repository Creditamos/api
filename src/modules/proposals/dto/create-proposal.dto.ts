import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';

export class CreateProposalDto {
  @ApiProperty({ example: '09531702098', description: 'CPF/CNPJ do cliente' })
  @IsString()
  @IsNotEmpty()
  public client_document!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  public product_id!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public operator_id?: string;

  @ApiProperty({ minimum: 0.01, example: 5000 })
  @IsNumber()
  @Min(0.01, { message: 'requested_amount must be greater than 0' })
  public requested_amount!: number;

  @ApiPropertyOptional({ enum: ProposalStatusEnum })
  @IsOptional()
  @IsEnum(ProposalStatusEnum)
  public status?: string;
}
