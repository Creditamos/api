import {
  BadGatewayException,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Logger,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { Scope } from '../../../common/decorators/scope.decorator';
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
      await this.ensureDevice();
      return this.toResponse();
    }

    if (state.connectionStatus === 'open' && !reallyConnected) {
      this.logger.warn('In-memory state is "open" but Evolution says disconnected — correcting');
      this.whatsappStateService.updateConnectionStatus('connecting');
    }

    if (this.whatsappStateService.getStatus().connectionStatus === 'open') {
      await this.ensureDevice();
      return this.toResponse();
    }

    // Primeiro QR da sessão de pareamento: busca uma vez na Evolution.
    if (!this.whatsappStateService.hasQrcode()) {
      await this.fetchAndStoreQrcode();
    }

    return this.toResponse();
  }

  /**
   * "Gerar novo código": reinicia a sessão de pareamento na Evolution (o `connect`
   * sozinho devolveria o mesmo código) e busca o QR novo, tentando por alguns segundos.
   */
  @Post('qrcode')
  @Scope('whatsapp:manage')
  @HttpCode(200)
  public async regenerateQrcode(): Promise<WhatsappStatusResponse> {
    if (this.whatsappStateService.getStatus().connectionStatus === 'open') {
      return this.toResponse();
    }

    const previous = this.whatsappStateService.getStatus().qrcode;
    await this.evolutionManagerService.restartInstance();
    this.whatsappStateService.clearQrcode();

    for (let attempt = 0; attempt < WhatsappStatusController.REGENERATE_ATTEMPTS; attempt++) {
      const code = await this.evolutionManagerService.fetchQrcodeCode();
      if (code && this.isValidCode(code) && code !== previous) {
        this.whatsappStateService.updateQrcode(code);
        break;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, WhatsappStatusController.REGENERATE_DELAY_MS),
      );
    }

    // Sem código novo ainda: o painel mostra "Gerando código" e o próximo GET (ou o
    // webhook QRCODE_UPDATED) traz o QR.
    return this.toResponse();
  }

  /**
   * "Desconectar": encerra a sessão do aparelho na Evolution. O painel volta ao estado
   * desconectado e o próximo GET começa um pareamento novo, com QR novo.
   */
  @Post('logout')
  @Scope('whatsapp:manage')
  @HttpCode(200)
  public async logout(): Promise<WhatsappStatusResponse> {
    try {
      await this.evolutionManagerService.logoutInstance();
    } catch (error) {
      this.logger.error('Failed to log out Evolution instance', (error as Error).stack);
      throw new BadGatewayException('Não foi possível desconectar o WhatsApp. Tente de novo.');
    }

    this.whatsappStateService.updateConnectionStatus('close');
    this.whatsappStateService.clearQrcode();
    return this.toResponse();
  }

  /** "Enviar mensagem de teste": manda um texto para o próprio número conectado. */
  @Post('test-message')
  @Scope('whatsapp:manage')
  @HttpCode(200)
  public async sendTestMessage(): Promise<{ sent: true; phoneNumber: string }> {
    if (this.whatsappStateService.getStatus().connectionStatus !== 'open') {
      throw new ConflictException('O WhatsApp não está conectado.');
    }
    await this.ensureDevice();
    const phoneNumber = this.whatsappStateService.getStatus().device?.phoneNumber;
    if (!phoneNumber) {
      throw new ConflictException('Não foi possível identificar o número conectado.');
    }

    try {
      await this.evolutionManagerService.sendText(
        phoneNumber,
        WhatsappStatusController.TEST_MESSAGE,
      );
    } catch (error) {
      this.logger.error('Failed to send WhatsApp test message', (error as Error).stack);
      throw new BadGatewayException('A mensagem de teste não foi enviada. Tente de novo.');
    }

    return { sent: true, phoneNumber };
  }

  private static readonly TEST_MESSAGE: string =
    'Mensagem de teste do painel Creditamos: o WhatsApp está conectado e enviando mensagens aos clientes.';

  private static readonly REGENERATE_ATTEMPTS: number = 5;
  private static readonly REGENERATE_DELAY_MS: number = 1000;

  /** Busca o número e o nome do aparelho uma vez por conexão (ficam em memória até desconectar). */
  private async ensureDevice(): Promise<void> {
    if (this.whatsappStateService.getStatus().device?.phoneNumber) return;
    const device = await this.evolutionManagerService.fetchConnectedDevice();
    if (device) this.whatsappStateService.updateDevice(device);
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
      phoneNumber: state.connectionStatus === 'open' ? (state.device?.phoneNumber ?? null) : null,
      profileName: state.connectionStatus === 'open' ? (state.device?.profileName ?? null) : null,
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
