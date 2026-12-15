import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { ProductClientType } from '../entities/product.entity';

export class CreateProductDto {
  @ApiProperty({ maxLength: 20, example: '001' })
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  public code!: string;

  @ApiProperty({ maxLength: 100, example: 'CDC Veículos' })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  public name!: string;

  @ApiProperty({ format: 'uuid', description: 'ID do Fornecedor/Banco originador' })
  @IsUUID()
  @IsNotEmpty()
  public supplier_id!: string;

  @ApiProperty({ format: 'uuid', description: 'ID da Classe do produto' })
  @IsUUID()
  @IsNotEmpty()
  public class_id!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'ID da Subclasse do produto' })
  @IsOptional()
  @IsUUID()
  public subclass_id?: string;

  @ApiPropertyOptional({
    isArray: true,
    enum: ['INDIVIDUAL', 'CORPORATE'],
    example: ['INDIVIDUAL', 'CORPORATE'],
  })
  @IsOptional()
  @IsArray()
  @IsIn(['INDIVIDUAL', 'CORPORATE'], { each: true })
  public client_types?: ProductClientType[];
}

export class UpdateProductDto {
  @ApiPropertyOptional({ maxLength: 20 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(20)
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
  public supplier_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public class_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  public subclass_id?: string | null;

  @ApiPropertyOptional({
    isArray: true,
    enum: ['INDIVIDUAL', 'CORPORATE'],
  })
  @IsOptional()
  @IsArray()
  @IsIn(['INDIVIDUAL', 'CORPORATE'], { each: true })
  public client_types?: ProductClientType[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public is_active?: boolean;
}

export interface ProductClassResponse {
  id: string;
  code: string;
  name: string;
  subclasses: Array<{
    id: string;
    code: string;
    name: string;
  }>;
}

export interface ProductResponse {
  id: string;
  supplier: string | null;
  supplierId: string | null;
  code: string;
  name: string;
  class: string | null;
  classId: string | null;
  subclass: string | null;
  subclassId: string | null;
  clientTypes: ProductClientType[];
  isActive: boolean;
  /** F17: posição do banco na ordem da linha (1 = primeiro); null sem linha. */
  linePriority: number | null;
  createdAt: string;
}

/** F17: ordem de preferência dos bancos de uma linha de produto. */
export interface ProductLineOrderResponse {
  subclassId: string;
  code: string;
  name: string;
  className: string | null;
  products: {
    id: string;
    code: string;
    name: string;
    supplier: string;
    supplierId: string;
    supplierActive: boolean;
    clientTypes: ProductClientType[];
    isActive: boolean;
    linePriority: number | null;
  }[];
}

export class UpdateLineOrderDto {
  @ApiProperty({
    type: [String],
    description: 'Todos os produtos da linha, na nova ordem (o primeiro recebe a proposta antes)',
  })
  @IsArray()
  @IsUUID('all', { each: true })
  public product_ids!: string[];
}
