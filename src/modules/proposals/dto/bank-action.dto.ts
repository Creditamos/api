import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  BANK_REJECTION_REASONS,
  type BankRejectionReason,
} from '../entities/proposal-bank-attempt.entity';

/** F17: decisão do banco da vez, registrada pelo painel. */
export class BankDecisionDto {
  @ApiProperty({ enum: ['approve', 'reject'] })
  @IsIn(['approve', 'reject'])
  public decision!: 'approve' | 'reject';

  @ApiPropertyOptional({ enum: Object.keys(BANK_REJECTION_REASONS) })
  @IsOptional()
  @IsIn(Object.keys(BANK_REJECTION_REASONS))
  public reason?: BankRejectionReason;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  public note?: string;

  /** F16: valor aprovado, quando o banco aprova. */
  @ApiPropertyOptional({ example: 45000 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  public approved_amount?: number;
}

/** F17: "Escolher banco", fora da ordem. */
export class ChooseBankDto {
  @ApiProperty({ format: 'uuid', description: 'Produto do banco que recebe a proposta' })
  @IsUUID()
  public product_id!: string;
}
