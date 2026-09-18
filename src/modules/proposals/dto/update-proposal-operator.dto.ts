import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class UpdateProposalOperatorDto {
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'Envie null para desvincular o operador',
  })
  @IsOptional()
  @IsUUID()
  public operator_id!: string | null;
}
