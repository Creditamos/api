import { Controller, Post, Body, UseGuards, HttpException, HttpStatus } from '@nestjs/common';
import { WebhooksService } from './webhooks.service';
import { WebhookPayloadDto } from './dto/webhook-payload.dto';
import { WebhookAuthGuard } from './guards/webhook-auth.guard';

@Controller('webhooks')
export class WebhooksController {
  public constructor(private readonly webhooksService: WebhooksService) {}

  @Post()
  @UseGuards(WebhookAuthGuard)
  async handleWebhook(@Body() payload: WebhookPayloadDto) {
    try {
      void this.webhooksService.processWebhook(payload);
      return { success: true };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        'Internal server error',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
