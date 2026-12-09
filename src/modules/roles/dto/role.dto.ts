import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

/** IDs gerados pelo banco são UUID v7 (P42): não restringir à versão 4. */
const ID_MESSAGE = 'Permissão inválida.';

export class CreateRoleDto {
  @ApiProperty({ maxLength: 50, example: 'SUPPORT' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  public name!: string;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  public description?: string;

  @ApiPropertyOptional({ type: 'array', items: { type: 'string', format: 'uuid' } })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true, message: ID_MESSAGE })
  public scope_ids?: string[];
}

export class UpdateRoleDto {
  @ApiPropertyOptional({ maxLength: 50 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  public name?: string;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  public description?: string;

  @ApiPropertyOptional({ type: 'array', items: { type: 'string', format: 'uuid' } })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true, message: ID_MESSAGE })
  public scope_ids?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public is_active?: boolean;
}
