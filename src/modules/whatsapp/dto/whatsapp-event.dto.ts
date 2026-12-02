import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsObject, IsOptional, IsString } from 'class-validator';

export class WhatsappEventDto {
  @ApiProperty({ example: 'qrcode.updated' })
  @IsString()
  @IsNotEmpty()
  public event!: string;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  public data?: Record<string, unknown>;

  @ApiPropertyOptional({ example: 'creditamos-bot' })
  @IsOptional()
  @IsString()
  public instance?: string;

  @ApiPropertyOptional({ example: '2026-08-29T15:00:00.000Z' })
  @IsOptional()
  @IsString()
  public date_time?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  public sender?: string;

  @ApiPropertyOptional({ example: 'http://localhost:8080' })
  @IsOptional()
  @IsString()
  public server_url?: string;

  @ApiPropertyOptional({ example: 'http://host.docker.internal:3001/api/whatsapp/events' })
  @IsOptional()
  @IsString()
  public destination?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  public apikey?: string;
}

export interface WhatsappStatusResponse {
  connectionStatus: string;
  /** QR code atual; `null` quando conectado, quando ainda não há código ou quando ele venceu. */
  qrcode: string | null;
  /** ISO 8601: quando o QR atual deixa de valer. */
  qrcodeExpiresAt: string | null;
  /** O último QR venceu: o painel deve pedir "Gerar novo código". */
  qrcodeExpired: boolean;
  /** Número do aparelho conectado, só dígitos com o código do país; `null` se desconectado. */
  phoneNumber: string | null;
  /** Nome do perfil do WhatsApp conectado, quando a Evolution informa. */
  profileName: string | null;
}
