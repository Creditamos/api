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
  private readonly logger: Logger = new Logger(
    WhatsappProvider.name
  );
  
  private readonly apiUrl: string;
  private readonly apiToken: string;

  public constructor() {
    this.apiUrl = requireEnv('WHATSAPP_API_URL');
    this.apiToken = requireEnv('WHATSAPP_API_TOKEN');
  }

  public async sendMessage(
    phone: string, text: string
  ): Promise<void> {
    const payload: SendTextPayload = {
      number: this.toEvolutionNumber(phone),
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
          `WhatsApp API responded with status ${error.response?.status}: ${JSON.stringify(
            error.response?.data ?? error.message,
          )}`,
        );
      }
    }
  }

  /**
   * Evolution's sendText endpoint requires the number in E.164-style
   * international format without the leading '+'. Internal phone numbers are
   * stored in canonical (country-code-less) form, so the Brazilian code is
   * prepended when missing.
   */
  private toEvolutionNumber(phone: string): string {
    const digits: string = phone.replace(/\D/g, '');
    if (!digits.startsWith('55') && (digits.length === 10 || digits.length === 11)) {
      return `55${digits}`;
    }
    return digits;
  }
}
