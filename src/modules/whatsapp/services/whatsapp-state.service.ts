import { Injectable } from '@nestjs/common';
import type { ConnectedDevice } from './evolution-manager.service';

export type ConnectionStatus = 'open' | 'connecting' | 'close';

/** Validade de cada QR code mostrado no painel (Figma: "O código expira em 0:45"). */
export const QRCODE_VALIDITY_MS: number =
  Number(process.env.WHATSAPP_QRCODE_VALIDITY_SECONDS ?? 45) * 1000;

export interface WhatsappState {
  connectionStatus: ConnectionStatus;
  qrcode: string | null;
  qrcodeUpdatedAt: number | null;
  /** Momento (epoch ms) em que o QR atual deixa de valer. */
  qrcodeExpiresAt: number | null;
  /** Aparelho pareado; só existe com a conexão aberta. */
  device: ConnectedDevice | null;
}

@Injectable()
export class WhatsappStateService {
  private qrcode: string | null = null;
  private connectionStatus: ConnectionStatus = 'connecting';
  private qrcodeUpdatedAt: number | null = null;
  private device: ConnectedDevice | null = null;

  public updateQrcode(code: string): void {
    this.qrcode = code;
    this.qrcodeUpdatedAt = Date.now();
  }

  public clearQrcode(): void {
    this.qrcode = null;
    this.qrcodeUpdatedAt = null;
  }

  public updateConnectionStatus(status: ConnectionStatus): void {
    this.connectionStatus = status;
    if (status === 'open') {
      this.qrcode = null;
      this.qrcodeUpdatedAt = null;
    } else {
      this.device = null;
    }
  }

  public updateDevice(device: ConnectedDevice | null): void {
    this.device = this.connectionStatus === 'open' ? device : null;
  }

  public getStatus(): WhatsappState {
    return {
      connectionStatus: this.connectionStatus,
      qrcode: this.qrcode,
      qrcodeUpdatedAt: this.qrcodeUpdatedAt,
      qrcodeExpiresAt:
        this.qrcodeUpdatedAt === null ? null : this.qrcodeUpdatedAt + QRCODE_VALIDITY_MS,
      device: this.device,
    };
  }

  /** Já houve um QR nesta sessão de pareamento (válido ou vencido). */
  public hasQrcode(): boolean {
    return this.qrcode !== null && this.qrcodeUpdatedAt !== null;
  }

  public isQrcodeExpired(now: number = Date.now()): boolean {
    if (!this.hasQrcode()) return false;
    return now >= (this.qrcodeUpdatedAt as number) + QRCODE_VALIDITY_MS;
  }
}
