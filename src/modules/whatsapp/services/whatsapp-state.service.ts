import { Injectable } from '@nestjs/common';

export type ConnectionStatus = 'open' | 'connecting' | 'close';

export interface WhatsappState {
  connectionStatus: ConnectionStatus;
  qrcode: string | null;
  qrcodeUpdatedAt: number | null;
}

@Injectable()
export class WhatsappStateService {
  private qrcode: string | null = null;
  private connectionStatus: ConnectionStatus = 'connecting';
  private qrcodeUpdatedAt: number | null = null;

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
    }
  }

  public getStatus(): WhatsappState {
    return {
      connectionStatus: this.connectionStatus,
      qrcode: this.qrcode,
      qrcodeUpdatedAt: this.qrcodeUpdatedAt,
    };
  }

  public isQrcodeStale(ttlMs: number): boolean {
    if (!this.qrcode || this.qrcodeUpdatedAt === null) {
      return true;
    }
    return Date.now() - this.qrcodeUpdatedAt > ttlMs;
  }
}
