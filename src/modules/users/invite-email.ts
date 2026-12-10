import type { MailMessage } from '../mail/mail.service';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

/** E-mail do convite (P29): texto simples + HTML sem imagens externas. */
export function buildInviteEmail(params: {
  to: string;
  inviteUrl: string;
  expiresAt: Date;
}): MailMessage {
  const expires: string = dateFormatter.format(params.expiresAt);
  const url: string = escapeHtml(params.inviteUrl);

  return {
    to: params.to,
    subject: 'Convite para o painel Creditamos',
    text: [
      'Olá!',
      '',
      'Você foi convidado para acessar o painel administrativo da Creditamos.',
      'Para criar seu acesso, abra o link abaixo e defina seu nome e sua senha:',
      '',
      params.inviteUrl,
      '',
      `O convite vale até ${expires}. Se você não esperava este convite, ignore este e-mail.`,
    ].join('\n'),
    html: `<!doctype html>
<html lang="pt-BR">
  <body style="margin:0;background:#f5f6fa;font-family:Arial,Helvetica,sans-serif;color:#03082a">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:14px;padding:32px">
          <tr><td style="font-size:20px;font-weight:bold;padding-bottom:16px">Convite para o painel Creditamos</td></tr>
          <tr><td style="font-size:15px;line-height:22px;padding-bottom:24px">
            Você foi convidado para acessar o painel administrativo da Creditamos.
            Para criar seu acesso, defina seu nome e sua senha.
          </td></tr>
          <tr><td style="padding-bottom:24px">
            <a href="${url}" style="display:inline-block;background:#90c64c;color:#03082a;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 24px;border-radius:8px">Criar meu acesso</a>
          </td></tr>
          <tr><td style="font-size:13px;line-height:20px;color:#5b6178">
            O convite vale até ${escapeHtml(expires)}. Se o botão não funcionar, copie este link no navegador:<br>
            <a href="${url}" style="color:#03082a;word-break:break-all">${url}</a>
          </td></tr>
          <tr><td style="font-size:13px;line-height:20px;color:#5b6178;padding-top:16px">
            Se você não esperava este convite, ignore este e-mail.
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`,
  };
}
