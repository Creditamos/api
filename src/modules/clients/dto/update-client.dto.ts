import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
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
import type { AccountType } from './create-client.dto';

/** Tira só a formatação do telefone: letras continuam e fazem a validação falhar. */
const phoneFormatting = ({ value }: { value: unknown }): string | unknown =>
  typeof value === 'string' ? value.replace(/[\s().+-]/g, '') : value;

const onlyDigits = ({ value }: { value: unknown }): string | unknown =>
  typeof value === 'string' ? value.replace(/\D/g, '') : value;

export class UpdateClientDto {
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

  @ApiPropertyOptional({ enum: ['INDIVIDUAL', 'CORPORATE'] })
  @IsOptional()
  @IsString()
  @IsIn(['INDIVIDUAL', 'CORPORATE'], {
    message: 'person_type must be INDIVIDUAL or CORPORATE',
  })
  public person_type?: string;

  @ApiPropertyOptional({ description: 'CPF/CNPJ — only digits are persisted', maxLength: 18 })
  @IsOptional()
  @Transform(onlyDigits)
  @IsString()
  @MinLength(11)
  @MaxLength(14)
  @IsValidDocument({ message: 'document_number must be a valid CPF or CNPJ' })
  public document_number?: string;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  public name?: string;

  @ApiPropertyOptional({ maxLength: 20 })
  @IsOptional()
  @Transform(phoneFormatting)
  @IsString()
  // P45: DDD + número (10 ou 11 dígitos), com ou sem o 55 do país; vazio limpa.
  @Matches(/^(\d{10,13})?$/, { message: 'Telefone inválido: informe DDD e número.' })
  public phone?: string;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @ValidateIf((dto: { email?: string }) => dto.email?.trim() !== '')
  @IsEmail({}, { message: 'E-mail inválido.' })
  public email?: string;

  @ApiPropertyOptional({ maxLength: 10 })
  @IsOptional()
  @Transform(onlyDigits)
  @IsString()
  @Matches(/^\d{1,10}$/, { message: 'bank_code must contain only digits' })
  @MaxLength(10)
  public bank_code?: string;

  @ApiPropertyOptional({ maxLength: 10 })
  @IsOptional()
  @Transform(onlyDigits)
  @IsString()
  @Matches(/^\d{1,10}$/, { message: 'agency must contain only digits' })
  @MaxLength(10)
  public agency?: string;

  @ApiPropertyOptional({ maxLength: 20 })
  @IsOptional()
  @Transform(onlyDigits)
  @IsString()
  @Matches(/^\d{1,20}$/, { message: 'account must contain only digits' })
  @MaxLength(20)
  public account?: string;

  @ApiPropertyOptional({ maxLength: 2 })
  @IsOptional()
  @Transform(onlyDigits)
  @IsString()
  @Matches(/^[0-9Xx]{1,2}$/, { message: 'account_digit must be numeric' })
  @MaxLength(2)
  public account_digit?: string;

  @ApiPropertyOptional({ enum: ['CHECKING', 'SAVINGS'] })
  @IsOptional()
  @IsString()
  @IsIn(['CHECKING', 'SAVINGS'], { message: 'account_type must be CHECKING or SAVINGS' })
  public account_type?: AccountType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsUrl({ require_tld: false }, { message: 'front_document_url must be a valid URL or path' })
  @MaxLength(1024)
  public front_document_url?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsUrl({ require_tld: false }, { message: 'back_document_url must be a valid URL or path' })
  @MaxLength(1024)
  public back_document_url?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public is_active?: boolean;
}
