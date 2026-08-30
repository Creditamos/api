import {
  IsString,
  IsOptional,
  IsIn,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateClientDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public headquarters_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public master_agent_id?: string;

  @ApiProperty({ maxLength: 50 })
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  public category!: string;

  @ApiPropertyOptional({ maxLength: 50 })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  public subcategory?: string;

  @ApiProperty({ enum: ['INDIVIDUAL', 'CORPORATE'] })
  @IsString()
  @IsIn(['INDIVIDUAL', 'CORPORATE'], {
    message: 'person_type must be INDIVIDUAL or CORPORATE',
  })
  public person_type!: string;

  @ApiProperty({ maxLength: 18 })
  @IsString()
  @MinLength(1)
  @MaxLength(18)
  public document_number!: string;

  @ApiProperty({ maxLength: 255 })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  public name!: string;

  @ApiPropertyOptional({ maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  public phone?: string;
}
