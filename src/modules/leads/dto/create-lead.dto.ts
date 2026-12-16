import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { IsValidDocument } from '../../../common/decorators/is-valid-document.decorator';
import { LEAD_KINDS, type LeadKind, type LeadPersonType } from '../lead.entity';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToUndefined = ({ value }: { value: unknown }) => {
  const trimmed = typeof value === 'string' ? value.trim() : value;
  return trimmed === '' ? undefined : trimmed;
};
const digits = ({ value }: { value: unknown }) => {
  const only = typeof value === 'string' ? value.replace(/\D/g, '') : value;
  return only === '' ? undefined : only;
};

/**
 * Formulário público da landing, enviado como multipart (texto + documentos).
 * Os campos próprios de cada formulário vão em `fields`, um JSON
 * `[{ name, label, value }]`; os rótulos dos arquivos, em `file_labels`.
 */
export class CreateLeadDto {
  @ApiProperty({ enum: LEAD_KINDS })
  @IsIn(LEAD_KINDS)
  public kind!: LeadKind;

  @ApiProperty({ example: 'Maria da Silva' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  public name!: string;

  @ApiProperty({ example: '11987654321', description: 'WhatsApp (com DDD)' })
  @Transform(digits)
  @Matches(/^\d{10,13}$/, { message: 'phone must be a valid phone' })
  public phone!: string;

  @ApiPropertyOptional({ example: 'maria@exemplo.com' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  public email?: string;

  @ApiPropertyOptional({ enum: ['INDIVIDUAL', 'CORPORATE'] })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsIn(['INDIVIDUAL', 'CORPORATE'])
  public person_type?: LeadPersonType;

  @ApiPropertyOptional({ description: 'CPF ou CNPJ (só dígitos)' })
  @Transform(digits)
  @IsOptional()
  // F37: confere os dígitos verificadores, como o cadastro de clientes.
  @IsValidDocument({ message: 'document must be a valid CPF or CNPJ' })
  public document?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  public message?: string;

  @ApiPropertyOptional({ description: 'JSON: [{ name, label, value }]' })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  public fields?: string;

  @ApiPropertyOptional({ description: 'JSON: { [campoDoArquivo]: rótulo }' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  public file_labels?: string;

  @ApiPropertyOptional({ example: '/vendedores-e-corretores' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  public source?: string;

  /** F30/F31: token do link de convite, quando o cadastro vem da página `/convite/...`. */
  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  public invite?: string;

  /** Armadilha para robôs: campo escondido que pessoas não preenchem. */
  @ApiPropertyOptional({ description: 'Deixe vazio' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  public website?: string;
}
