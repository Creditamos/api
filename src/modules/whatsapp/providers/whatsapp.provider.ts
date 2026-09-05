import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { requireEnv } from '../../../common/config/required-env';

interface SendTextPayload {
  number: string;
  text: string;
  delay: number;
}

@Injectable()
export class WhatsappProvider {
  private readonly logger: Logger = new Logger(WhatsappProvider.name);
  private readonly apiUrl: string;
  private readonly apiToken: string;

  public constructor() {
    this.apiUrl = requireEnv('WHATSAPP_API_URL');
    this.apiToken = requireEnv('WHATSAPP_API_TOKEN');
  }

  public async sendMessage(phone: string, text: string): Promise<void> {
    const payload: SendTextPayload = {
      number: phone,
      text,
      delay: 1000,
    };

    try {
      await axios.post(this.apiUrl, payload, {
        headers: {
          apikey: this.apiToken,
          'Content-Type': 'application/json',
        },
        timeout: 10000,
      });
    } catch (error) {
      this.logger.error(`Failed to send WhatsApp message to ${phone}`, (error as Error).stack);
      if (error instanceof AxiosError) {
        this.logger.error(
          `WhatsApp API responded with status ${error.response?.status}: ${error.response?.data}`,
        );
      }
    }
  }
}
