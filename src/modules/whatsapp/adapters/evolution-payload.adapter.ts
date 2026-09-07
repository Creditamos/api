import { Injectable } from '@nestjs/common';

export interface ParsedInboundMessage {
  phone: string;
  message: string;
  messageId?: string;
  isGroup: boolean;
  fromMe: boolean;
  hasText: boolean;
}

interface EvolutionMessageBody {
  conversation?: string;
  extendedTextMessage?: { text?: string };
  imageMessage?: { caption?: string };
  videoMessage?: { caption?: string };
  audioMessage?: unknown;
  buttonMessage?: { content?: string };
  templateButtonReplyMessage?: { selectedDisplayText?: string };
}

interface EvolutionMessage {
  key?: {
    remoteJid?: string;
    fromMe?: boolean;
    id?: string;
  };
  message?: EvolutionMessageBody;
  pushName?: string;
}

interface EvolutionData {
  messages?: EvolutionMessage[];
  key?: EvolutionMessage['key'];
  message?: EvolutionMessageBody;
}

const GROUP_SUFFIX: string = '@g.us';
const CHAT_SUFFIX: string = '@s.whatsapp.net';

@Injectable()
export class EvolutionPayloadAdapter {
  public parse(payload: EvolutionData): ParsedInboundMessage | null {
    const message: EvolutionMessage | undefined = this.extractMessage(payload);

    if (!message) {
      return null;
    }

    const remoteJid: string | undefined = message.key?.remoteJid;

    if (!remoteJid) {
      return null;
    }

    const isGroup: boolean = remoteJid.endsWith(GROUP_SUFFIX);
    const fromMe: boolean = message.key?.fromMe ?? false;
    const phone: string = this.extractPhone(remoteJid);
    const text: string = this.extractText(message.message) ?? '';
    const messageId: string | undefined = message.key?.id;

    return {
      phone,
      message: this.cleanText(text),
      messageId,
      isGroup,
      fromMe,
      hasText: text.trim().length > 0,
    };
  }

  /**
   * Normalizes the raw WhatsApp text before it reaches the flow service:
   * unicode NFKC folding (full-width digits, non-breaking spaces), zero-width
   * character removal and whitespace collapsing. Emoji and formatting remnants
   * that Evolution injects into captions/buttons are also stripped.
   */
  private cleanText(text: string): string {
    return text
      .normalize('NFKC')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private extractMessage(payload: EvolutionData): EvolutionMessage | undefined {
    if (Array.isArray(payload.messages) && payload.messages.length > 0) {
      return payload.messages[0];
    }

    if (payload.key && payload.message) {
      return { key: payload.key, message: payload.message };
    }

    return undefined;
  }

  private extractPhone(remoteJid: string): string {
    const raw: string = remoteJid.endsWith(GROUP_SUFFIX)
      ? remoteJid.slice(0, -GROUP_SUFFIX.length)
      : remoteJid.slice(0, -CHAT_SUFFIX.length);

    return raw.replace(/\D/g, '');
  }

  private extractText(message?: EvolutionMessageBody): string | undefined {
    if (!message) {
      return undefined;
    }

    if (typeof message.conversation === 'string' && message.conversation.length > 0) {
      return message.conversation;
    }

    if (typeof message.extendedTextMessage?.text === 'string') {
      return message.extendedTextMessage.text;
    }

    if (typeof message.imageMessage?.caption === 'string') {
      return message.imageMessage.caption;
    }

    if (typeof message.videoMessage?.caption === 'string') {
      return message.videoMessage.caption;
    }

    if (typeof message.buttonMessage?.content === 'string') {
      return message.buttonMessage.content;
    }

    if (typeof message.templateButtonReplyMessage?.selectedDisplayText === 'string') {
      return message.templateButtonReplyMessage.selectedDisplayText;
    }

    return undefined;
  }
}
