import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

const digits = ({ value }: { value: unknown }) => {
  const only = typeof value === 'string' ? value.replace(/\D/g, '') : value;
  return only === '' ? undefined : only;
};

/** "Aprovar como parceiro" no contato (F30). */
export class ApprovePartnerDto {
  @ApiProperty({ description: 'Tipo de parceiro (subclasse da classe Parceiro)' })
  @IsUUID()
  public subclass_id!: string;

  @ApiPropertyOptional({ enum: ['INDIVIDUAL', 'CORPORATE'] })
  @IsOptional()
  @IsIn(['INDIVIDUAL', 'CORPORATE'])
  public person_type?: 'INDIVIDUAL' | 'CORPORATE';

  @ApiPropertyOptional({ description: 'CPF ou CNPJ, se o contato não trouxe ou veio errado' })
  @Transform(digits)
  @IsOptional()
  @Matches(/^(\d{11}|\d{14})$/, { message: 'document must be a CPF or CNPJ' })
  public document_number?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  public name?: string;

  @ApiPropertyOptional({
    description: 'Representante. Sem o campo, usa quem convidou; `null` deixa sem representante.',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  public master_agent_id?: string | null;

  @ApiPropertyOptional({
    description: 'Linhas de produto. Sem o campo, copia as de quem convidou.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  public product_line_ids?: string[];
}
