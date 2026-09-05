import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError } from 'axios';

interface SendTextPayload {
  number: string;
  text: string;
  delay: number;
}

@Injectable()
export class WhatsappProvider {
  private readonly logger: Logger = new Logger(WhatsappProvider.name);

  public async sendMessage(phone: string, text: string): Promise<void> {
    const url: string = process.env.WHATSAPP_API_URL ?? '';
    const apiToken: string = process.env.WHATSAPP_API_TOKEN ?? '';

    if (!url || !apiToken) {
      this.logger.warn('WHATSAPP_API_URL or WHATSAPP_API_TOKEN is not configured');
      return;
    }

    const payload: SendTextPayload = {
      number: phone,
      text,
      delay: 1000,
    };

    try {
      await axios.post(url, payload, {
        headers: {
          apikey: apiToken,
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
