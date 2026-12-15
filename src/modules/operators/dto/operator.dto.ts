import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ALL_AREA_CODES } from '../../../common/utils/area-codes';

export class CreateOperatorDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  public supplier_id!: string;

  @ApiProperty({ maxLength: 20, example: 'OP-006' })
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  public code!: string;

  @ApiProperty({ maxLength: 255, example: 'João Pereira' })
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  public full_name!: string;

  @ApiProperty({ maxLength: 11, example: '39053344705' })
  @IsString()
  @Matches(/^\d{11}$/, { message: 'cpf deve conter apenas 11 dígitos' })
  public cpf!: string;

  @ApiPropertyOptional({ maxLength: 20, example: '11999990000' })
  @IsOptional()
  @IsString()
  @Matches(/^\+?\d[\d\s()-]{9,19}$/, { message: 'phone inválido' })
  public phone?: string;

  @ApiPropertyOptional({ maxLength: 255, example: 'joao.pereira@creditamos.com.br' })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  public email?: string;

  @ApiPropertyOptional({ maxLength: 20, example: '11.222.333-4' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  public rg?: string;

  @ApiPropertyOptional({ example: '1985-02-17' })
  @IsOptional()
  @IsDateString()
  public birth_date?: string;

  @ApiPropertyOptional({ maxLength: 80, example: 'Norte Fluminense' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  public region?: string;

  /** F05: produtos do banco do operador que ele atende. */
  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  public product_ids?: string[];

  /** F06: DDDs que o operador atende. */
  @ApiPropertyOptional({ type: [String], example: ['11', '19'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ALL_AREA_CODES.length)
  @ArrayUnique()
  @IsIn(ALL_AREA_CODES, { each: true, message: 'DDD inexistente' })
  public area_codes?: string[];

  /** D01: operador padrão do banco (só um por banco). */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public is_default?: boolean;
}

export class UpdateOperatorDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public supplier_id?: string;

  @ApiPropertyOptional({ maxLength: 20 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  public code?: string;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  public full_name?: string;

  @ApiPropertyOptional({ maxLength: 11 })
  @IsOptional()
  @Matches(/^\d{11}$/, { message: 'cpf deve conter apenas 11 dígitos' })
  public cpf?: string;

  @ApiPropertyOptional({ maxLength: 20 })
  @IsOptional()
  @Matches(/^\+?\d[\d\s()-]{9,19}$/, { message: 'phone inválido' })
  public phone?: string;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  public email?: string;

  @ApiPropertyOptional({ maxLength: 20 })
  @IsOptional()
  @IsString()
  @Length(0, 20)
  public rg?: string;

  @ApiPropertyOptional({ example: '1985-02-17' })
  @IsOptional()
  @IsDateString()
  public birth_date?: string;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @Length(0, 80)
  public region?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public is_active?: boolean;
  /** F05: produtos do banco do operador que ele atende. */
  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  public product_ids?: string[];

  /** F06: DDDs que o operador atende. */
  @ApiPropertyOptional({ type: [String], example: ['11', '19'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ALL_AREA_CODES.length)
  @ArrayUnique()
  @IsIn(ALL_AREA_CODES, { each: true, message: 'DDD inexistente' })
  public area_codes?: string[];

  /** D01: operador padrão do banco (só um por banco). */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public is_default?: boolean;
}
