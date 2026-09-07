import { Controller, Get, Logger } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import type { WhatsappStatusResponse } from '../dto/whatsapp-event.dto';
import { EvolutionManagerService } from '../services/evolution-manager.service';
import { WhatsappStateService } from '../services/whatsapp-state.service';

@AdminAuth()
@Throttle({ default: { limit: 120, ttl: 60000 } })
@Controller('whatsapp/status')
export class WhatsappStatusController {
  private readonly logger: Logger = new Logger(
    WhatsappStatusController.name
  );

  private static readonly QRCODE_TTL_MS: number = 15_000;

  public constructor(
    private readonly whatsappStateService: WhatsappStateService,
    private readonly evolutionManagerService: EvolutionManagerService,
  ) {}

  @Get()
  public async getStatus(): Promise<WhatsappStatusResponse> {
    const state = this.whatsappStateService.getStatus();
    const reallyConnected = await this.evolutionManagerService.isInstanceConnected();

    if (state.connectionStatus !== 'open' && reallyConnected) {
      this.logger.log('Evolution reports connected — syncing state to open');
      this.whatsappStateService.updateConnectionStatus('open');
      return { connectionStatus: 'open', qrcode: null };
    }

    if (state.connectionStatus === 'open' && !reallyConnected) {
      this.logger.warn('In-memory state is "open" but Evolution says disconnected — correcting');
      this.whatsappStateService.updateConnectionStatus('connecting');
    }

    const freshState = this.whatsappStateService.getStatus();

    const shouldFetch =
      freshState.connectionStatus === 'close' || freshState.connectionStatus === 'connecting';
    if (!shouldFetch) {
      return { connectionStatus: freshState.connectionStatus, qrcode: null };
    }

    const hasValidQrcode = this.isValidCode(freshState.qrcode);
    const qrcodeIsStale =
      !hasValidQrcode ||
      this.whatsappStateService.isQrcodeStale(WhatsappStatusController.QRCODE_TTL_MS);

    if (qrcodeIsStale) {
      const fetchedCode = await this.evolutionManagerService.fetchQrcodeCode();
      if (fetchedCode && this.isValidCode(fetchedCode)) {
        this.whatsappStateService.updateQrcode(fetchedCode);
        return { connectionStatus: freshState.connectionStatus, qrcode: fetchedCode };
      }
    }

    return {
      connectionStatus: freshState.connectionStatus,
      qrcode: hasValidQrcode ? freshState.qrcode : null,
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
