import { Controller, Get, Logger } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { WhatsappStatusResponse } from '../dto/whatsapp-event.dto';
import type { EvolutionManagerService } from '../services/evolution-manager.service';
import type { WhatsappStateService } from '../services/whatsapp-state.service';

@Throttle({ default: { limit: 120, ttl: 60000 } })
@Controller('whatsapp/status')
export class WhatsappStatusController {
  private readonly logger = new Logger(WhatsappStatusController.name);

  public constructor(
    private readonly whatsappStateService: WhatsappStateService,
    private readonly evolutionManagerService: EvolutionManagerService,
  ) {}

  @Get()
  public async getStatus(): Promise<WhatsappStatusResponse> {
    const { connectionStatus, qrcode } = this.whatsappStateService.getStatus();

    if (connectionStatus === 'open') {
      const reallyConnected = await this.evolutionManagerService.isInstanceConnected();
      if (!reallyConnected) {
        this.logger.warn('In-memory state is "open" but Evolution says disconnected — correcting');
        this.whatsappStateService.updateConnectionStatus('connecting');
        return { connectionStatus: 'connecting', qrcode: null };
      }
    }

    const shouldFetch = connectionStatus === 'close' || connectionStatus === 'connecting';
    const hasValidQrcode = this.isValidCode(qrcode);

    if (shouldFetch && !hasValidQrcode) {
      const fetchedCode = await this.evolutionManagerService.fetchQrcodeCode();
      if (fetchedCode) {
        this.whatsappStateService.updateQrcode(fetchedCode);
        return { connectionStatus, qrcode: fetchedCode };
      }
    }

    return {
      connectionStatus,
      qrcode: shouldFetch && hasValidQrcode ? qrcode : null,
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
