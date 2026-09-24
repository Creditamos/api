import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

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
}
