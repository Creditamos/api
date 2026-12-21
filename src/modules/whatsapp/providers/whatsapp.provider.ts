import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { requireEnv } from '../../../common/config/required-env';

interface SendTextPayload {
  number: string;
  text: string;
  delay: number;
}

/** F52: arquivo baixado do WhatsApp. */
export interface DownloadedMedia {
  buffer: Buffer;
  fileName?: string;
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

  /** Não lança: devolve false se a mensagem não saiu. */
  public async sendMessage(phone: string, text: string): Promise<boolean> {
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
      return true;
    } catch (error) {
      this.logger.error(`Failed to send WhatsApp message to ${phone}`, (error as Error).stack);
      if (error instanceof AxiosError) {
        this.logger.error(
          `WhatsApp API responded with status ${error.response?.status}: ${JSON.stringify(
            error.response?.data ?? error.message,
          )}`,
        );
      }
      return false;
    }
  }

  /** F52: baixa a foto ou o arquivo de uma mensagem recebida. Lança se a Evolution falhar. */
  public async downloadMedia(raw: Record<string, unknown>): Promise<DownloadedMedia> {
    const response = await axios.post(
      this.endpoint('/chat/getBase64FromMediaMessage/'),
      { message: raw, convertToMp4: false },
      { headers: this.headers(), timeout: 30000 },
    );
    const base64: unknown = response.data?.base64;
    if (typeof base64 !== 'string' || base64.length === 0) {
      throw new Error('Evolution não devolveu o arquivo da mensagem');
    }
    const fileName: unknown = response.data?.fileName;
    return {
      buffer: Buffer.from(base64, 'base64'),
      fileName: typeof fileName === 'string' ? fileName : undefined,
    };
  }

  /** F52: envia uma foto ou um PDF. Lança o erro para quem chamou avisar por texto. */
  public async sendMedia(
    phone: string,
    file: { bytes: Uint8Array; mimeType: string; fileName: string; caption?: string },
  ): Promise<void> {
    await axios.post(
      this.endpoint('/message/sendMedia/'),
      {
        number: this.toEvolutionNumber(phone),
        mediatype: file.mimeType === 'application/pdf' ? 'document' : 'image',
        mimetype: file.mimeType,
        media: Buffer.from(file.bytes).toString('base64'),
        fileName: file.fileName,
        caption: file.caption,
      },
      { headers: this.headers(), timeout: 30000, maxBodyLength: Number.POSITIVE_INFINITY },
    );
  }

  /** WHATSAPP_API_URL aponta para `/message/sendText/<instância>`; os outros endpoints são irmãos. */
  private endpoint(path: string): string {
    return this.apiUrl.replace('/message/sendText/', path);
  }

  private headers(): Record<string, string> {
    return { apikey: this.apiToken, 'Content-Type': 'application/json' };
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
