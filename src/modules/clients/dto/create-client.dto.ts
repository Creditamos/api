import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { IsValidDocument } from '../../../common/decorators/is-valid-document.decorator';

export const ACCOUNT_TYPES = ['CHECKING', 'SAVINGS'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

/** Tira só a formatação do telefone: letras continuam e fazem a validação falhar. */
const phoneFormatting = ({ value }: { value: unknown }): string | unknown =>
  typeof value === 'string' ? value.replace(/[\s().+-]/g, '') : value;

const onlyDigits = ({ value }: { value: unknown }): string | unknown =>
  typeof value === 'string' ? value.replace(/\D/g, '') : value;

export class CreateClientDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public headquarters_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public master_agent_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public class_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public subclass_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public group_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public subgroup_id?: string;

  @ApiProperty({ enum: ['INDIVIDUAL', 'CORPORATE'] })
  @IsString()
  @IsIn(['INDIVIDUAL', 'CORPORATE'], {
    message: 'person_type must be INDIVIDUAL or CORPORATE',
  })
  public person_type!: string;

  @ApiProperty({ description: 'CPF/CNPJ — only digits are persisted', maxLength: 18 })
  @Transform(onlyDigits)
  @IsString()
  @MinLength(11)
  @MaxLength(14)
  @IsValidDocument({ message: 'document_number must be a valid CPF or CNPJ' })
  public document_number!: string;

  @ApiProperty({ maxLength: 255 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  public name!: string;

  @ApiPropertyOptional({ maxLength: 20 })
  @IsOptional()
  @Transform(phoneFormatting)
  @IsString()
  // P45: DDD + número (10 ou 11 dígitos), com ou sem o 55 do país; vazio limpa.
  @Matches(/^(\d{10,13})?$/, { message: 'Telefone inválido: informe DDD e número.' })
  public phone?: string;

  @ApiPropertyOptional({ maxLength: 255, example: 'cliente@email.com' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @ValidateIf((dto: { email?: string }) => dto.email?.trim() !== '')
  @IsEmail({}, { message: 'E-mail inválido.' })
  public email?: string;

  // ── Dados bancários (depósito de crédito) ──
  @ApiPropertyOptional({ description: 'Código do banco (ex: 001, 341)', maxLength: 10 })
  @IsOptional()
  @Transform(onlyDigits)
  @IsString()
  @Matches(/^\d{1,10}$/, { message: 'bank_code must contain only digits' })
  @MaxLength(10)
  public bank_code?: string;

  @ApiPropertyOptional({ description: 'Agência sem dígito', maxLength: 10 })
  @IsOptional()
  @Transform(onlyDigits)
  @IsString()
  @Matches(/^\d{1,10}$/, { message: 'agency must contain only digits' })
  @MaxLength(10)
  public agency?: string;

  @ApiPropertyOptional({ description: 'Conta sem dígito', maxLength: 20 })
  @IsOptional()
  @Transform(onlyDigits)
  @IsString()
  @Matches(/^\d{1,20}$/, { message: 'account must contain only digits' })
  @MaxLength(20)
  public account?: string;

  @ApiPropertyOptional({ description: 'Dígito da conta', maxLength: 2 })
  @IsOptional()
  @Transform(onlyDigits)
  @IsString()
  @Matches(/^[0-9Xx]{1,2}$/, { message: 'account_digit must be numeric' })
  @MaxLength(2)
  public account_digit?: string;

  @ApiPropertyOptional({ enum: ACCOUNT_TYPES })
  @IsOptional()
  @IsString()
  @IsIn([...ACCOUNT_TYPES], { message: 'account_type must be CHECKING or SAVINGS' })
  public account_type?: AccountType;

  // ── KYC: referências geradas pelo upload multipart ──
  @ApiPropertyOptional({ description: 'URL/caminho do documento (frente)' })
  @IsOptional()
  @IsString()
  @IsUrl({ require_tld: false }, { message: 'front_document_url must be a valid URL or path' })
  @MaxLength(1024)
  public front_document_url?: string;

  @ApiPropertyOptional({ description: 'URL/caminho do documento (verso)' })
  @IsOptional()
  @IsString()
  @IsUrl({ require_tld: false }, { message: 'back_document_url must be a valid URL or path' })
  @MaxLength(1024)
  public back_document_url?: string;
}
