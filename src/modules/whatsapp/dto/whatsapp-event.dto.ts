import { IsString, IsNotEmpty, IsOptional, IsObject } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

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
  qrcode: string | null;
}
