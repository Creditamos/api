export const PRIVACY_POLICY_URL: string =
  process.env.PRIVACY_POLICY_URL ?? 'https://creditamos.com.br/privacidade';

export const WELCOME_MESSAGE: string =
  'Olá! Este é o canal exclusivo da Creditamos para Parceiros Autorizados.\n\n' +
  'Para começar a registrar uma solicitação de crédito para um cliente, ' +
  'digite seu email, CPF ou CNPJ para vincular seu atendimento ao seu cadastro interno. ' +
  `Ao continuar, você concorda com o uso dos seus dados conforme nossa política de privacidade: ${PRIVACY_POLICY_URL}`;

export const INVALID_LINK_MESSAGE: string =
  'Não consegui identificar o email, CPF ou CNPJ enviado. Confira e tente novamente, ' +
  'ou digite "0" para recomeçar.';

export const INVALID_DOCUMENT_MESSAGE: string =
  'O documento enviado é inválido. Envie um email, CPF ou CNPJ válido, ou digite 0 para recomeçar.';

export const DOCUMENT_NOT_FOUND_MESSAGE: string =
  'Não encontramos nenhum cadastro para o email, CPF ou CNPJ enviado nesta linha. ' +
  'Confira o número (deve ser o email ou documento vinculado ao seu cadastro de parceiro) ' +
  'e tente novamente, ou digite "0" para recomeçar.';

export const PARTNER_NOT_FOUND_MESSAGE: string =
  'Não encontramos seu cadastro como Parceiro Autorizado para o email, CPF ou CNPJ enviado. ' +
  'Fale com nosso time em creditamos.com.br/parceiros para se tornar um parceiro, ' +
  'ou digite "0" para recomeçar.';

export const NOT_A_PARTNER_MESSAGE: string =
  'O documento informado pertence a um cadastro que não é Parceiro Autorizado. ' +
  'Este canal é exclusivo para parceiros. Fale com nosso time em creditamos.com.br/parceiros ' +
  'para se tornar um parceiro.';

export const INVALID_SESSION_MESSAGE: string =
  'Sua sessão expirou ou está inválida. Envie seu email, CPF ou CNPJ para se identificar como ' +
  'Parceiro Autorizado.';

export const RATE_LIMIT_MESSAGE: string =
  'Você enviou muitas mensagens em pouco tempo. Tente novamente em um minuto.';

export const TERM_ACCEPTANCE_PROMPT: string =
  'Antes de prosseguir, você precisa ler e concordar com o Termo de Aceite do Parceiro.\n\n' +
  'Declaro que estou ciente das regras de negócio e das condições para prosseguimento desta indicação.\n\n' +
  '```\n1 - Li e concordo\n2 - Não concordo\n```\n';

export const TERM_ACCEPTANCE_INVALID_MESSAGE: string =
  'Para continuar, você deve concordar com o termo de aceite enviando 1, ou 0 para cancelar.';

export const PRODUCT_TYPE_PROMPT: string =
  'Qual será o produto?\n' + '```\n1 - CDC: Financiamento\n2 - CDC: Refinanciamento\n```\n';

export const PERSON_TYPE_PROMPT: string =
  'Ah, ótimo!\n\n' +
  'Agora me diga o tipo do cliente que vamos atender:\n' +
  '```\n1 - Pessoa Física\n2 - Pessoa Jurídica\n```\n';

export const NAME_PROMPT: string = 'Perfeito. Agora Digite o Nome Completo do Cliente';

export const TRADE_NAME_PROMPT: string = 'Perfeito. Agora Digite a Razão Social';

export const CLIENT_CNPJ_PROMPT: string = 'Ok, Agora Digite o CNPJ.';

export const RESPONSIBLE_NAME_PROMPT: string = 'Perfeito. Agora Digite o Nome Completo do Cliente';

export const RESPONSIBLE_CPF_PROMPT: string = 'Digite o CPF do Cliente';

export const RESPONSIBLE_PHONE_PROMPT: string = 'Digite o telefone (whatsapp) do cliente, com DDD.';

export const RESPONSIBLE_EMAIL_PROMPT: string = 'Digite o email do cliente.';

export const ASSET_TYPE_PROMPT: string =
  'Qual o tipo do bem?\n' +
  '```\n1 - Caminhão\n2 - Carro\n3 - Moto\n4 - Implemento\n5 - Outro\n```';

export const LICENSE_PLATE_PROMPT: string =
  'Digite a placa do veículo (padrão Mercosul, ex.: BRA2E19).\n' +
  'Se o bem não tiver placa, digite "0".';

export const LICENSE_PLATE_INVALID_MESSAGE: string =
  'Placa inválida. Digite a placa no padrão Mercosul (ex.: BRA2E19), ou "0" se o bem não tiver placa.';

export const AMOUNT_PROMPT: string = 'Digite o valor total do bem.';

export const DOWN_PAYMENT_PROMPT: string = 'Digite o valor da entrada.';

export const DOWN_PAYMENT_INVALID_MESSAGE: string =
  'O Valor Da Entrada Precisa Ser Menor Ou Igual Ao Valor Total Do Crédito. Tente novamente.';

export const INVALID_NUMBER_MESSAGE: string =
  'Não consegui entender o valor. Digite apenas números. Ex.: 250000,00';

export function partner_authenticated_message(name: string): string {
  return (
    `Olá, ${name}! Você está autenticado como Parceiro Autorizado.\n\n` +
    'Vamos registrar a solicitação de crédito do seu cliente.'
  );
}

export function product_type_invalid_message(): string {
  return 'Não entendi. Digite 1 para CDC: Financiamento ou 2 para CDC: Refinanciamento, ou "0" para recomeçar.';
}

export function person_type_invalid_message(): string {
  return 'Não entendi. Digite 01 para Pessoa Física ou 02 para Pessoa Jurídica, ou "0" para recomeçar.';
}

export function confirmation_message(summary?: string): string {
  const header = 'Confira os dados da solicitação de crédito:\n\n';
  const body = summary ? `${summary}\n\n` : '';
  return header + body + 'Digite *1* para confirmar ou *0* para recomeçar.';
}

export function proposal_created_message(_clientName: string, _value: string): string {
  return 'Obrigado pela indicação, em breve retornaremos.';
}

export interface AceiteMessageInput {
  clientName: string;
  /** Nome do parceiro que indicou; sem ele, a mensagem fala de "um parceiro da Creditamos". */
  partnerName?: string | null;
  productName?: string | null;
  value: string;
  url: string;
}

/**
 * Link do aceite para o cliente (F25). Leva o nome do parceiro, o produto e o
 * valor, e nunca o banco (F01): a autorização vale para pesquisar em vários bancos.
 */
export function aceite_message(input: AceiteMessageInput): string {
  const value: string = input.value.trim();
  const formattedValue: string = value.startsWith('R$') ? value : `R$ ${value}`;
  const partner: string = input.partnerName?.trim()
    ? `${input.partnerName.trim()}, seu parceiro aqui da Creditamos,`
    : 'Um parceiro da Creditamos';
  const product: string = input.productName?.trim() ? ` de ${input.productName.trim()}` : '';
  return (
    `Olá, ${input.clientName}! ${partner} fez uma indicação para você obter um crédito` +
    `${product} no valor de ${formattedValue}.\n\n` +
    'Para seguir, confira os dados e autorize a pesquisa no link abaixo:\n\n' +
    input.url
  );
}

export function indication_already_registered_message(document: string): string {
  return (
    `O documento ${document} já possui um cadastro ativo na Creditamos. ` +
    'Fale com nosso time para atualizar os dados ou digite "0" para recomeçar.'
  );
}

export function invalid_client_document_message(expected: 'cpf' | 'cnpj'): string {
  const hint: string =
    expected === 'cnpj'
      ? 'Digite um CNPJ válido (somente números).'
      : 'Digite um CPF válido (somente números).';
  return `${hint} Digite "0" para recomeçar.`;
}

export interface OperatorMenuOption {
  index: number;
  clientName: string;
  value: string;
}

export function operator_authenticated_message(name: string): string {
  return (
    `Olá, ${name}! Seu acesso como operador regional está sendo usado para revisar ` +
    'as propostas de crédito aguardando decisão.'
  );
}

export function operator_menu_message(options: OperatorMenuOption[]): string {
  if (options.length === 0) {
    return (
      'No momento você não tem propostas aguardando a sua decisão. ' + 'Digite "0" para encerrar.'
    );
  }

  const lines: string[] = options.map(
    (option) => `${option.index} - ${option.clientName} - ${option.value}`,
  );

  return (
    'Propostas aguardando decisão:\n```\n' +
    lines.join('\n') +
    '\n```\n\nDigite o número da proposta que deseja revisar (ou "0" para encerrar).'
  );
}

export function operator_invalid_proposal_index_message(): string {
  return 'Número inválido. Digite um dos números listados acima (ou "0" para encerrar).';
}

export function operator_proposal_detail_message(detail: string): string {
  return (
    detail +
    '\n\nDigite a sua decisão:\n' +
    '```\n1 - Aprovado\n2 - Negado\n3 - Pendente\n```\n' +
    'Ou digite "0" para voltar ao menu.'
  );
}

export function operator_proposal_unavailable_message(): string {
  return (
    'Esta proposta não está mais disponível (pode ter sido decidida por outro operador). ' +
    'Confira o menu abaixo.'
  );
}

export function operator_decision_confirmed_message(decision: string): string {
  return `Decisão registrada: ${decision}.`;
}

export function operator_new_proposal_message(
  operatorName: string,
  clientName: string,
  value: string,
): string {
  return (
    `Olá, ${operatorName}! Um parceiro da Creditamos registrou uma solicitação de crédito ` +
    `para ${clientName} no valor de ${value}, pré-aprovada pelo banco.\n\n` +
    'Acesse o nosso canal no WhatsApp e informe o seu CPF para revisar e decidir ' +
    '(1 - Aprovado, 2 - Negado, 3 - Pendente).'
  );
}

export function proposal_client_approved_message(clientName: string, value: string): string {
  return (
    `Olá, ${clientName}! Boa notícia: a sua solicitação de crédito no valor de ${value} ` +
    'foi aprovada. Em breve a equipe da Creditamos entra em contato para finalizar a contratação.'
  );
}

export function proposal_client_rejected_message(clientName: string, value: string): string {
  return (
    `Olá, ${clientName}. A sua solicitação de crédito no valor de ${value} não foi aprovada ` +
    'nesta etapa. Você pode tentar novamente em uma nova oportunidade com um dos nossos parceiros.'
  );
}

export function proposal_partner_outcome_message(
  partnerName: string,
  clientName: string,
  value: string,
  decisionLabel: string,
): string {
  return (
    `Olá, ${partnerName}! O resultado da sua solicitação para ${clientName} no valor de ` +
    `${value} é: ${decisionLabel}.`
  );
}
