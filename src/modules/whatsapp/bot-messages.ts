export const DOCUMENT_NOT_FOUND_MESSAGE: string =
  'Não encontramos nenhum cliente para o documento enviado. Confira o número e tente novamente, ou digite "0" para recomeçar.';

export const OWNERSHIP_NOT_VERIFIED_LOG_HINT: string =
  'Document owner phone does not match sender phone';

export const PRIVACY_POLICY_URL: string =
  process.env.PRIVACY_POLICY_URL ?? 'https://creditamos.com.br/privacidade';

export const WELCOME_MESSAGE: string =
  'Olá! Aqui é a Creditamos. Envie seu CPF ou CNPJ para consultar seu limite pré-aprovado. ' +
  `Ao continuar, você concorda com o uso dos seus dados conforme nossa política de privacidade: ${PRIVACY_POLICY_URL}`;

export const RATE_LIMIT_MESSAGE: string =
  'Você enviou muitas mensagens em pouco tempo. Tente novamente em um minuto.';
