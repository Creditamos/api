import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** F55: libera o parceiro para indicar um CPF ou CNPJ já cadastrado. */
export class ReleaseIndicationDto {
  @ApiProperty({ description: 'CPF ou CNPJ do cliente já cadastrado' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(18)
  public document!: string;

  @ApiProperty({ description: 'Passa o cliente para a rede do parceiro' })
  @IsBoolean()
  public transfer!: boolean;
}
