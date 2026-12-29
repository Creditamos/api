export const PRIVACY_POLICY_URL: string =
  process.env.PRIVACY_POLICY_URL ?? 'https://creditamos.com.br/privacidade';

export const PHONE_NOT_REGISTERED_MESSAGE: string =
  'Olá! Não encontramos este número no cadastro de parceiros da Creditamos.\n\n' +
  'Chame a gente pelo WhatsApp que está no seu cadastro de parceiro. Se ainda não é parceiro, ' +
  'fale com nosso time em creditamos.com.br.';

/** D20/F50: o "X" é explicado uma vez, no começo da indicação, e não nas mensagens de erro. */
export const CANCEL_TIP_MESSAGE: string =
  'Se quiser cancelar a indicação, é só digitar X a qualquer momento.';

export const INDICATION_CANCELLED_MESSAGE: string =
  'Indicação cancelada. Quando quiser começar outra, é só mandar um oi.';

/** Bom dia, boa tarde ou boa noite pela hora de Brasília. */
export function greetingForHour(date: Date = new Date()): string {
  const hour: number = Number(
    new Intl.DateTimeFormat('pt-BR', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: 'America/Sao_Paulo',
    }).format(date),
  );
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

/** F11: "Bom dia, Leonardo, tudo bem?" (pessoa física pelo primeiro nome). */
export function partner_greeting_message(
  name: string,
  personType: string,
  date: Date = new Date(),
): string {
  const display: string =
    personType === 'INDIVIDUAL' ? (name.trim().split(/\s+/)[0] ?? name) : name.trim();
  return `${greetingForHour(date)}, ${display}, tudo bem?`;
}

export const INVALID_SESSION_MESSAGE: string =
  'Sua sessão expirou. Para começar de novo, é só mandar um oi.';

export const RATE_LIMIT_MESSAGE: string =
  'Você enviou muitas mensagens em pouco tempo. Tente novamente em um minuto.';

/** F08: link do termo do parceiro, enviado logo depois da saudação. */
export function partner_term_link_message(url: string): string {
  return (
    'Antes de começar, leia e assine o termo do parceiro desta indicação:\n\n' +
    `${url}\n\n` +
    'Assim que você assinar, a indicação continua aqui.'
  );
}

export function partner_term_reminder_message(url: string): string {
  return `Para seguir com a indicação, falta assinar o termo do parceiro:\n\n${url}`;
}

export const PARTNER_TERM_SIGNED_MESSAGE: string = 'Termo assinado, obrigado! Vamos à indicação.';

export const PARTNER_TERM_ALREADY_SIGNED_MESSAGE: string =
  'Você já assinou o termo para esta indicação. Vamos seguir.';

export const PARTNER_TERM_SIGNED_RESTART_MESSAGE: string =
  'Termo assinado, obrigado! Para começar a indicação, é só mandar um oi.';

export const PARTNER_TERM_DECLINED_MESSAGE: string =
  'Indicação encerrada, porque o termo do parceiro não foi aceito. ' +
  'Se mudar de ideia, é só mandar um oi.';

export const PARTNER_TERM_MISSING_MESSAGE: string =
  'Não encontramos o termo do parceiro assinado para esta indicação. ' +
  'Mande um oi para começar de novo.';

/** F23: menu com as linhas de produto habilitadas para o parceiro. */
export function product_menu_message(labels: readonly string[]): string {
  const lines: string = labels.map((label, index) => `${index + 1} - ${label}`).join('\n');
  return `Qual será o produto?\n${lines}`;
}

export function product_menu_invalid_message(count: number): string {
  return `Não entendi. Digite só o número do produto, de 1 a ${count}.`;
}

/** F23: com uma linha só, o bot já escolhe e avisa. */
export function product_chosen_message(label: string): string {
  return `A indicação será de ${label}.`;
}

export const NO_PRODUCT_LINES_MESSAGE: string =
  'Seu cadastro ainda não está habilitado para indicar nenhum produto. ' +
  'Fale com a Creditamos para liberar os produtos que você pode indicar.';

export const PERSON_TYPE_QUESTION: string =
  'Agora me diga o tipo do cliente que vamos atender:\n1 - Pessoa Física\n2 - Pessoa Jurídica';

/** Depois de o parceiro escolher o produto. Com um produto só, vai sem o "Ah, ótimo!". */
export const PERSON_TYPE_PROMPT: string = `Ah, ótimo!\n\n${PERSON_TYPE_QUESTION}`;

export const NAME_PROMPT: string = 'Perfeito. Agora digite o nome completo do cliente.';

/** F43: nome com menos de 3 letras ou com números. */
export function invalid_name_message(corporate: boolean): string {
  return corporate
    ? 'Nome inválido. Digite o nome completo do sócio ou administrador, com nome e sobrenome, só com letras.'
    : 'Nome inválido. Digite o nome completo do cliente, com nome e sobrenome, só com letras.';
}

export const CLIENT_CNPJ_PROMPT: string = 'Digite o CNPJ da empresa.';

export const CNPJ_NOT_FOUND_MESSAGE: string =
  'Não encontramos esse CNPJ na Receita Federal. Confira os números e digite de novo.';

export const CNPJ_LOOKUP_UNAVAILABLE_MESSAGE: string =
  'Não consegui consultar a Receita Federal agora. Vamos seguir, e a razão social é confirmada ' +
  'depois pela nossa equipe.';

/** F28: a razão social vem da Receita e o parceiro confirma. */
export function company_confirmation_message(name: string): string {
  return `É a empresa ${name}?\n1 - Sim\n2 - Não`;
}

export const COMPANY_CONFIRMATION_INVALID_MESSAGE: string =
  'Não entendi. Digite 1 se for essa empresa ou 2 para digitar outro CNPJ.';

export const RESPONSIBLE_NAME_PROMPT: string =
  'Agora digite o nome completo do sócio ou administrador da empresa. ' +
  'Precisa ser quem responde pela empresa.';

/** CPF do cliente (PF) ou do sócio ou administrador (PJ, F28). */
export function cpf_prompt(corporate: boolean): string {
  return corporate ? 'Digite o CPF do sócio ou administrador.' : 'Digite o CPF do cliente.';
}

/** F12/F28: data de nascimento do cliente (PF) ou do sócio ou administrador (PJ). */
export function birth_date_prompt(corporate: boolean): string {
  return corporate
    ? 'Digite a data de nascimento do sócio ou administrador (dd/mm/aaaa).'
    : 'Digite a data de nascimento do cliente (dd/mm/aaaa).';
}

export const BIRTH_DATE_INVALID_MESSAGE: string =
  'Data inválida. Digite a data de nascimento no formato dd/mm/aaaa, ex.: 05/03/1980.';

export const BIRTH_DATE_UNDERAGE_MESSAGE: string =
  'A pessoa precisa ter 18 anos ou mais. Confira a data e digite de novo (dd/mm/aaaa).';

/** Telefone para onde vai o link de autorização: do cliente (PF) ou do sócio (PJ, F28). */
export function responsible_phone_prompt(corporate: boolean): string {
  return corporate
    ? 'Digite o telefone (WhatsApp) do sócio ou administrador, com DDD.'
    : 'Digite o telefone (WhatsApp) do cliente, com DDD.';
}

/** F42: telefone com letra, curto ou fixo. */
export const INVALID_PHONE_MESSAGE: string =
  'Telefone inválido. Digite o DDD e o número do celular, só com números, ex.: 11 98765-4321.';

export function responsible_email_prompt(corporate: boolean): string {
  return corporate ? 'Digite o e-mail do sócio ou administrador.' : 'Digite o e-mail do cliente.';
}

/** F43: e-mail sem @, sem domínio ou com espaço. */
export const INVALID_EMAIL_MESSAGE: string =
  'E-mail inválido. Digite o e-mail completo, ex.: nome@empresa.com.br.';

export const INVALID_ASSET_TYPE_MESSAGE: string =
  'Não entendi. Digite só o número do tipo do bem, de 1 a 5.';

export const ASSET_TYPE_PROMPT: string =
  'Qual o tipo do bem?\n' + '1 - Caminhão\n2 - Carro\n3 - Moto\n4 - Implemento\n5 - Outro';

// ── F14 (D07): trilha do Refinanciamento, só para veículos quitados ──

export const VEHICLE_PAID_PROMPT: string =
  'O veículo está quitado, sem financiamento, alienação ou bloqueio?\n' + '1 - Sim\n2 - Não';

export const REFI_NOT_PAID_MESSAGE: string =
  'O Refinanciamento é só para veículos quitados e sem restrições.';

/** Depois de "não quitado" ou "de terceiro": outro produto, se o parceiro tiver. */
export const REFI_OTHER_PRODUCT_MESSAGE: string = 'Se quiser, podemos seguir com outro produto.';

export const REFI_ONLY_PRODUCT_MESSAGE: string =
  'Esta indicação foi encerrada. Para fazer outra, mande um oi.';

export const VEHICLE_MODEL_PROMPT: string =
  'Qual a marca e o modelo do bem? (ex.: Fiat Strada Freedom)';

export const INVALID_VEHICLE_MODEL_MESSAGE: string =
  'Digite a marca e o modelo do bem (ex.: Fiat Strada Freedom).';

export const VEHICLE_YEAR_PROMPT: string = 'Qual o ano de fabricação? (ex.: 2019)';

export function invalid_vehicle_year_message(maxYear: number): string {
  return `Ano inválido. Digite o ano de fabricação com 4 números, entre 1950 e ${maxYear}.`;
}

/** F52: no Refinanciamento, o documento substitui titular, placa, modelo, ano e valores. */
export const VEHICLE_DOCUMENT_PROMPT: string =
  'Agora envie uma foto ou o PDF do documento do veículo.';

export const VEHICLE_DOCUMENT_MISSING_MESSAGE: string =
  'Para continuar, preciso do documento do veículo. Envie uma foto ou o PDF por aqui.';

export const VEHICLE_DOCUMENT_INVALID_MESSAGE: string =
  'Não consegui usar esse arquivo. Envie uma foto ou um PDF de até 10 MB.';

export const VEHICLE_DOCUMENT_DOWNLOAD_FAILED_MESSAGE: string =
  'Não consegui receber o arquivo. Envie de novo, por favor.';

/** A segunda foto (ex.: o verso) chega quando o resumo já apareceu. */
export function vehicle_document_added_message(count: number): string {
  return (
    `Recebi mais um arquivo do documento do veículo (${count} no total).\n\n` +
    '1 - Confirmar e enviar\n2 - Corrigir\nX - Cancelar'
  );
}

export function vehicle_document_limit_message(limit: number): string {
  return (
    `Já recebi ${limit} arquivos, que é o limite. ` +
    'Digite 1 para confirmar e enviar, 2 para corrigir ou X para cancelar.'
  );
}

/** O arquivo não chegou ao operador: ele não pode ficar sem saber. */
export const OPERATOR_DOCUMENT_FAILED_MESSAGE: string =
  'Não consegui enviar o documento do veículo por aqui. Peça o arquivo à Creditamos.';

export const LICENSE_PLATE_PROMPT: string =
  'Digite a placa do veículo (padrão Mercosul, ex.: BRA2E19).\n' +
  'Se o bem não tiver placa, digite SEM PLACA.';

export const LICENSE_PLATE_INVALID_MESSAGE: string =
  'Placa inválida. A placa tem 7 caracteres, como BRA2E19 ou ABC1234. Se o bem não tiver placa, digite SEM PLACA.';

export const AMOUNT_PROMPT: string = 'Digite o valor total do bem.';

export const DOWN_PAYMENT_PROMPT: string =
  'Digite o valor da entrada. Se não tiver entrada, digite SEM ENTRADA.';

export const AMOUNT_ZERO_MESSAGE: string =
  'O valor do bem precisa ser maior que zero. Digite o valor, ex.: 250000,00';

/** D20: a entrada tem de ser menor que o valor do bem (senão não há o que financiar). */
export function down_payment_too_high_message(assetValue: string): string {
  return `A entrada precisa ser menor que o valor do bem (${assetValue}). Digite a entrada de novo.`;
}

export const VEHICLE_PAID_INVALID_MESSAGE: string =
  'Não entendi. Digite 1 se o veículo estiver quitado ou 2 se não estiver.';

/** F13: conta corrente do cliente (na PJ, a conta da empresa). */
export function bank_code_prompt(corporate: boolean): string {
  return (
    `Qual o banco da conta corrente ${corporate ? 'da empresa' : 'do cliente'}? ` +
    'Digite o código do banco, com 3 números.\n' +
    'Exemplos: 001 Banco do Brasil, 104 Caixa, 237 Bradesco, 341 Itaú, 033 Santander, 260 Nubank.'
  );
}

export const INVALID_BANK_CODE_MESSAGE: string =
  'Código do banco inválido. Digite só os 3 números do código (ex.: 341).';

export const AGENCY_PROMPT: string = 'Digite o número da agência (ex.: 1234 ou 1234-5).';

export const INVALID_AGENCY_MESSAGE: string =
  'Agência inválida. Digite até 5 números e, se houver, o dígito (ex.: 1234 ou 1234-5).';

export const ACCOUNT_PROMPT: string =
  'Digite o número da conta corrente com o dígito (ex.: 12345-6).';

export const INVALID_ACCOUNT_MESSAGE: string =
  'Conta inválida. Digite o número da conta com o dígito (ex.: 12345-6).';

export const INVALID_NUMBER_MESSAGE: string =
  'Não consegui entender o valor. Digite apenas números. Ex.: 250000,00';

export function person_type_invalid_message(): string {
  return 'Não entendi. Digite 1 para Pessoa Física ou 2 para Pessoa Jurídica.';
}

/** F43: resumo da indicação antes de enviar o link ao cliente. */
export function confirmation_message(summary: string): string {
  return (
    `Confira os dados antes de enviar a indicação:\n\n${summary}\n\n` +
    '1 - Confirmar e enviar\n2 - Corrigir\nX - Cancelar'
  );
}

/** F49: "2 - Corrigir" no resumo: o que corrigir, conforme o produto e o tipo de cliente. */
export function correction_menu_message(labels: readonly string[]): string {
  const lines: string = labels.map((label, index) => `${index + 1} - ${label}`).join('\n');
  return `O que você quer corrigir?\n${lines}`;
}

export function correction_menu_invalid_message(count: number): string {
  return `Não entendi. Digite o número do que quer corrigir, de 1 a ${count}.`;
}

export const CLIENT_NAME_EDIT_PROMPT: string = 'Digite o nome completo do cliente.';

export const CONFIRMATION_INVALID_MESSAGE: string =
  'Não entendi. Digite 1 para confirmar e enviar, 2 para corrigir ou X para cancelar.';

/** F43: "Corrigir" refaz os dados do cliente, com o mesmo produto e o mesmo termo. */
export const CORRECTION_PROMPT: string =
  'Tudo bem, vamos refazer os dados do cliente.\n\n' +
  'Qual o tipo do cliente?\n' +
  '1 - Pessoa Física\n2 - Pessoa Jurídica';

export function proposal_created_message(_clientName: string, _value: string): string {
  return 'Obrigado pela indicação, em breve retornaremos.';
}

export interface AceiteMessageInput {
  /** Quem recebe: o cliente (PF) ou o sócio ou administrador (PJ). */
  clientName: string;
  /** Nome do parceiro que indicou; sem ele (proposta do painel), fala da própria Creditamos. */
  partnerName?: string | null;
  productName?: string | null;
  /** PJ: a empresa indicada (razão social, ou "de CNPJ …" se a Receita não respondeu). */
  companyName?: string | null;
  value: string;
  url: string;
}

function aceiteOpening(
  input: { partnerName?: string | null },
  act: string,
  fallback: string,
): string {
  return input.partnerName?.trim()
    ? `${input.partnerName.trim()}, seu parceiro aqui da Creditamos, ${act}`
    : fallback;
}

function aceiteTarget(companyName?: string | null): string {
  return companyName?.trim() ? `para a empresa ${companyName.trim()}` : 'para você';
}

/**
 * Link do aceite para o cliente (F25). Leva o nome do parceiro, o produto e o
 * valor, e nunca o banco (F01): a autorização vale para pesquisar em vários bancos.
 * Na PJ, fala com o sócio e cita a empresa.
 */
export function aceite_message(input: AceiteMessageInput): string {
  const value: string = input.value.trim();
  // F52: sem valor pedido (Refinanciamento), a frase termina no destinatário.
  const amount: string = value
    ? `, no valor de ${value.startsWith('R$') ? value : `R$ ${value}`}`
    : '';
  const product: string = input.productName?.trim() ? ` de ${input.productName.trim()}` : '';
  // F41: proposta do painel (sem parceiro) não fala em indicação de parceiro.
  const opening: string = aceiteOpening(
    input,
    `fez uma indicação${product}`,
    `A Creditamos registrou uma solicitação${product}`,
  );
  return (
    `Olá, ${input.clientName}! ${opening} ${aceiteTarget(input.companyName)}${amount}.\n\n` +
    'Para seguir, confira os dados e autorize a pesquisa no link abaixo:\n\n' +
    input.url
  );
}

/**
 * F24: link do aceite no Seguro Saúde. Sem valor: o preço sai da cotação do
 * corretor; o cliente autoriza o contato e a cotação.
 */
export function health_aceite_message(input: Omit<AceiteMessageInput, 'value'>): string {
  const opening: string = aceiteOpening(
    input,
    'pediu uma cotação de Seguro Saúde',
    'A Creditamos registrou um pedido de cotação de Seguro Saúde',
  );
  return (
    `Olá, ${input.clientName}! ${opening} ${aceiteTarget(input.companyName)}.\n\n` +
    'Para seguir, confira os dados e autorize a cotação no link abaixo:\n\n' +
    input.url
  );
}

/**
 * F51: com o número do atendimento configurado, o parceiro pode digitar 2 e o
 * pedido vai para esse número; sem ele, só pede outro documento.
 */
export function client_already_registered_message(
  document: string,
  kind: 'cpf' | 'cnpj',
  supportAvailable = false,
): string {
  const label: string = kind === 'cpf' ? 'CPF' : 'CNPJ';
  const intro: string = `O ${label} ${document} já tem cadastro ativo na Creditamos, por isso não pode ser indicado de novo.`;
  return supportAvailable
    ? `${intro}\n\nDigite outro ${label} ou 2 para falar com nosso atendimento.`
    : `${intro} Digite outro ${label}. Para atualizar o cadastro, fale com nosso time.`;
}

/** F51: resposta ao parceiro depois de pedir atendimento. */
export const SUPPORT_REQUESTED_MESSAGE: string =
  'Pronto! Avisamos nosso atendimento, que vai chamar você por aqui no WhatsApp. ' +
  'Esta indicação foi encerrada. Quando quiser começar outra, é só mandar um oi.';

/** F51: aviso que chega ao número do atendimento. */
export function support_request_message(input: {
  partnerName: string;
  partnerPhone: string;
  document: string;
  kind: 'cpf' | 'cnpj';
  product: string;
}): string {
  const label: string = input.kind === 'cpf' ? 'CPF' : 'CNPJ';
  return (
    'Pedido de atendimento pelo bot\n\n' +
    `Parceiro: ${input.partnerName}\n` +
    `WhatsApp do parceiro: ${input.partnerPhone}\n` +
    `Produto: ${input.product}\n` +
    `${label} indicado: ${input.document}\n\n` +
    `O ${label} já tem cadastro ativo na Creditamos e o parceiro pediu para falar com o atendimento.`
  );
}

/** F55: aviso ao gestor a cada CPF ou CNPJ bloqueado. */
export function blocked_indication_notice(input: {
  partnerName: string;
  partnerPhone: string;
  document: string;
  kind: 'cpf' | 'cnpj';
  product: string;
  agentName?: string;
  attempts: number;
  url: string | null;
}): string {
  const label: string = input.kind === 'cpf' ? 'CPF' : 'CNPJ';
  return (
    'Indicação bloqueada no bot\n\n' +
    `Parceiro: ${input.partnerName}\n` +
    `WhatsApp do parceiro: ${input.partnerPhone}\n` +
    `Produto: ${input.product}\n` +
    `${label} indicado: ${input.document}\n` +
    `Cliente hoje na rede de: ${input.agentName ?? 'ninguém'}\n` +
    `Tentativas deste parceiro com este ${label}: ${input.attempts}` +
    (input.url ? `\n\nPara conferir e liberar, abra a página do parceiro:\n${input.url}` : '')
  );
}

/** F55: aviso ao parceiro quando o gestor libera a indicação. */
export function indication_released_message(document: string, kind: 'cpf' | 'cnpj'): string {
  return (
    `O ${kind === 'cpf' ? 'CPF' : 'CNPJ'} ${document} foi liberado para você indicar. ` +
    'A liberação vale para uma indicação. Para começar, é só mandar um oi.'
  );
}

/** F55: o bot não repete os dados do cadastro ao parceiro, só diz que serão usados. */
export function released_client_message(document: string, kind: 'cpf' | 'cnpj'): string {
  return (
    `O ${kind === 'cpf' ? 'CPF' : 'CNPJ'} ${document} já tem cadastro e está liberado para você indicar. ` +
    'Os dados que já estão no cadastro serão mantidos, e o link vai para o WhatsApp de lá. ' +
    'Vamos perguntar só o que falta.'
  );
}

export function indication_already_registered_message(document: string): string {
  return (
    `O documento ${document} já possui um cadastro ativo na Creditamos. ` +
    'Fale com nosso time para atualizar os dados.'
  );
}

/**
 * CPF ou CNPJ que não vale, dizendo o que está errado (D20): letra, CPF no
 * lugar do CNPJ (e o contrário), números a mais ou a menos, ou um dígito
 * trocado. Pede de novo, sem falar em recomeçar.
 */
export function invalid_client_document_message(expected: 'cpf' | 'cnpj', text = ''): string {
  const label: string = expected === 'cnpj' ? 'CNPJ' : 'CPF';
  const size: number = expected === 'cnpj' ? 14 : 11;
  const example: string = expected === 'cnpj' ? '12.345.678/0001-90' : '123.456.789-09';
  const digits: string = text.replace(/\D/g, '');
  if (/[a-zA-ZÀ-ÿ]/.test(text)) {
    return `O ${label} só tem números. Digite os ${size} números, com ou sem pontos (ex.: ${example}).`;
  }
  if (expected === 'cnpj' && digits.length === 11) {
    return `Isso parece um CPF. Aqui precisamos do CNPJ da empresa, com 14 números (ex.: ${example}).`;
  }
  if (expected === 'cpf' && digits.length === 14) {
    return `Isso parece um CNPJ. Aqui precisamos do CPF, com 11 números (ex.: ${example}).`;
  }
  if (digits.length !== size) {
    return `O ${label} tem ${size} números, e você digitou ${digits.length}. Confira e digite de novo.`;
  }
  return `Esse ${label} não existe: algum número foi digitado errado. Confira e digite de novo.`;
}

export interface OperatorMenuOption {
  index: number;
  /** Nome do cliente, ou o resumo da proposta enquanto o termo não foi confirmado (F21). */
  clientName: string;
  value: string;
  /** F16: etapa atual, quando já saiu de "aguardando operador". */
  stage?: string;
}

export function operator_authenticated_message(name: string): string {
  return (
    `Olá, ${name}! Seu acesso como operador regional está sendo usado para revisar ` +
    'as propostas de crédito aguardando decisão.\n\n' +
    'Para voltar ao menu de propostas ou sair, é só digitar 0 a qualquer momento.'
  );
}

export function operator_menu_message(options: OperatorMenuOption[]): string {
  if (options.length === 0) {
    return 'No momento você não tem propostas aguardando a sua decisão.';
  }

  const lines: string[] = options.map(
    (option) =>
      `${option.index} - ${option.clientName} - ${option.value}${option.stage ? ` (${option.stage})` : ''}`,
  );

  return (
    'Propostas aguardando decisão:\n' +
    lines.join('\n') +
    '\n\nDigite o número da proposta que deseja revisar.'
  );
}

export function operator_invalid_proposal_index_message(): string {
  return 'Número inválido. Digite um dos números listados acima.';
}

export function operator_proposal_unavailable_message(): string {
  return (
    'Esta proposta não está mais disponível (pode ter sido decidida por outro operador). ' +
    'Confira o menu abaixo.'
  );
}

/** F17: motivo da recusa do banco (a lista curta da F17). */
export const OPERATOR_REJECT_REASON_MESSAGE: string =
  'Qual o motivo da recusa?\n' +
  '1 - Score\n2 - Renda\n3 - Documentação\n4 - Política do banco\n5 - Outro';

/** F17: recusa registrada; a proposta segue para o próximo banco ou é recusada de vez. */
export function operator_rejection_confirmed_message(reason: string, final: boolean): string {
  return final
    ? `Recusa registrada (motivo: ${reason}). Não há outro banco na ordem, então a proposta foi recusada.`
    : `Recusa registrada (motivo: ${reason}). A proposta segue para o próximo banco.`;
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** Código da proposta como aparece no painel (ex.: #0006). */
export function proposal_code_label(code: number | null | undefined): string {
  return code ? `#${String(code).padStart(4, '0')}` : '';
}

/**
 * F21 (D13): aviso ao operador de que recebeu uma proposta. Só o resumo, sem
 * dados do cliente: eles chegam depois que ele confirma o termo pelo link.
 */
export function operator_term_link_message(input: {
  operatorName: string;
  code?: number | null;
  productName?: string | null;
  value: string;
  url: string;
}): string {
  const code: string = proposal_code_label(input.code);
  const summary: string = [input.productName, input.value].filter(Boolean).join(', ');
  return (
    `Olá, ${firstName(input.operatorName)}! Nova proposta${code ? ` ${code}` : ''} (${summary}).\n\n` +
    'Para ver os dados do cliente, confirme o termo de confidencialidade:\n\n' +
    `${input.url}`
  );
}

/** F21: a proposta voltou para um operador que já tinha confirmado o termo dela. */
export function operator_proposal_returned_message(input: {
  operatorName: string;
  code?: number | null;
  productName?: string | null;
  value: string;
}): string {
  const code: string = proposal_code_label(input.code);
  const summary: string = [input.productName, input.value].filter(Boolean).join(', ');
  return (
    `Olá, ${firstName(input.operatorName)}! A proposta${code ? ` ${code}` : ''} (${summary}) voltou para você. ` +
    'Mande um oi aqui para ver os dados e registrar a etapa.'
  );
}

/** F21: o operador abriu uma proposta cujo termo ainda não confirmou. */
export function operator_term_required_message(
  code: number | null | undefined,
  url: string,
): string {
  const label: string = proposal_code_label(code);
  return (
    `Para ver os dados do cliente da proposta${label ? ` ${label}` : ''}, confirme antes o termo de confidencialidade:\n\n` +
    `${url}\n\n` +
    'Assim que você confirmar, os dados chegam aqui. Digite outro número para abrir outra proposta.'
  );
}

/** F21: termo confirmado; em seguida vêm os dados e o menu da proposta. */
export function operator_term_signed_message(code: number | null | undefined): string {
  const label: string = proposal_code_label(code);
  return `Termo confirmado. Estes são os dados da proposta${label ? ` ${label}` : ''}:`;
}

export function operator_term_declined_message(code: number | null | undefined): string {
  const label: string = proposal_code_label(code);
  return (
    `Você não confirmou o termo da proposta${label ? ` ${label}` : ''}, então os dados do cliente continuam bloqueados. ` +
    'Se mudar de ideia, abra a proposta pelo menu para receber um novo link.'
  );
}

/** F21: a proposta já não está com este operador (troca de banco ou de operador). */
export const OPERATOR_TERM_UNAVAILABLE_MESSAGE: string =
  'Esta proposta não está mais com você, por isso o termo não vale mais. Mande um oi para ver as suas propostas.';

// ── F16: avisos de cada etapa da análise ─────────────────────────────────────
// Nunca mostram o nome do banco (F01) nem o motivo de uma recusa (D10).

export type ProposalStage =
  | 'CLIENT_AUTHORIZED'
  | 'CLIENT_DECLINED'
  | 'IN_REVIEW'
  | 'PENDING_DOCUMENTS'
  | 'APPROVED'
  | 'CONTRACT_SENT'
  | 'CREDIT_RELEASED'
  | 'NOT_APPROVED'
  | 'CANCELLED';

export interface StageMessageVars {
  /** Primeiro nome do cliente (PF) ou do sócio (PJ). */
  cliente: string;
  /** Primeiro nome do parceiro que indicou. */
  parceiro: string;
  /** Ex.: #0006. */
  codigo: string;
  /** Linha de produto: CDC, Refinanciamento… */
  produto: string;
  valor: string;
  valorAprovado: string;
  documentos: string;
  /** F41: proposta sem parceiro (criada no painel) não fala em "parceiro que te indicou". */
  semParceiro?: boolean;
}

/** F41: a quem o cliente recorre: o parceiro que indicou ou a própria Creditamos. */
function contato(v: StageMessageVars): string {
  return v.semParceiro ? 'fale com a Creditamos por aqui' : 'fale com o parceiro que te indicou';
}

type StageText = (v: StageMessageVars) => string;

/**
 * F24: no Seguro Saúde, "Aprovada" é "Cotação enviada" (sem valor) e
 * "Crédito liberado" é "Plano ativo". As outras etapas usam os textos gerais.
 */
export const HEALTH_STAGE_MESSAGES: Partial<
  Record<ProposalStage, { partner: StageText; client: StageText }>
> = {
  CLIENT_AUTHORIZED: {
    partner: (v) =>
      `Olá, ${v.parceiro}! ${v.cliente} autorizou a cotação ${v.codigo} (${v.produto}). ` +
      'Um especialista já está cotando, e vamos te avisar por aqui a cada etapa.',
    client: (v) =>
      `Olá, ${v.cliente}! Recebemos sua autorização para a cotação ${v.codigo} (${v.produto}). ` +
      'Agora vamos buscar as melhores opções de plano e avisaremos por aqui a cada etapa.',
  },
  APPROVED: {
    partner: (v) => `${v.parceiro}, a cotação ${v.codigo} foi enviada para ${v.cliente}.`,
    client: (v) =>
      `${v.cliente}, a cotação do seu Seguro Saúde (${v.codigo}) está pronta. ` +
      'O especialista vai te mostrar as opções e tirar suas dúvidas.',
  },
  CREDIT_RELEASED: {
    partner: (v) =>
      `${v.parceiro}, o plano de saúde da indicação ${v.codigo} (${v.cliente}) está ativo. Obrigado pela indicação!`,
    client: (v) =>
      `${v.cliente}, seu plano de saúde (${v.codigo}) está ativo! Obrigado por confiar na Creditamos.`,
  },
};

export const STAGE_MESSAGES: Record<ProposalStage, { partner: StageText; client: StageText }> = {
  CLIENT_AUTHORIZED: {
    partner: (v) =>
      `Olá, ${v.parceiro}! ${v.cliente} autorizou a indicação ${v.codigo} (${[v.produto, v.valor].filter(Boolean).join(', ')}). ` +
      'A proposta já está em análise, e vamos te avisar por aqui a cada etapa.',
    client: (v) =>
      `Olá, ${v.cliente}! Recebemos sua autorização para a solicitação ${v.codigo} (${[v.produto, v.valor].filter(Boolean).join(', ')}). ` +
      'Agora vamos buscar a melhor condição para você e avisaremos por aqui a cada etapa.',
  },
  CLIENT_DECLINED: {
    partner: (v) =>
      `Olá, ${v.parceiro}. ${v.cliente} não autorizou a indicação ${v.codigo}, e ela foi encerrada. ` +
      'Se for engano, fale com a gente por aqui.',
    client: (v) =>
      `Tudo certo, ${v.cliente}. A solicitação ${v.codigo} foi cancelada, e nenhum dado seu será consultado.`,
  },
  IN_REVIEW: {
    partner: (v) => `${v.parceiro}, a indicação ${v.codigo} (${v.cliente}) está em análise.`,
    client: (v) =>
      `${v.cliente}, sua solicitação ${v.codigo} está em análise. ` +
      'Um especialista da Creditamos pode entrar em contato com você nos próximos dias.',
  },
  PENDING_DOCUMENTS: {
    partner: (v) =>
      `${v.parceiro}, a indicação ${v.codigo} (${v.cliente}) está aguardando estes documentos: ` +
      `${v.documentos}. Se puder, ajude o cliente a enviar.`,
    client: (v) =>
      `${v.cliente}, para continuar sua solicitação ${v.codigo}, precisamos destes documentos: ${v.documentos}. ` +
      'O especialista que cuida da sua solicitação vai te orientar sobre o envio.',
  },
  APPROVED: {
    partner: (v) =>
      `Boa notícia, ${v.parceiro}! A indicação ${v.codigo} (${v.cliente}) foi aprovada no valor de ${v.valorAprovado}.`,
    client: (v) =>
      `Boa notícia, ${v.cliente}! Sua solicitação ${v.codigo} foi aprovada no valor de ${v.valorAprovado}. ` +
      'O especialista vai falar com você sobre os próximos passos do contrato.',
  },
  CONTRACT_SENT: {
    partner: (v) =>
      `${v.parceiro}, o contrato da indicação ${v.codigo} (${v.cliente}) foi enviado para assinatura.`,
    client: (v) =>
      `${v.cliente}, o contrato da sua solicitação ${v.codigo} foi enviado. ` +
      'Siga as orientações do especialista para conferir e assinar.',
  },
  CREDIT_RELEASED: {
    partner: (v) =>
      `${v.parceiro}, o crédito da indicação ${v.codigo} (${v.cliente}) foi liberado. Obrigado pela indicação!`,
    client: (v) =>
      `${v.cliente}, o crédito da sua solicitação ${v.codigo} foi liberado! Obrigado por confiar na Creditamos.`,
  },
  NOT_APPROVED: {
    partner: (v) =>
      `${v.parceiro}, infelizmente a indicação ${v.codigo} (${v.cliente}) não foi aprovada desta vez.`,
    client: (v) =>
      `${v.cliente}, infelizmente não conseguimos aprovar sua solicitação ${v.codigo} neste momento. ` +
      `Se sua situação mudar, ${contato(v)} para tentarmos de novo.`,
  },
  CANCELLED: {
    partner: (v) => `${v.parceiro}, a indicação ${v.codigo} (${v.cliente}) foi cancelada.`,
    client: (v) =>
      `${v.cliente}, sua solicitação ${v.codigo} foi cancelada. ` +
      `Se tiver dúvidas, ${contato(v)}.`,
  },
};

// ── F16: menu de etapas do operador ──────────────────────────────────────────

export interface OperatorStageOption {
  key: string;
  label: string;
}

export function operator_stage_menu_message(
  detail: string,
  options: OperatorStageOption[],
): string {
  const lines: string = options.map((option) => `${option.key} - ${option.label}`).join('\n');
  return `${detail}\n\nRegistre a etapa:\n${lines}`;
}

export const OPERATOR_DOCUMENTS_MESSAGE: string =
  'Quais documentos estão pendentes? Digite a lista em uma mensagem (ex.: comprovante de renda, CNH).';

export const OPERATOR_APPROVED_AMOUNT_MESSAGE: string =
  'Qual o valor aprovado? Digite só o valor (ex.: 45.000,00).';

export const OPERATOR_INVALID_AMOUNT_MESSAGE: string =
  'Valor inválido. Digite o valor aprovado, ex.: 45.000,00.';

export function operator_stage_confirmed_message(label: string, notified: boolean): string {
  return notified
    ? `Etapa registrada: ${label}. Os avisos foram enviados por aqui.`
    : `Etapa registrada: ${label}.`;
}

/** F60: enviado ao contato do Link 1 quando a equipe aprova. */
export function registration_link_message(name: string, url: string): string {
  return (
    `Olá, ${firstName(name)}! Seu cadastro de parceiro na Creditamos foi aprovado.\n\n` +
    `Para terminar, preencha seus dados e envie os documentos por este link:\n${url}\n\n` +
    'Assim que você enviar, já pode indicar clientes por aqui.'
  );
}

/** F60: o contato aprovado chama o bot antes de terminar o Link 2. */
export function registration_pending_message(url: string): string {
  return (
    'Olá! Seu cadastro de parceiro foi aprovado, mas ainda falta terminar.\n\n' +
    `Preencha seus dados e envie os documentos por este link:\n${url}\n\n` +
    'Depois disso, é só mandar um oi para indicar.'
  );
}

/** F60: o Link 2 voltou preenchido e o parceiro foi criado. */
export function registration_done_message(name: string): string {
  return (
    `Pronto, ${firstName(name)}! Seu cadastro de parceiro na Creditamos está completo.\n\n` +
    'Para indicar um cliente, é só mandar um oi aqui.'
  );
}
