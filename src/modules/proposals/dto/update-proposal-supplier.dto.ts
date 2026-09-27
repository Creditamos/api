import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class UpdateProposalSupplierDto {
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'Fornecedor responsável pela proposta. Envie null para desvincular.',
  })
  @IsOptional()
  @IsUUID()
  public supplier_id!: string | null;
}
