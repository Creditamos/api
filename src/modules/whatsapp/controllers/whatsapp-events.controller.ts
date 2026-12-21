import { Body, Controller, Logger, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsPublic } from '../../../common/decorators/public.decorator';
import { WebhookSecretGuard } from '../../../common/guards/webhook-secret.guard';
import { MessageQueueService } from '../../queue/services/message-queue.service';
import {
  EvolutionPayloadAdapter,
  type ParsedInboundMessage,
} from '../adapters/evolution-payload.adapter';
import { WhatsappEventDto } from '../dto/whatsapp-event.dto';
import { EvolutionManagerService } from '../services/evolution-manager.service';
import { ConnectionStatus, WhatsappStateService } from '../services/whatsapp-state.service';

@IsPublic()
@UseGuards(WebhookSecretGuard)
@Throttle({ default: { limit: 300, ttl: 60000 } })
@Controller('whatsapp/events')
export class WhatsappEventsController {
  private readonly logger: Logger = new Logger(WhatsappEventsController.name);

  public constructor(
    private readonly whatsappStateService: WhatsappStateService,
    private readonly evolutionManagerService: EvolutionManagerService,
    private readonly evolutionPayloadAdapter: EvolutionPayloadAdapter,
    private readonly messageQueueService: MessageQueueService,
  ) {}

  @Post()
  public async receiveEvent(@Body() payload: WhatsappEventDto): Promise<{ received: boolean }> {
    return this.handleEvent(payload);
  }

  @Post(':event')
  public async receiveSuffixedEvent(
    @Body() payload: WhatsappEventDto,
  ): Promise<{ received: boolean }> {
    return this.handleEvent(payload);
  }

  private async handleEvent(payload: WhatsappEventDto): Promise<{ received: boolean }> {
    const event: string = (payload.event ?? '').toLowerCase().replaceAll('_', '.');

    if (event.includes('messages.upsert') || event.includes('message.upsert')) {
      await this.handleIncomingMessage(payload.data);
    } else if (event.includes('qrcode')) {
      await this.handleQrcodeEvent(payload.data);
    } else if (event.includes('connection')) {
      this.handleConnectionEvent(payload.data);
    } else {
      this.logger.warn(`Received unhandled Evolution event: ${payload.event}`);
    }

    return { received: true };
  }

  private async handleIncomingMessage(data?: Record<string, unknown>): Promise<void> {
    if (!data) {
      this.logger.warn('MESSAGES_UPSERT event received without data');
      return;
    }

    const parsed: ParsedInboundMessage | null = this.evolutionPayloadAdapter.parse(data);

    if (!parsed) {
      this.logger.warn('MESSAGES_UPSERT event received without a parsable message');
      return;
    }

    if (parsed.fromMe) {
      return;
    }

    if (parsed.isGroup) {
      this.logger.log(`Ignoring group message from ${parsed.phone}`);
      return;
    }

    if (!parsed.hasText && !parsed.media) {
      this.logger.log(`Ignoring non-text message from ${parsed.phone}`);
      return;
    }

    await this.messageQueueService.addMessage({
      phone: parsed.phone,
      message: parsed.message,
      externalId: parsed.messageId,
      media: parsed.media,
    });
  }

  private async handleQrcodeEvent(data?: Record<string, unknown>): Promise<void> {
    if (!data) {
      this.logger.warn('QRCODE_UPDATED event received without data');
      return;
    }

    let code: string | null = this.extractQrcodeCode(data.qrcode);

    if (!code) {
      code = await this.evolutionManagerService.fetchQrcodeCode();
    }

    if (code) {
      this.whatsappStateService.updateQrcode(code);
      this.logger.log('QR code received and stored');
    } else {
      this.logger.warn('QRCODE_UPDATED event received without a valid code payload');
    }
  }

  private extractQrcodeCode(qrcode: unknown): string | null {
    let candidate: string | null = null;

    if (typeof qrcode === 'string') {
      candidate = qrcode;
    } else if (qrcode && typeof qrcode === 'object') {
      const value: unknown = (qrcode as Record<string, unknown>).code;
      if (typeof value === 'string') {
        candidate = value;
      }
    }

    if (candidate && !this.isBase64Image(candidate)) {
      return candidate;
    }

    return null;
  }

  private isBase64Image(value: string): boolean {
    return value.startsWith('data:image/') || value.startsWith('iVBOR') || value.length > 1024;
  }

  private handleConnectionEvent(data?: Record<string, unknown>): void {
    if (!data) {
      this.logger.warn('CONNECTION_UPDATE event received without data');
      return;
    }

    const rawState: unknown = data.state ?? (data as Record<string, unknown>).connectionState;

    if (typeof rawState !== 'string') {
      this.logger.warn('CONNECTION_UPDATE event received without a state');
      return;
    }

    const status: ConnectionStatus = this.normalizeStatus(rawState);
    this.whatsappStateService.updateConnectionStatus(status);
    this.logger.log(`Connection status updated to "${status}"`);
  }

  private normalizeStatus(raw: string): ConnectionStatus {
    const value: string = raw.toLowerCase();
    if (value.includes('open')) return 'open';
    if (value.includes('close') || value.includes('disconnect')) return 'close';
    return 'connecting';
  }
}
