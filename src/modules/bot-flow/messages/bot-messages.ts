export const PRIVACY_POLICY_URL: string =
  process.env.PRIVACY_POLICY_URL ?? 'https://creditamos.com.br/privacidade';

export const WELCOME_MESSAGE: string =
  'Canal exclusivo para Parceiros Autorizados. Envie seu CPF ou CNPJ para se identificar ' +
  'e começar a indicar clientes. ' +
  `Ao continuar, você concorda com o uso dos seus dados conforme nossa política de privacidade: ${PRIVACY_POLICY_URL}`;

export const INVALID_DOCUMENT_MESSAGE: string =
  'O documento enviado é inválido. Envie um CPF ou CNPJ válido, ou digite "0" para recomeçar.';

export const DOCUMENT_NOT_FOUND_MESSAGE: string =
  'Não encontramos nenhum cliente para o documento enviado. Confira o número e tente novamente, ou digite "0" para recomeçar.';

export const PARTNER_NOT_FOUND_MESSAGE: string =
  'Não encontramos seu cadastro como Parceiro Autorizado para o documento enviado. ' +
  'Fale com nosso time em creditamos.com.br/parceiros para se tornar um parceiro, ' +
  'ou digite "0" para recomeçar.';

export const NOT_A_PARTNER_MESSAGE: string =
  'O documento informado pertence a um cliente que não é Parceiro Autorizado. ' +
  'Este canal é exclusivo para parceiros. Fale com nosso time em creditamos.com.br/parceiros ' +
  'para se tornar um parceiro.';

export const INVALID_SESSION_MESSAGE: string =
  'Sua sessão expirou ou está inválida. Envie seu CPF ou CNPJ para se identificar como Parceiro Autorizado.';

export const RATE_LIMIT_MESSAGE: string =
  'Você enviou muitas mensagens em pouco tempo. Tente novamente em um minuto.';

export const INDICATION_CPF_PROMPT: string =
  'Digite o CPF ou CNPJ da pessoa ou empresa que você deseja indicar.';

export const INDICATION_NAME_PROMPT: string =
  'Agora digite o nome completo da pessoa ou a razão social da empresa indicada.';

export const INDICATION_PHONE_PROMPT: string =
  'Para finalizar, digite o telefone da pessoa ou empresa indicada (com DDD).';

export function partner_authenticated_message(name: string): string {
  return (
    `Olá, ${name}! Você está autenticado como Parceiro Autorizado.\n\n` +
    'Envie o CPF ou CNPJ da pessoa ou empresa que deseja indicar, ou digite "0" para recomeçar.'
  );
}

export function indication_already_registered_message(document: string): string {
  return (
    `O documento ${document} já possui cadastro ativo na Creditamos, não é necessário indicá-lo novamente. ` +
    'Envie o CPF ou CNPJ de outra pessoa ou empresa, ou digite "0" para recomeçar.'
  );
}

export function indication_success_message(name: string, document: string, phone: string): string {
  return (
    'Indicação registrada com sucesso!\n' +
    `Nome: ${name}\n` +
    `Documento: ${document}\n` +
    `Telefone: ${phone}\n\n` +
    'A pessoa foi salva como lead e poderá concluir o cadastro por aqui. ' +
    'Envie o CPF ou CNPJ da próxima indicação, ou digite "0" para recomeçar.'
  );
}