import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import axios, { AxiosError } from 'axios';

interface CreateInstancePayload {
  instanceName: string;
  integration: string;
  qrcode: boolean;
  webhook: {
    url: string;
    byEvents: boolean;
    events: string[];
  };
}

@Injectable()
export class EvolutionManagerService implements OnModuleInit {
  private readonly logger: Logger = new Logger(EvolutionManagerService.name);

  private readonly apiUrl: string = process.env.EVOLUTION_API_URL ?? '';
  private readonly apiToken: string = process.env.EVOLUTION_API_TOKEN ?? '';
  private readonly instance: string = process.env.EVOLUTION_INSTANCE ?? 'creditamos-bot';
  private readonly eventsWebhookUrl: string =
    process.env.EVOLUTION_EVENTS_WEBHOOK_URL ?? 'http://localhost:3001/api/whatsapp/events';

  public async onModuleInit(): Promise<void> {
    if (!this.apiUrl || !this.apiToken) {
      this.logger.warn('EVOLUTION_API_URL or EVOLUTION_API_TOKEN is not configured');
      return;
    }

    try {
      const connected: boolean = await this.isInstanceConnected();
      if (connected) {
        this.logger.log(`Evolution instance "${this.instance}" is already connected`);
        return;
      }

      await this.ensureInstance();
    } catch (error) {
      this.logger.error(
        `Failed to initialize Evolution instance "${this.instance}"`,
        (error as Error).stack,
      );
    }
  }

  public async isInstanceConnected(): Promise<boolean> {
    const url: string = `${this.apiUrl}/instance/connectionState/${this.instance}`;

    try {
      const response = await axios.get(url, {
        headers: this.buildHeaders(),
        timeout: 10000,
      });

      const state: string | undefined = response.data?.instance?.state ?? response.data?.state;

      if (state === 'open') {
        return true;
      }

      this.logger.log(`Evolution instance "${this.instance}" is not connected (state: ${state})`);
      return false;
    } catch (error) {
      if (error instanceof AxiosError && error.response?.status === 404) {
        this.logger.log(`Evolution instance "${this.instance}" does not exist yet`);
        return false;
      }
      throw error;
    }
  }

  public async fetchQrcodeCode(): Promise<string | null> {
    if (!this.apiUrl || !this.apiToken) {
      return null;
    }

    try {
      const url: string = `${this.apiUrl}/instance/connect/${this.instance}`;
      const response = await axios.get(url, {
        headers: this.buildHeaders(),
        timeout: 10000,
      });

      const code: unknown = response.data?.code ?? response.data?.qrcode?.code;
      if (typeof code === 'string' && code.length > 0) {
        return code;
      }

      this.logger.warn('Evolution connect endpoint returned no QR code value');
      return null;
    } catch (error) {
      this.logger.warn('Failed to fetch QR code from Evolution API', (error as Error).stack);
      return null;
    }
  }

  private async ensureInstance(): Promise<void> {
    const url: string = `${this.apiUrl}/instance/create`;
    const payload: CreateInstancePayload = {
      instanceName: this.instance,
      integration: 'WHATSAPP-BAILEYS',
      qrcode: true,
      webhook: {
        url: this.eventsWebhookUrl,
        byEvents: true,
        events: ['qrcode.updated', 'connection.update', 'messages.upsert'],
      },
    };

    try {
      await axios.post(url, payload, {
        headers: this.buildHeaders(),
        timeout: 10000,
      });
      this.logger.log(`Evolution instance "${this.instance}" created with webhook enabled`);
    } catch (error) {
      if (error instanceof AxiosError && this.isAlreadyExists(error)) {
        this.logger.warn(
          `Evolution instance "${this.instance}" already exists, proceeding with state check`,
        );
        return;
      }
      throw error;
    }
  }

  private isAlreadyExists(error: AxiosError): boolean {
    const status: number | undefined = error.response?.status;
    if (status === 403 || status === 400) {
      return true;
    }

    const message: string = `${error.response?.data ?? ''} ${error.message}`.toLowerCase();
    return (
      message.includes('already in use') ||
      message.includes('already exists') ||
      message.includes('name is already') ||
      message.includes('exist')
    );
  }

  private buildHeaders(): Record<string, string> {
    return {
      apikey: this.apiToken,
      'Content-Type': 'application/json',
    };
  }
}
