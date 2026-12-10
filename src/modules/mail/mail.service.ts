import { Injectable, Logger } from '@nestjs/common';
import type { Transporter } from 'nodemailer';
import * as nodemailer from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Envio de e-mail por SMTP (P29). Funciona com qualquer provedor que ofereça
 * SMTP (Locaweb, Google Workspace, SES, Resend, Brevo…).
 *
 * Sem `SMTP_HOST` o envio fica desligado: `send` devolve `false` e quem chamou
 * decide o que fazer (o convite, por exemplo, mostra o link para copiar).
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null | undefined;

  public isConfigured(): boolean {
    return Boolean(process.env.SMTP_HOST?.trim());
  }

  /** `true` se o servidor SMTP aceitou a mensagem. */
  public async send(message: MailMessage): Promise<boolean> {
    const transporter = this.getTransporter();
    if (!transporter) {
      this.logger.warn('mail_skipped reason=smtp_not_configured');
      return false;
    }
    try {
      await transporter.sendMail({
        from: process.env.MAIL_FROM?.trim() || process.env.SMTP_USER,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
      return true;
    } catch (error) {
      // Não loga o destinatário nem o corpo: só o motivo da falha.
      this.logger.error(`mail_failed reason=${error instanceof Error ? error.message : 'unknown'}`);
      return false;
    }
  }

  private getTransporter(): Transporter | null {
    if (this.transporter !== undefined) return this.transporter;
    if (!this.isConfigured()) {
      this.transporter = null;
      return null;
    }
    const port: number = Number(process.env.SMTP_PORT || 587);
    const user: string | undefined = process.env.SMTP_USER?.trim() || undefined;
    this.transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST?.trim(),
      port,
      // 465 = TLS direto; 587/25 = STARTTLS.
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
      ...(user ? { auth: { user, pass: process.env.SMTP_PASS ?? '' } } : {}),
    });
    return this.transporter;
  }
}
