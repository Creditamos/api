import type { ValidationError } from 'class-validator';

/**
 * P52: mensagens de erro da API em português.
 *
 * As regras (DTOs e services) continuam com as mensagens originais nos logs;
 * aqui elas viram texto para quem usa o painel. Duas frentes:
 * - `validationErrorsToMessages`: erros do ValidationPipe, com o nome do campo;
 * - `translateErrorMessage`: mensagens genéricas em inglês das exceções.
 */

const FIELD_LABELS: Readonly<Record<string, string>> = {
  account: 'Conta',
  account_digit: 'Dígito da conta',
  account_type: 'Tipo de conta',
  accepted_term: 'Termo de aceite',
  agency: 'Agência',
  allowed_person_types: 'Tipos de pessoa',
  bank_code: 'Banco',
  birth_date: 'Data de nascimento',
  class_id: 'Classe',
  client_document: 'Documento do cliente',
  client_types: 'Público',
  code: 'Código',
  cpf: 'CPF',
  description: 'Descrição',
  document: 'Documento',
  document_number: 'CPF/CNPJ',
  down_payment: 'Entrada',
  email: 'E-mail',
  full_name: 'Nome completo',
  group_id: 'Grupo',
  headquarters_id: 'Matriz',
  is_active: 'Situação',
  kind: 'Tipo',
  master_agent_id: 'Agente master',
  message: 'Mensagem',
  name: 'Nome',
  new_client: 'Novo cliente',
  notes: 'Anotações',
  operator_id: 'Operador',
  password: 'Senha',
  person_type: 'Tipo de pessoa',
  phone: 'Telefone',
  product_id: 'Produto',
  region: 'Região',
  requested_amount: 'Valor solicitado',
  responsible_cpf: 'CPF do responsável',
  responsible_email: 'E-mail do responsável',
  responsible_name: 'Nome do responsável',
  responsible_phone: 'Telefone do responsável',
  rg: 'RG',
  role_ids: 'Perfis',
  scope_ids: 'Permissões',
  status: 'Status',
  subclass_id: 'Subclasse',
  subgroup_id: 'Subgrupo',
  supplier_id: 'Fornecedor',
};

export function fieldLabel(property: string): string {
  const label: string | undefined = FIELD_LABELS[property];
  if (label) return label;
  const words: string = property.replace(/_id$/, '').replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function firstNumber(text: string): string {
  return text.match(/-?\d+(?:\.\d+)?/)?.[0] ?? '';
}

/** Mensagem escrita no DTO em português (não começa com o nome do campo). */
function isCustomPortuguese(property: string, message: string): boolean {
  return !message.startsWith(`${property} `) && !/^(each value in|property )/.test(message);
}

function constraintMessage(property: string, type: string, original: string): string {
  if (isCustomPortuguese(property, original)) return original;

  const label: string = fieldLabel(property);
  const many: boolean = original.startsWith('each value in');

  switch (type) {
    case 'whitelistValidation':
      return `O campo "${property}" não é aceito aqui.`;
    case 'isNotEmpty':
    case 'isDefined':
      return `${label}: preenchimento obrigatório.`;
    case 'minLength':
      return `${label}: informe ao menos ${firstNumber(original)} caracteres.`;
    case 'maxLength':
      return `${label}: no máximo ${firstNumber(original)} caracteres.`;
    case 'isUuid':
      return many ? `${label}: há um item inválido.` : `${label}: valor inválido.`;
    case 'isEmail':
      return `${label}: e-mail inválido.`;
    case 'isIn':
    case 'isEnum':
      return `${label}: opção inválida.`;
    case 'isNumber':
    case 'isInt':
    case 'isNumberString':
      return `${label}: informe um número.`;
    case 'min':
      return `${label}: o mínimo é ${firstNumber(original)}.`;
    case 'max':
      return `${label}: o máximo é ${firstNumber(original)}.`;
    case 'isBoolean':
      return `${label}: valor inválido (sim ou não).`;
    case 'isArray':
    case 'arrayNotEmpty':
    case 'arrayMinSize':
      return `${label}: selecione ao menos um item.`;
    case 'isDateString':
    case 'isDate':
      return `${label}: data inválida.`;
    case 'isString':
      return `${label}: valor inválido.`;
    default:
      return `${label}: valor inválido.`;
  }
}

export interface TranslatedValidation {
  messages: string[];
  errors: Record<string, string[]>;
}

/** Erros do ValidationPipe → mensagens em português, agrupadas por campo. */
export function validationErrorsToMessages(
  validationErrors: ValidationError[],
  parent: string = '',
): TranslatedValidation {
  const result: TranslatedValidation = { messages: [], errors: {} };

  for (const error of validationErrors) {
    const path: string = parent ? `${parent}.${error.property}` : error.property;

    const constraints: [string, string][] = Object.entries(error.constraints ?? {});
    if (constraints.length > 0) {
      // Uma mensagem por campo: vazio → obrigatório; senão, a regra mais específica.
      const empty: boolean =
        error.value === undefined ||
        error.value === null ||
        (typeof error.value === 'string' && error.value.trim() === '');
      const [type, original] = constraints.find(([name]) => name !== 'isString') ??
        constraints[0] ?? ['', ''];
      const message: string =
        empty && type !== 'whitelistValidation'
          ? `${fieldLabel(error.property)}: preenchimento obrigatório.`
          : constraintMessage(error.property, type, original);
      result.messages.push(message);
      result.errors[path] = [message];
    }

    if (error.children && error.children.length > 0) {
      const nested: TranslatedValidation = validationErrorsToMessages(error.children, path);
      result.messages.push(...nested.messages);
      Object.assign(result.errors, nested.errors);
    }
  }

  return result;
}

const RESOURCE_LABELS: Readonly<Record<string, string>> = {
  client: 'Cliente',
  'client class': 'Classe',
  'client subclass': 'Subclasse',
  'client group': 'Grupo',
  'client subgroup': 'Subgrupo',
  headquarters: 'Matriz',
  'master agent': 'Agente master',
  operator: 'Operador',
  product: 'Produto',
  proposal: 'Proposta',
  role: 'Perfil',
  roles: 'Perfis',
  scopes: 'Permissões',
  signature: 'Assinatura',
  supplier: 'Fornecedor',
  'supplier class': 'Classe do fornecedor',
  'supplier subclass': 'Subclasse do fornecedor',
  user: 'Usuário',
};

const FEMININE: ReadonlySet<string> = new Set([
  'Classe',
  'Subclasse',
  'Proposta',
  'Assinatura',
  'Classe do fornecedor',
  'Subclasse do fornecedor',
  'Permissões',
]);

const PLURAL: ReadonlySet<string> = new Set(['Perfis', 'Permissões']);

function notFound(label: string): string {
  const feminine: boolean = FEMININE.has(label);
  if (PLURAL.has(label)) return `${label} não encontrad${feminine ? 'as' : 'os'}.`;
  return `${label} não encontrad${feminine ? 'a' : 'o'}.`;
}

const ALREADY_IN_USE_LABELS: Readonly<Record<string, string>> = {
  email: 'Este e-mail já está em uso.',
  'operator email': 'Este e-mail já está em uso por outro operador.',
  'operator cpf': 'Este CPF já está cadastrado para outro operador.',
  'operator code': 'Este código já está em uso por outro operador.',
  'supplier code': 'Este código já está em uso por outro fornecedor.',
  'role name': 'Já existe um perfil com este nome.',
  'client class code': 'Este código já está em uso por outra classe.',
  'client subclass code': 'Este código já está em uso por outra subclasse.',
  'client group code': 'Este código já está em uso por outro grupo.',
  'client subgroup code': 'Este código já está em uso por outro subgrupo.',
};

const EXACT: Readonly<Record<string, string>> = {
  'Internal server error':
    'Erro inesperado no servidor. Tente de novo; se continuar, avise o suporte.',
  Unauthorized: 'Sua sessão expirou ou não é válida. Entre de novo.',
  Forbidden: 'Você não tem permissão para esta ação.',
  'You cannot deactivate your own account': 'Você não pode desativar o próprio usuário.',
  'You cannot change your own roles': 'Você não pode alterar os próprios perfis.',
  'Empty file upload': 'O arquivo enviado está vazio.',
  'Invalid status transition': 'Esta mudança de status não é permitida.',
  'subclass does not belong to the informed class': 'A subclasse não pertence à classe escolhida.',
  'subgroup does not belong to the informed group': 'O subgrupo não pertence ao grupo escolhido.',
  'Product not available for this company': 'Produto não disponível para esta empresa.',
  'document_number must be a valid CPF or CNPJ': 'CPF/CNPJ inválido.',
  'Invalid CPF': 'CPF inválido.',
  'Invalid CNPJ': 'CNPJ inválido.',
  'Send at least one file: `front` and/or `back`': 'Envie ao menos um arquivo (frente ou verso).',
  'Send the image in the `file` field': 'Envie a imagem da foto.',
  'Validation failed (uuid is expected)': 'Identificador inválido.',
  'Validation failed (numeric string is expected)': 'Número inválido.',
};

/** Mensagens genéricas em inglês das exceções → português. As demais passam como estão. */
export function translateErrorMessage(message: string): string {
  const exact: string | undefined = EXACT[message];
  if (exact) return exact;

  const notFoundMatch: RegExpMatchArray | null = message.match(
    /^([A-Za-z ]+?) not found(?: or inactive)?(?::.*)?$/i,
  );
  if (notFoundMatch) {
    const label: string | undefined = RESOURCE_LABELS[notFoundMatch[1].trim().toLowerCase()];
    if (label) return notFound(label);
  }

  const inUseMatch: RegExpMatchArray | null = message.match(
    /^([A-Za-z ]+?) already in use(?::.*)?$/i,
  );
  if (inUseMatch) {
    const text: string | undefined = ALREADY_IN_USE_LABELS[inUseMatch[1].trim().toLowerCase()];
    if (text) return text;
  }

  const protectedRole: RegExpMatchArray | null = message.match(/^Role name is protected: (.+)$/);
  if (protectedRole) return `O perfil ${protectedRole[1]} é protegido e não pode ser alterado.`;

  const transition: RegExpMatchArray | null = message.match(
    /^Cannot transition from (\w+) to (\w+)/i,
  );
  if (transition) return 'Esta mudança de status não é permitida.';

  return message;
}
