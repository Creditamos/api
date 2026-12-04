import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { requireEnv } from '../../../common/config/required-env';

interface CreateWebhookPayload {
  url: string;
  byEvents: boolean;
  events: string[];
  headers: Record<string, string>;
}

interface CreateInstancePayload {
  instanceName: string;
  integration: string;
  qrcode: boolean;
  webhook: CreateWebhookPayload;
}

export interface ConnectedDevice {
  /** Só dígitos, com o código do país (ex.: 5511920180783). */
  phoneNumber: string | null;
  profileName: string | null;
}

interface WebhookConfig {
  url: string;
  enabled: boolean;
  byEvents: boolean;
  events: string[];
  headers: Record<string, string>;
}

@Injectable()
export class EvolutionManagerService implements OnModuleInit {
  private readonly logger: Logger = new Logger(EvolutionManagerService.name);

  private static readonly WEBHOOK_EVENTS: string[] = [
    'QRCODE_UPDATED',
    'CONNECTION_UPDATE',
    'MESSAGES_UPSERT',
  ];

  private readonly apiUrl: string = requireEnv('EVOLUTION_API_URL');
  private readonly apiToken: string = requireEnv('EVOLUTION_API_TOKEN');
  private readonly instance: string = process.env.EVOLUTION_INSTANCE ?? 'creditamos-bot';

  private readonly eventsWebhookUrl: string =
    process.env.EVOLUTION_EVENTS_WEBHOOK_URL ?? 'http://localhost:3001/api/whatsapp/events';

  private readonly webhookSecret: string = requireEnv('EVOLUTION_WEBHOOK_SECRET');

  public async onModuleInit(): Promise<void> {
    // Retry logic with 5 attempts to wait for the Evolution API container to boot up
    const maxRetries = 5;
    const delayMs = 3000;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const connected: boolean = await this.isInstanceConnected();
        if (connected) {
          this.logger.log(`Evolution instance "${this.instance}" is already connected`);
        } else {
          await this.ensureInstance();
        }

        await this.ensureWebhookConfigured();
        return; // Success, exit retry loop
      } catch (error) {
        if (error instanceof AxiosError && error.code === 'ECONNREFUSED') {
          if (attempt < maxRetries) {
            this.logger.warn(
              `Evolution API is not ready yet (attempt ${attempt}/${maxRetries}). Retrying in ${delayMs / 1000}s...`,
            );
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue;
          }
        }

        this.logger.error(
          `Failed to initialize Evolution instance "${this.instance}"`,
          (error as Error).stack,
        );
        break; // Stop retrying on other errors
      }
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
      // Evolution fora do ar (sem resposta: ECONNREFUSED, timeout…): trata como
      // desconectado em vez de derrubar o GET /whatsapp/status com 500 a cada polling.
      if (error instanceof AxiosError && !error.response) {
        this.logger.warn(`Evolution API unreachable (${error.code ?? error.message})`);
        return false;
      }
      throw error;
    }
  }

  /**
   * Reinicia a sessão de pareamento da instância. É o que força um QR novo:
   * `/instance/connect` sozinho devolve o mesmo código enquanto ele estiver ativo.
   */
  public async restartInstance(): Promise<boolean> {
    try {
      await axios.post(
        `${this.apiUrl}/instance/restart/${this.instance}`,
        {},
        { headers: this.buildHeaders(), timeout: 10000 },
      );
      return true;
    } catch (error) {
      this.logger.warn('Failed to restart Evolution instance', (error as Error).stack);
      return false;
    }
  }

  /**
   * Dados do aparelho pareado: número (do `ownerJid`, ex.: 5511920180783@s.whatsapp.net)
   * e nome do perfil. `null` quando a Evolution não responde ou a instância não existe.
   */
  public async fetchConnectedDevice(): Promise<ConnectedDevice | null> {
    try {
      const response = await axios.get(`${this.apiUrl}/instance/fetchInstances`, {
        headers: this.buildHeaders(),
        params: { instanceName: this.instance },
        timeout: 10000,
      });
      const list: unknown[] = Array.isArray(response.data) ? response.data : [response.data];
      const item = (list.find(
        (entry) => (entry as Record<string, unknown> | null)?.name === this.instance,
      ) ?? list[0]) as Record<string, unknown> | undefined;
      const ownerJid: unknown = item?.ownerJid;
      const phoneNumber: string | null =
        typeof ownerJid === 'string'
          ? ownerJid.split('@')[0].split(':')[0].replace(/\D/g, '') || null
          : null;
      const profileName: unknown = item?.profileName;

      return {
        phoneNumber,
        profileName:
          typeof profileName === 'string' && profileName.trim() ? profileName.trim() : null,
      };
    } catch (error) {
      this.logger.warn(
        'Failed to fetch connected device from Evolution API',
        (error as Error).stack,
      );
      return null;
    }
  }

  /** Encerra a sessão do aparelho pareado. O próximo pareamento começa com um QR novo. */
  public async logoutInstance(): Promise<void> {
    try {
      await axios.delete(`${this.apiUrl}/instance/logout/${this.instance}`, {
        headers: this.buildHeaders(),
        timeout: 10000,
      });
    } catch (error) {
      // 400 "instance is not connected": a sessão já não existe, então o resultado é o mesmo.
      if (error instanceof AxiosError && error.response?.status === 400) {
        this.logger.warn(`Evolution instance "${this.instance}" was already logged out`);
        return;
      }
      throw error;
    }
  }

  /** Envia um texto pela instância. Lança o erro da Evolution para quem chamou tratar. */
  public async sendText(number: string, text: string): Promise<void> {
    await axios.post(
      `${this.apiUrl}/message/sendText/${this.instance}`,
      { number, text },
      { headers: this.buildHeaders(), timeout: 15000 },
    );
  }

  public async fetchQrcodeCode(): Promise<string | null> {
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
      webhook: this.buildWebhookConfig(),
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

  public async ensureWebhookConfigured(): Promise<void> {
    const url: string = `${this.apiUrl}/webhook/find/${this.instance}`;

    try {
      const response = await axios.get(url, {
        headers: this.buildHeaders(),
        timeout: 10000,
      });

      const data: Record<string, unknown> = (response.data ?? {}) as Record<string, unknown>;
      const headers = (data.headers ?? {}) as Record<string, unknown>;
      const registeredEvents: unknown[] = Array.isArray(data.events) ? data.events : [];
      const isConfigured =
        data.url === this.eventsWebhookUrl &&
        data.enabled !== false &&
        data.webhookByEvents !== false &&
        headers['x-webhook-secret'] === this.webhookSecret &&
        EvolutionManagerService.WEBHOOK_EVENTS.every((event) => registeredEvents.includes(event));

      if (isConfigured) {
        this.logger.log(`Evolution webhook for "${this.instance}" is correctly configured`);
        return;
      }

      this.logger.warn(`Evolution webhook for "${this.instance}" is misconfigured — updating`);
      await this.setWebhook();
    } catch (error) {
      if (error instanceof AxiosError && error.response?.status === 404) {
        this.logger.warn(`No webhook registered for "${this.instance}" — creating`);
        await this.setWebhook();
        return;
      }
      throw error;
    }
  }

  private buildWebhookConfig(): WebhookConfig {
    return {
      url: this.eventsWebhookUrl,
      enabled: true,
      byEvents: true,
      events: EvolutionManagerService.WEBHOOK_EVENTS,
      headers: {
        'x-webhook-secret': this.webhookSecret,
      },
    };
  }

  private async setWebhook(): Promise<void> {
    const url: string = `${this.apiUrl}/webhook/set/${this.instance}`;
    const payload: { webhook: WebhookConfig } = { webhook: this.buildWebhookConfig() };

    await axios.post(url, payload, {
      headers: this.buildHeaders(),
      timeout: 10000,
    });
    this.logger.log(`Evolution webhook for "${this.instance}" updated`);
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
