import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateSupplierDto {
  @ApiProperty({ maxLength: 20, example: '033' })
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  @Matches(/^\d{1,20}$/, { message: 'Código do banco: use só números (ex.: 341).' })
  public code!: string;

  @ApiProperty({ maxLength: 100, example: 'Banco Santander' })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  public name!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public class_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public subclass_id?: string;
}

export class UpdateSupplierDto {
  @ApiPropertyOptional({ maxLength: 20 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  @Matches(/^\d{1,20}$/, { message: 'Código do banco: use só números (ex.: 341).' })
  public code?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  public name?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public class_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public subclass_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public is_active?: boolean;
}
