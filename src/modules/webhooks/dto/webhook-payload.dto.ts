import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class WebhookPayloadDto {
  @ApiProperty({ maxLength: 20, example: '5511999990000' })
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  public phone!: string;

  @ApiProperty({ maxLength: 500, example: '123.456.789-09' })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  public message!: string;
}

export interface WebhookResponse {
  message: string;
  data?: unknown;
}
