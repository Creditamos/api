import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type { ClientPersonType } from '../entities/client-class.entity';

export class CreateClassificationDto {
  @ApiProperty({ maxLength: 20, example: '1.1' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  public code!: string;

  @ApiProperty({ maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  public name!: string;

  @ApiPropertyOptional({
    type: 'array',
    items: { type: 'string', enum: ['INDIVIDUAL', 'CORPORATE'] },
  })
  @IsOptional()
  @IsArray()
  @IsIn(['INDIVIDUAL', 'CORPORATE'], { each: true })
  public allowed_person_types?: ClientPersonType[];
}

export class UpdateClassificationDto {
  @ApiPropertyOptional({ maxLength: 20 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  public code?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  public name?: string;

  @ApiPropertyOptional({
    type: 'array',
    items: { type: 'string', enum: ['INDIVIDUAL', 'CORPORATE'] },
  })
  @IsOptional()
  @IsArray()
  @IsIn(['INDIVIDUAL', 'CORPORATE'], { each: true })
  public allowed_person_types?: ClientPersonType[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public is_active?: boolean;
}
