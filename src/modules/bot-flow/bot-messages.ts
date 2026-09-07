export const PRIVACY_POLICY_URL: string =
  process.env.PRIVACY_POLICY_URL ?? 'https://creditamos.com.br/privacidade';

export const WELCOME_MESSAGE: string =
  'Olá! Aqui é a Creditamos. Envie seu CPF ou CNPJ para consultar seu limite pré-aprovado. ' +
  `Ao continuar, você concorda com o uso dos seus dados conforme nossa política de privacidade: ${PRIVACY_POLICY_URL}`;

export const INVALID_DOCUMENT_MESSAGE: string =
  'O documento enviado é inválido. Envie um CPF ou CNPJ válido, ou digite "0" para recomeçar.';

export const DOCUMENT_NOT_FOUND_MESSAGE: string =
  'Não encontramos nenhum cliente para o documento enviado. Confira o número e tente novamente, ou digite "0" para recomeçar.';

export const NO_ACTIVE_PRODUCT_MESSAGE: string =
  'Nenhum produto está disponível no momento. Tente novamente mais tarde.';

export const INACTIVE_COMPANY_MESSAGE: string =
  'A sua empresa está inativa no momento, então não é possível consultar crédito agora. Entre em contato com o administrador da sua empresa.';

export const RATE_LIMIT_MESSAGE: string =
  'Você enviou muitas mensagens em pouco tempo. Tente novamente em um minuto.';

export const INVALID_SESSION_MESSAGE: string =
  'Sua sessão expirou ou está inválida. Envie seu CPF ou CNPJ para recomeçar.';

export const INDICATION_CPF_PROMPT: string =
  'Digite o CPF (ou CNPJ) da pessoa que você deseja indicar.';

export const INDICATION_NAME_PROMPT: string =
  'Agora digite o nome completo da pessoa indicada.';

export const INDICATION_PHONE_PROMPT: string =
  'Para finalizar, digite o telefone da pessoa indicada (com DDD).';

export const REGISTRATION_NAME_PROMPT: string =
  'Vamos fazer seu cadastro. Digite seu nome completo.';

export const REGISTRATION_PHONE_PROMPT: string =
  'Agora digite seu telefone com DDD (ex: 11999999999).';

export const REGISTRATION_EMAIL_PROMPT: string = 'Digite seu e-mail para contato.';

export const REGISTRATION_COMPANY_PROMPT: string =
  'Por último, digite o nome da sua empresa (ou "autônomo" se não tiver empresa).';

export function new_user_menu_message(document: string): string {
  return (
    `Não encontramos cadastro para o documento ${document}.\n\n` +
    'Como deseja prosseguir?\n' +
    '1. Quero me cadastrar para buscar crédito\n' +
    '2. Quero ser um Parceiro Autorizado\n' +
    '0. Recomeçar'
  );
}

export function partner_menu_message(name: string): string {
  return (
    `Olá, ${name}! Você está autenticado como Parceiro Autorizado.\n\n` +
    'Escolha uma opção:\n' +
    '1. Indicar um terceiro\n' +
    '2. Ver meu perfil e limite\n' +
    '3. Solicitar crédito\n' +
    '0. Recomeçar'
  );
}

export const PARTNER_INVALID_OPTION_MESSAGE: string =
  'Opção inválida. Responda com 1 (indicar um terceiro), 2 (ver meu perfil e limite), 3 (solicitar crédito) ou 0 (recomeçar).';

export function indication_already_registered_message(document: string): string {
  return (
    `O documento ${document} já possui cadastro ativo na Creditamos, não é necessário indicá-lo novamente.`
  );
}

export function indication_success_message(name: string, document: string, phone: string): string {
  return (
    'Indicação registrada com sucesso!\n' +
    `Nome: ${name}\n` +
    `Documento: ${document}\n` +
    `Telefone: ${phone}\n\n` +
    'A pessoa indicada foi salva como lead e poderá concluir o cadastro por aqui. Já quer indicar outra pessoa?'
  );
}

export function registration_success_message(name: string): string {
  return (
    `Cadastro realizado com sucesso, ${name}!\n\n` +
    'No momento não há limite pré-aprovado disponível para o seu perfil. ' +
    'Assim que sua empresa for vinculada, você poderá consultar seu limite por aqui.'
  );
}
