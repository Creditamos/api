import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { LEAD_STATUSES, type LeadStatus } from '../lead.entity';

export class UpdateLeadDto {
  @ApiPropertyOptional({ enum: LEAD_STATUSES })
  @IsOptional()
  @IsIn(LEAD_STATUSES)
  public status?: LeadStatus;

  @ApiPropertyOptional({ description: 'Anotações do atendimento' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  public notes?: string;
}
