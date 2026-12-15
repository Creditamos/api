import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNumber, IsOptional, IsPositive, IsString, MaxLength } from 'class-validator';
import { ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';

export class UpdateProposalStatusDto {
  @ApiProperty({ enum: ProposalStatusEnum })
  @IsEnum(ProposalStatusEnum)
  public status!: string;

  /** F16: valor aprovado, na etapa "Aprovada". */
  @ApiPropertyOptional({ example: 45000 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  public approved_amount?: number;

  /** F16: lista de documentos, na etapa "Documentos pendentes". */
  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  public documents?: string;
}
