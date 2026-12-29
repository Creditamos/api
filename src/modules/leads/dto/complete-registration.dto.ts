import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { IsValidDocument } from '../../../common/decorators/is-valid-document.decorator';

const digits = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(/\D/g, '') : value;

/**
 * F60: Link 2, enviado como multipart. CPF ou CNPJ, os campos do cadastro
 * completo em `fields` e os documentos, como nos formulários da landing.
 */
export class CompleteRegistrationDto {
  @ApiProperty({ description: 'CPF ou CNPJ (só dígitos)' })
  @Transform(digits)
  @IsValidDocument({ message: 'document must be a valid CPF or CNPJ' })
  public document!: string;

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

  @ApiPropertyOptional({ description: 'Campo escondido contra robôs' })
  @IsOptional()
  @IsString()
  public website?: string;
}
