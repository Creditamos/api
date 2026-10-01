import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';

export class CreateProposalDto {
  @ApiProperty({ example: '09531702098', description: 'CPF/CNPJ do cliente' })
  @IsString()
  @IsNotEmpty()
  public client_document!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Opcional. Quando ausente, a proposta entra sem produto vinculado.',
  })
  @IsOptional()
  @IsUUID()
  public product_id?: string;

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

  @ApiPropertyOptional({
    enum: ['01', '02', '03', '04', '05'],
    description: 'Tipo do bem: 01 Caminhão, 02 Carro, 03 Moto, 04 Implemento, 05 Outro',
  })
  @IsOptional()
  @Matches(/^(01|02|03|04|05)$/, { message: 'Invalid asset_type' })
  public asset_type?: string;

  @ApiPropertyOptional({ example: 'BRA2E19', description: 'Placa no padrão Mercosul' })
  @IsOptional()
  @Matches(/^[A-Za-z0-9]{7}$/, { message: 'license_plate must have 7 alphanumeric characters' })
  public license_plate?: string;

  @ApiPropertyOptional({ minimum: 0.01, example: 1500, description: 'Valor da entrada' })
  @IsOptional()
  @IsNumber()
  @Min(0.01, { message: 'down_payment must be greater than 0' })
  public down_payment?: number;

  @ApiPropertyOptional({ description: 'Nome do responsável pela operação' })
  @IsOptional()
  @IsString()
  @Max(255)
  public responsible_name?: string;

  @ApiPropertyOptional({ example: '39053344705', description: 'CPF do responsável' })
  @IsOptional()
  @Matches(/^\d{11}$/, { message: 'responsible_cpf must have 11 digits' })
  public responsible_cpf?: string;

  @ApiPropertyOptional({ example: '5511999991111', description: 'Telefone do responsável' })
  @IsOptional()
  @Matches(/^\d{10,13}$/, { message: 'responsible_phone must be a valid phone' })
  public responsible_phone?: string;

  @ApiPropertyOptional({ example: 'responsavel@email.com', description: 'Email do responsável' })
  @IsOptional()
  @IsString()
  @Max(255)
  public responsible_email?: string;

  @ApiPropertyOptional({ description: 'Token público de aceite gerado pelo sistema' })
  @IsOptional()
  @IsString()
  @Max(64)
  public acceptance_token?: string;

  @ApiPropertyOptional({ description: 'Indica se o termo de aceite foi lido e concordado' })
  @IsOptional()
  @IsBoolean()
  public accepted_term?: boolean;
}
