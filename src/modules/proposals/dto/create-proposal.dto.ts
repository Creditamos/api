import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsNumber,
  IsIn,
  IsUUID,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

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

  @ApiPropertyOptional({ enum: ['PENDING', 'APPROVED', 'REJECTED', 'REVIEW'] })
  @IsOptional()
  @IsString()
  @IsIn(['PENDING', 'APPROVED', 'REJECTED', 'REVIEW'], {
    message: 'status must be PENDING, APPROVED, REJECTED, or REVIEW',
  })
  public status?: string;
}
