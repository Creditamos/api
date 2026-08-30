import { Injectable } from '@nestjs/common';

export type ConnectionStatus = 'open' | 'connecting' | 'close';

@Injectable()
export class WhatsappStateService {
  private qrcode: string | null = null;
  private connectionStatus: ConnectionStatus = 'connecting';

  public updateQrcode(code: string): void {
    this.qrcode = code;
  }

  public clearQrcode(): void {
    this.qrcode = null;
  }

  public updateConnectionStatus(status: ConnectionStatus): void {
    this.connectionStatus = status;
    if (status === 'open') {
      this.qrcode = null;
    }
  }

  public getStatus(): { connectionStatus: ConnectionStatus; qrcode: string | null } {
    return {
      connectionStatus: this.connectionStatus,
      qrcode: this.qrcode,
    };
  }
}
