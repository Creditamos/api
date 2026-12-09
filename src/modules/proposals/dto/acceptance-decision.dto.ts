import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class AcceptanceDecisionDto {
  @IsIn(['approve', 'reject'])
  public decision!: 'approve' | 'reject';

  /** Assinatura desenhada na tela, como data URL PNG (obrigatória ao aprovar, salvo reuso). */
  @IsOptional()
  @IsString()
  @MaxLength(720_000)
  @Matches(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/, {
    message: 'A assinatura deve ser uma imagem PNG',
  })
  public signature?: string;

  /** Versão do Termo de Autorização que o cliente leu e aceitou. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  public term_version?: string;

  /** Usa a assinatura que o cliente já salvou num aceite anterior. */
  @IsOptional()
  @IsBoolean()
  public use_saved_signature?: boolean;
}
