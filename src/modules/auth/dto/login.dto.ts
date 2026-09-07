import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class LoginDto {
  @IsEmail({}, { message: 'Email inválido.' })
  public email!: string;

  @IsString({ message: 'Senha inválida.' })
  @IsNotEmpty({ message: 'Senha inválida.' })
  public password!: string;
}
