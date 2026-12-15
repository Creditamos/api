import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsUUID } from 'class-validator';

/** F23: as linhas de produto que o parceiro pode indicar (substitui as atuais). */
export class UpdateProductLinesDto {
  @ApiProperty({ type: [String], description: 'IDs das subclasses de produto' })
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  public product_subclass_ids!: string[];
}
