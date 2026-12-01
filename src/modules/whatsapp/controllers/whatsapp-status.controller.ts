import { Controller, Get, HttpCode, Logger, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import type { WhatsappStatusResponse } from '../dto/whatsapp-event.dto';
import { EvolutionManagerService } from '../services/evolution-manager.service';
import { WhatsappStateService } from '../services/whatsapp-state.service';

@AdminAuth()
@Throttle({ default: { limit: 120, ttl: 60000 } })
@Controller('whatsapp/status')
export class WhatsappStatusController {
  private readonly logger: Logger = new Logger(WhatsappStatusController.name);

  public constructor(
    private readonly whatsappStateService: WhatsappStateService,
    private readonly evolutionManagerService: EvolutionManagerService,
  ) {}

  /**
   * Status da conexão e o QR code atual com a sua validade (`qrcodeExpiresAt`).
   * Um QR válido não é trocado por aqui: depois de vencido, só volta com
   * POST /whatsapp/status/qrcode ("Gerar novo código") ou com um QRCODE_UPDATED
   * enviado pela própria Evolution API.
   */
  @Get()
  public async getStatus(): Promise<WhatsappStatusResponse> {
    const state = this.whatsappStateService.getStatus();
    const reallyConnected = await this.evolutionManagerService.isInstanceConnected();

    if (state.connectionStatus !== 'open' && reallyConnected) {
      this.logger.log('Evolution reports connected — syncing state to open');
      this.whatsappStateService.updateConnectionStatus('open');
      return this.toResponse();
    }

    if (state.connectionStatus === 'open' && !reallyConnected) {
      this.logger.warn('In-memory state is "open" but Evolution says disconnected — correcting');
      this.whatsappStateService.updateConnectionStatus('connecting');
    }

    if (this.whatsappStateService.getStatus().connectionStatus === 'open') {
      return this.toResponse();
    }

    // Primeiro QR da sessão de pareamento: busca uma vez na Evolution.
    if (!this.whatsappStateService.hasQrcode()) {
      await this.fetchAndStoreQrcode();
    }

    return this.toResponse();
  }

  /** "Gerar novo código": pede um QR novo à Evolution e reinicia a validade. */
  @Post('qrcode')
  @HttpCode(200)
  public async regenerateQrcode(): Promise<WhatsappStatusResponse> {
    if (this.whatsappStateService.getStatus().connectionStatus !== 'open') {
      await this.fetchAndStoreQrcode();
    }
    return this.toResponse();
  }

  private async fetchAndStoreQrcode(): Promise<void> {
    const code = await this.evolutionManagerService.fetchQrcodeCode();
    if (code && this.isValidCode(code)) {
      this.whatsappStateService.updateQrcode(code);
    }
  }

  private toResponse(): WhatsappStatusResponse {
    const state = this.whatsappStateService.getStatus();
    const expired = this.whatsappStateService.isQrcodeExpired();
    const validCode = this.isValidCode(state.qrcode) ? state.qrcode : null;

    return {
      connectionStatus: state.connectionStatus,
      qrcode: state.connectionStatus === 'open' || expired ? null : validCode,
      qrcodeExpiresAt:
        state.connectionStatus === 'open' || state.qrcodeExpiresAt === null
          ? null
          : new Date(state.qrcodeExpiresAt).toISOString(),
      qrcodeExpired: state.connectionStatus !== 'open' && expired,
    };
  }

  private isValidCode(value: string | null): value is string {
    return (
      value !== null &&
      value.length > 0 &&
      value.length <= 1024 &&
      !value.startsWith('data:image/') &&
      !value.startsWith('iVBOR')
    );
  }
}
