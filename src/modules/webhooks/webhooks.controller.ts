import { Body, Controller, HttpException, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsPublic } from '../../common/decorators/public.decorator';
import type { WebhookPayloadDto } from './dto/webhook-payload.dto';
import { WebhookAuthGuard } from './guards/webhook-auth.guard';
import type { WebhooksService } from './webhooks.service';

@IsPublic()
@Throttle({ default: { limit: 10, ttl: 60000 } })
@Controller('webhooks')
export class WebhooksController {
  public constructor(private readonly webhooksService: WebhooksService) {}

  @Post()
  @UseGuards(WebhookAuthGuard)
  public async handleWebhook(@Body() payload: WebhookPayloadDto) {
    try {
      void this.webhooksService.processWebhook(payload);
      return { success: true };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException('Internal server error', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }
}
