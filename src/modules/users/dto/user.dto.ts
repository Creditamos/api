import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

/** IDs gerados pelo banco são UUID v7 (P42): não restringir à versão 4. */
const ID_MESSAGE = 'Perfil inválido.';

export class CreateUserDto {
  @ApiProperty({ maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  public name!: string;

  @ApiProperty({ example: 'user@creditamos.com' })
  @IsEmail()
  public email!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  public password!: string;

  @ApiPropertyOptional({ type: 'array', items: { type: 'string', format: 'uuid' } })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true, message: ID_MESSAGE })
  public role_ids?: string[];
}

export class UpdateUserDto {
  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  public name?: string;

  @ApiPropertyOptional({ example: 'user@creditamos.com' })
  @IsOptional()
  @IsEmail()
  public email?: string;

  @ApiPropertyOptional({ minLength: 8 })
  @IsOptional()
  @IsString()
  @MinLength(8)
  public password?: string;

  @ApiPropertyOptional({ type: 'array', items: { type: 'string', format: 'uuid' } })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true, message: ID_MESSAGE })
  public role_ids?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public is_active?: boolean;
}
