import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateClientDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public headquarters_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public master_agent_id?: string;

  @ApiPropertyOptional({ maxLength: 50 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  public category?: string;

  @ApiPropertyOptional({ maxLength: 50 })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  public subcategory?: string;

  @ApiPropertyOptional({ enum: ['INDIVIDUAL', 'CORPORATE'] })
  @IsOptional()
  @IsString()
  @IsIn(['INDIVIDUAL', 'CORPORATE'], {
    message: 'person_type must be INDIVIDUAL or CORPORATE',
  })
  public person_type?: string;

  @ApiPropertyOptional({ maxLength: 18 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(18)
  public document_number?: string;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  public name?: string;

  @ApiPropertyOptional({ maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  public phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public is_active?: boolean;
}
