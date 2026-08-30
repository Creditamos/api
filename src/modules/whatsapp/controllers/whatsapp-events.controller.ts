import { Controller, Post, Body, Logger } from '@nestjs/common';
import { WhatsappEventDto } from '../dto/whatsapp-event.dto';
import { WhatsappStateService, ConnectionStatus } from '../services/whatsapp-state.service';
import { EvolutionManagerService } from '../services/evolution-manager.service';

@Controller('whatsapp/events')
export class WhatsappEventsController {
  private readonly logger: Logger = new Logger(WhatsappEventsController.name);

  public constructor(
    private readonly whatsappStateService: WhatsappStateService,
    private readonly evolutionManagerService: EvolutionManagerService,
  ) {}

  @Post()
  public async receiveEvent(@Body() payload: WhatsappEventDto): Promise<{ received: boolean }> {
    const event: string = (payload.event ?? '').toLowerCase();

    if (event.includes('qrcode')) {
      await this.handleQrcodeEvent(payload.data);
    } else if (event.includes('connection')) {
      this.handleConnectionEvent(payload.data);
    } else {
      this.logger.warn(`Received unhandled Evolution event: ${payload.event}`);
    }

    return { received: true };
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
    return (
      value.startsWith('data:image/') ||
      value.startsWith('iVBOR') ||
      value.length > 1024
    );
  }

  private handleConnectionEvent(data?: Record<string, unknown>): void {
    if (!data) {
      this.logger.warn('CONNECTION_UPDATE event received without data');
      return;
    }

    const rawState: unknown =
      data.state ?? (data as Record<string, unknown>).connectionState;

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
