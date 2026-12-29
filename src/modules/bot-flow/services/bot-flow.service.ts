import { randomBytes } from 'node:crypto';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable, Logger } from '@nestjs/common';
import { randomUUIDv7 } from 'bun';
import {
  acceptanceUrl,
  operatorAcceptanceUrl,
  partnerAcceptanceUrl,
  registrationUrl,
} from '../../../common/config/acceptance.config';
import { Document } from '../../../value-objects/document.vo';
import { Email } from '../../../value-objects/email.vo';
import { Money } from '../../../value-objects/money.vo';
import { Phone } from '../../../value-objects/phone.vo';
import { ProposalStatus, ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';
import {
  BANK_ROUTING_POPULATE,
  BankRoutingService,
  type BankStep,
} from '../../bank-routing/bank-routing.service';
import { Client } from '../../clients/entities/client.entity';
import { ClientClass, type ClientPersonType } from '../../clients/entities/client-class.entity';
import { ClientProductLine } from '../../clients/entities/client-product-line.entity';
import { IndicationRelease } from '../../clients/entities/indication-release.entity';
import { nextClientCode } from '../../clients/utils/client-code.util';
import { Operator } from '../../operators/entities/operator.entity';
import { ProductSubclass } from '../../products/entities/product-subclass.entity';
import {
  ASSET_TYPE_LABELS,
  type AssetType,
  CreditProposal,
  type VehicleDocument,
} from '../../proposals/entities/credit-proposal.entity';
import { OperatorTermAcceptance } from '../../proposals/entities/operator-term-acceptance.entity';
import {
  BANK_REJECTION_REASONS,
  type BankRejectionReason,
} from '../../proposals/entities/proposal-bank-attempt.entity';
import {
  PROPOSAL_EVENT_TYPES,
  ProposalEvent,
} from '../../proposals/entities/proposal-event.entity';
import {
  acceptedOperatorTerm,
  acceptedProposalIds,
  issueOperatorTerm,
  proposalValueLabel,
} from '../../proposals/operator-terms/operator-terms';
import {
  HEALTH_STAGE_LABELS,
  isHealthProposal,
  operatorStagesFor,
  type StageInput,
} from '../../proposals/stages/proposal-stages';
import { StorageService } from '../../storage/storage.service';
import type { InboundMedia } from '../../whatsapp/adapters/evolution-payload.adapter';
import {
  ConsultationLog,
  type ConsultationOutcome,
} from '../../whatsapp/entities/consultation-log.entity';
import { type DownloadedMedia, WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import { BotMessage } from '../entities/bot-message.entity';
import { BotSession, type BotStep, VEHICLE_DOCUMENTS_KEY } from '../entities/bot-session.entity';
import {
  PARTNER_TERM_TTL_MS,
  PartnerTermAcceptance,
} from '../entities/partner-term-acceptance.entity';
import {
  ACCOUNT_PROMPT,
  AGENCY_PROMPT,
  AMOUNT_PROMPT,
  AMOUNT_ZERO_MESSAGE,
  ASSET_TYPE_PROMPT,
  aceite_message,
  BIRTH_DATE_INVALID_MESSAGE,
  BIRTH_DATE_UNDERAGE_MESSAGE,
  bank_code_prompt,
  birth_date_prompt,
  blocked_indication_notice,
  CANCEL_TIP_MESSAGE,
  CLIENT_CNPJ_PROMPT,
  CLIENT_NAME_EDIT_PROMPT,
  CNPJ_LOOKUP_UNAVAILABLE_MESSAGE,
  CNPJ_NOT_FOUND_MESSAGE,
  COMPANY_CONFIRMATION_INVALID_MESSAGE,
  CONFIRMATION_INVALID_MESSAGE,
  CORRECTION_PROMPT,
  client_already_registered_message,
  company_confirmation_message,
  confirmation_message,
  correction_menu_invalid_message,
  correction_menu_message,
  cpf_prompt,
  DOWN_PAYMENT_PROMPT,
  down_payment_too_high_message,
  health_aceite_message,
  INDICATION_CANCELLED_MESSAGE,
  INVALID_ACCOUNT_MESSAGE,
  INVALID_AGENCY_MESSAGE,
  INVALID_ASSET_TYPE_MESSAGE,
  INVALID_BANK_CODE_MESSAGE,
  INVALID_EMAIL_MESSAGE,
  INVALID_NUMBER_MESSAGE,
  INVALID_PHONE_MESSAGE,
  INVALID_SESSION_MESSAGE,
  INVALID_VEHICLE_MODEL_MESSAGE,
  indication_already_registered_message,
  invalid_client_document_message,
  invalid_name_message,
  invalid_vehicle_year_message,
  LICENSE_PLATE_INVALID_MESSAGE,
  LICENSE_PLATE_PROMPT,
  NAME_PROMPT,
  NO_PRODUCT_LINES_MESSAGE,
  OPERATOR_APPROVED_AMOUNT_MESSAGE,
  OPERATOR_DOCUMENT_FAILED_MESSAGE,
  OPERATOR_DOCUMENTS_MESSAGE,
  OPERATOR_INVALID_AMOUNT_MESSAGE,
  OPERATOR_REJECT_REASON_MESSAGE,
  OPERATOR_TERM_UNAVAILABLE_MESSAGE,
  type OperatorMenuOption,
  type OperatorStageOption,
  operator_authenticated_message,
  operator_invalid_proposal_index_message,
  operator_menu_message,
  operator_proposal_unavailable_message,
  operator_rejection_confirmed_message,
  operator_stage_confirmed_message,
  operator_stage_menu_message,
  operator_term_declined_message,
  operator_term_required_message,
  operator_term_signed_message,
  PARTNER_TERM_ALREADY_SIGNED_MESSAGE,
  PARTNER_TERM_DECLINED_MESSAGE,
  PARTNER_TERM_MISSING_MESSAGE,
  PARTNER_TERM_SIGNED_MESSAGE,
  PARTNER_TERM_SIGNED_RESTART_MESSAGE,
  PERSON_TYPE_PROMPT,
  PERSON_TYPE_QUESTION,
  PHONE_NOT_REGISTERED_MESSAGE,
  partner_greeting_message,
  partner_term_link_message,
  partner_term_reminder_message,
  person_type_invalid_message,
  product_chosen_message,
  product_menu_invalid_message,
  product_menu_message,
  proposal_code_label,
  proposal_created_message,
  REFI_NOT_PAID_MESSAGE,
  REFI_ONLY_PRODUCT_MESSAGE,
  REFI_OTHER_PRODUCT_MESSAGE,
  RESPONSIBLE_NAME_PROMPT,
  registration_pending_message,
  released_client_message,
  responsible_email_prompt,
  responsible_phone_prompt,
  SUPPORT_REQUESTED_MESSAGE,
  support_request_message,
  VEHICLE_DOCUMENT_DOWNLOAD_FAILED_MESSAGE,
  VEHICLE_DOCUMENT_INVALID_MESSAGE,
  VEHICLE_DOCUMENT_MISSING_MESSAGE,
  VEHICLE_DOCUMENT_PROMPT,
  VEHICLE_MODEL_PROMPT,
  VEHICLE_PAID_INVALID_MESSAGE,
  VEHICLE_PAID_PROMPT,
  VEHICLE_YEAR_PROMPT,
  vehicle_document_added_message,
  vehicle_document_limit_message,
} from '../messages/bot-messages';
import {
  buildHealthQuote,
  HEALTH_QUESTIONNAIRE,
  healthQuoteSummary,
} from '../questionnaires/health';
import {
  type AnswerOutcome,
  type Answers,
  answerQuestion,
  nextQuestion,
  type Question,
  type QuestionnaireContext,
} from '../questionnaires/questionnaire';
import {
  type BirthDateResult,
  BOT_PRODUCT_LINES,
  type BotProductLine,
  botLinesFor,
  isSkipPlate,
  isValidPersonName,
  type ProductType,
  parseAccount,
  parseAgency,
  parseAssetType,
  parseBankCode,
  parseBirthDate,
  parseMobilePhone,
  parseMoneyInput,
  parsePersonType,
  parsePlate,
  parseVehicleModel,
  parseVehicleYear,
  pendingCompanyName,
  pickProductLine,
  productLineLabel,
  toBrl,
} from './bot-flow.util';
import { type CnpjLookupResult, CnpjLookupService } from './cnpj-lookup.service';

const SESSION_TTL_MS: number = 30 * 60 * 1000;
const CONSUMIDOR_FINAL_CLASS_CODE: string = '1';
const PARCEIRO_CLASS_CODE: string = '2';
const PARTNER_SUBCLASS_CODE: string = '1.11';
/** F50: o parceiro cancela com X (antes era 0, que confundia com "sem placa" e "sem entrada"). */
const CANCEL_COMMANDS: string[] = ['x', 'sair', 'cancelar', 'reiniciar', 'menu'];
/** F52: frente, verso e alguma página a mais. */
const MAX_VEHICLE_DOCUMENTS: number = 5;
/** F52: passos que o Refinanciamento deixou de ter; uma conversa parada neles vai para o documento. */
const REFI_REMOVED_STEPS: BotStep[] = [
  'AWAITING_VEHICLE_OWNER',
  'AWAITING_LICENSE_PLATE',
  'AWAITING_VEHICLE_MODEL',
  'AWAITING_VEHICLE_YEAR',
  'AWAITING_VEHICLE_VALUE',
  'AWAITING_AMOUNT',
  'AWAITING_BANK_CODE',
  'AWAITING_AGENCY',
  'AWAITING_ACCOUNT',
];
/** No fluxo do operador, o 0 continua voltando ao menu de propostas. */
const OPERATOR_BACK_COMMANDS: string[] = ['0', ...CANCEL_COMMANDS];
const OPERATOR_STEPS: string[] = [
  'OPERATOR_DECISION',
  'OPERATOR_REJECT_REASON',
  'OPERATOR_DOCUMENTS',
  'OPERATOR_APPROVED_AMOUNT',
];

/** F16: propostas que o operador acompanha pelo WhatsApp até o crédito liberado. */
const OPERATOR_OPEN_STATUSES: readonly ProposalStatusEnum[] = [
  ProposalStatusEnum.AWAITING_OPERATOR,
  ProposalStatusEnum.REVIEW,
  ProposalStatusEnum.PENDING_INFO,
  ProposalStatusEnum.APPROVED,
  ProposalStatusEnum.CONTRACT_SENT,
];

/** Etapas em que o banco ainda pode recusar (antes de aprovar). */
const OPERATOR_REJECTABLE_STATUSES: readonly string[] = [
  ProposalStatusEnum.AWAITING_OPERATOR,
  ProposalStatusEnum.REVIEW,
  ProposalStatusEnum.PENDING_INFO,
];

const OPERATOR_REJECT_KEY: string = '6';

const OPERATOR_STATUS_LABELS: Record<string, string> = {
  REVIEW: 'em análise',
  PENDING_INFO: 'documentos pendentes',
  APPROVED: 'aprovada',
  CONTRACT_SENT: 'contrato enviado',
};

/** F21: como a proposta aparece no menu antes do termo (sem o nome do cliente). */
function lockedProposalLabel(proposal: CreditProposal): string {
  const code: string = proposal_code_label(proposal.code);
  const product: string = proposal.productSubclass?.name ?? proposal.product?.name ?? 'sem produto';
  return `${code ? `Proposta ${code}` : 'Proposta'} (${product}, termo pendente)`;
}

/** F16: só as etapas possíveis a partir da etapa atual. */
function operatorStageOptions(proposal: CreditProposal): OperatorStageOption[] {
  const current: ProposalStatus = ProposalStatus.create(proposal.status);
  const options: OperatorStageOption[] = operatorStagesFor(proposal)
    .filter((stage) => stage.status !== current.value && current.canTransitionTo(stage.status))
    .map((stage) => ({ key: stage.key, label: stage.label }));
  if (OPERATOR_REJECTABLE_STATUSES.includes(current.value)) {
    options.push({ key: OPERATOR_REJECT_KEY, label: 'Recusar' });
  }
  return options;
}

/** F17: motivos da recusa, na ordem do menu do operador. */
const OPERATOR_REJECT_REASONS: readonly BankRejectionReason[] = [
  'SCORE',
  'INCOME',
  'DOCUMENTS',
  'BANK_POLICY',
  'OTHER',
];

function operatorChoice(text: string): string {
  return text.trim().replace(/^0+(?=\d)/, '');
}

const TEMP = {
  personType: 'personType',
  productType: 'productType',
  productOptions: 'productOptions',
  clientName: 'clientName',
  clientDocument: 'clientDocument',
  responsibleName: 'responsibleName',
  responsibleCpf: 'responsibleCpf',
  birthDate: 'birthDate',
  responsiblePhone: 'responsiblePhone',
  responsibleEmail: 'responsibleEmail',
  assetType: 'assetType',
  licensePlate: 'licensePlate',
  amount: 'amount',
  partnerTermId: 'partnerTermId',
  downPayment: 'downPayment',
  bankCode: 'bankCode',
  vehiclePaidOff: 'vehiclePaidOff',
  vehicleOwner: 'vehicleOwner',
  vehicleModel: 'vehicleModel',
  vehicleYear: 'vehicleYear',
  vehicleValue: 'vehicleValue',
  agency: 'agency',
  account: 'account',
  accountDigit: 'accountDigit',
  questionnaire: 'questionnaire',
  operatorProposals: 'operatorProposals',
  activeOperatorProposalId: 'activeOperatorProposalId',
  editing: 'editing',
  /** F51: CPF ou CNPJ já cadastrado que o parceiro acabou de digitar ("cpf:…" ou "cnpj:…"). */
  duplicateDocument: 'duplicateDocument',
  /** F52: arquivos do documento do veículo e o id da proposta que vai recebê-los. */
  vehicleDocuments: VEHICLE_DOCUMENTS_KEY,
  draftProposalId: 'draftProposalId',
  /** F55: dados que vêm do cadastro de um cliente liberado; o bot não pergunta nem mostra. */
  keptData: 'keptData',
} as const;

/** F55: o que pode vir do cadastro, e onde cada dado fica na conversa. */
type KeptData = 'birth' | 'phone' | 'email' | 'account';
const KEPT_KEYS: Record<KeptData, readonly string[]> = {
  birth: [TEMP.birthDate],
  phone: [TEMP.responsiblePhone],
  email: [TEMP.responsibleEmail],
  account: [TEMP.bankCode, TEMP.agency, TEMP.account, TEMP.accountDigit],
};

interface OutboundMessage {
  phone: string;
  text: string;
  /** F52: envia o arquivo; `text` fica só no registro da conversa. */
  file?: { document: VehicleDocument; proposalId: string };
}

/** F49: um item do menu "O que você quer corrigir?". */
interface EditItem {
  key: string;
  label: string;
  /** Passos que fazem parte do item; ao sair deles, o bot volta ao resumo. */
  steps: readonly BotStep[];
}

function vehicleDocumentsOf(session: BotSession): VehicleDocument[] {
  return session.getTempDataKey<VehicleDocument[]>(VEHICLE_DOCUMENTS_KEY) ?? [];
}

function filesLabel(count: number): string {
  return count === 1 ? '1 arquivo' : `${count} arquivos`;
}

interface FlowContext {
  em: EntityManager;
  session: BotSession;
  phone: string;
  text: string;
  /** F52: foto ou arquivo desta mensagem. */
  media?: InboundMedia;
  outbox: OutboundMessage[];
}

/**
 * State-machine driven conversation flow.
 *
 * O canal WhatsApp é exclusivo para Parceiros Autorizados. O parceiro é
 * reconhecido pelo telefone de onde manda a mensagem (F11) e, em seguida, preenche um formulário
 * completo da solicitação de crédito: produto, tipo de cliente (PF/PJ), nome/razão
 * social, responsável (CPF, telefone e email), tipo do bem, placa,
 * valor total e valor da entrada. Ao confirmar, o fluxo cria o lead
 * (Client) e a proposta (CreditProposal aguardando aceite) em uma única
 * transação, já preparando o token de aceite que a fase de consentimento
 * enviará ao cliente.
 *
 * Cada mensagem recebida é processada em uma transação com advisory lock por
 * telefone; as respostas são reunidas em um outbox e entregues após o commit.
 */
@Injectable()
export class BotFlowService {
  private readonly logger: Logger = new Logger(BotFlowService.name);

  public constructor(
    private readonly em: EntityManager,
    private readonly whatsappProvider: WhatsappProvider,
    private readonly cnpjLookup: CnpjLookupService,
    private readonly banks: BankRoutingService,
    private readonly storage: StorageService,
  ) {}

  public async handleMessage(phone: string, text: string, media?: InboundMedia): Promise<void> {
    const canonicalPhone: string = Phone.canonical(phone);
    const cleanText: string = text.trim();
    const outbox: OutboundMessage[] = [];
    const startedAt: Date = new Date();

    if (cleanText.length === 0 && !media) {
      return;
    }
    // F09/F52: o arquivo aparece na conversa guardada só como registro do envio.
    const logText: string = [
      media ? (media.kind === 'image' ? '[Foto enviada]' : '[Arquivo enviado]') : '',
      cleanText,
    ]
      .filter(Boolean)
      .join(' ');

    try {
      await this.em.transactional(
        async (em) => {
          await em
            .getConnection()
            .execute('SELECT pg_advisory_xact_lock(hashtext(?))', [canonicalPhone]);

          // Foto ou arquivo sem legenda fora de hora continua ignorado, como antes da F52.
          const accepted: boolean = !!media && (await this.expectsFile(em, canonicalPhone));
          if (media && !accepted && cleanText.length === 0) return;

          const session: BotSession = await this.acquireSession(em, canonicalPhone);
          session.setExpiresAt(new Date(Date.now() + SESSION_TTL_MS));

          const context: FlowContext = {
            em,
            session,
            phone: canonicalPhone,
            text: accepted ? '' : cleanText,
            media: accepted ? media : undefined,
            outbox,
          };

          // F09: a indicação desta mensagem (o termo do parceiro), antes e depois do passo.
          const termBefore: string | undefined = session.getTempDataKey<string>(TEMP.partnerTermId);
          await this.route(context);
          this.logConversation(em, canonicalPhone, logText, startedAt, outbox, {
            termId: session.getTempDataKey<string>(TEMP.partnerTermId) ?? termBefore,
          });
        },
        { clear: true },
      );
    } catch (error: unknown) {
      this.logger.error(
        `Unhandled error processing message from ${canonicalPhone}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      outbox.length = 0;
      this.reply(
        outbox,
        canonicalPhone,
        'Ocorreu um erro ao processar sua mensagem. Tente de novo em instantes.',
      );
      await this.logOutsideTransaction(canonicalPhone, logText, startedAt, outbox);
    }

    await this.flushOutbox(outbox);
  }

  /** F09: a transação falhou; a mensagem e a resposta de erro ficam guardadas mesmo assim. */
  private async logOutsideTransaction(
    phone: string,
    text: string | null,
    receivedAt: Date,
    outbox: OutboundMessage[],
    termId?: string,
  ): Promise<void> {
    try {
      const em: EntityManager = this.em.fork();
      this.logConversation(em, phone, text, receivedAt, outbox, { termId });
      await em.flush();
    } catch (error: unknown) {
      this.logger.warn(`Falha ao guardar a conversa de ${phone}: ${(error as Error).message}`);
    }
  }

  /** Comandos de cancelar e voltar ao menu; o resto segue o passo da conversa. */
  private async route(context: FlowContext): Promise<void> {
    const command: string = context.text.trim().toLowerCase();
    const step: string | undefined = context.session.currentStep;

    if (step && OPERATOR_STEPS.includes(step) && OPERATOR_BACK_COMMANDS.includes(command)) {
      this.logger.log(`Operator command "${context.text}" during ${step}, going back to menu`);
      context.session.setCurrentStep('OPERATOR_SELECT');
      await this.sendOperatorMenu(context);
      return;
    }

    if (CANCEL_COMMANDS.includes(command)) {
      await this.discardVehicleDocuments(context.session);
      context.session.reset();
      this.reply(context.outbox, context.phone, INDICATION_CANCELLED_MESSAGE);
      return;
    }

    const editing: string | undefined = context.session.getTempDataKey<string>(TEMP.editing);
    const sentBefore: number = context.outbox.length;
    await this.dispatch(context);
    this.finishEditIfDone(context, editing, sentBefore);
  }

  /**
   * F49: corrigindo um item do resumo, quando a resposta sai dos passos do
   * item (o bot ia para a próxima pergunta do fluxo), descarta essa pergunta e
   * volta ao resumo. Avisos dados antes dela (ex.: o de 90% no Refinanciamento)
   * ficam.
   */
  private finishEditIfDone(
    context: FlowContext,
    editing: string | undefined,
    sentBefore: number,
  ): void {
    const { session, outbox } = context;
    if (!editing || session.getTempDataKey<string>(TEMP.editing) !== editing) return;
    const step: BotStep = session.currentStep;
    if (step === 'CONFIRMATION' || step === 'IDLE') return;
    const item: EditItem | undefined = this.editItems(session).find((i) => i.key === editing);
    if (item?.steps.includes(step)) return;
    if (outbox.length > sentBefore) outbox.pop();
    this.askConfirmation(context);
  }

  /**
   * F49: o que dá para corrigir no resumo, na ordem das perguntas. O último
   * item ("Refazer tudo") é tratado à parte.
   */
  private editItems(session: BotSession): EditItem[] {
    // F55: o que vem do cadastro só o administrador muda, no painel.
    const kept: readonly string[] = this.keptData(session);
    return this.allEditItems(session).filter((item) => !kept.includes(item.key));
  }

  private allEditItems(session: BotSession): EditItem[] {
    const corporate: boolean = this.isCorporateIndication(session);
    const product: ProductType | undefined = session.getTempDataKey<ProductType>(TEMP.productType);
    const items: EditItem[] = corporate
      ? [
          {
            key: 'company',
            label: 'Empresa (CNPJ)',
            steps: ['AWAITING_CLIENT_CNPJ', 'AWAITING_COMPANY_CONFIRMATION'],
          },
          { key: 'name', label: 'Nome do sócio', steps: ['AWAITING_RESPONSIBLE_NAME'] },
          { key: 'cpf', label: 'CPF do sócio', steps: ['AWAITING_RESPONSIBLE_CPF'] },
          { key: 'birth', label: 'Nascimento do sócio', steps: ['AWAITING_BIRTH_DATE'] },
          { key: 'phone', label: 'WhatsApp do sócio', steps: ['AWAITING_RESPONSIBLE_PHONE'] },
          { key: 'email', label: 'E-mail do sócio', steps: ['AWAITING_RESPONSIBLE_EMAIL'] },
        ]
      : [
          { key: 'name', label: 'Nome do cliente', steps: ['AWAITING_NAME'] },
          { key: 'cpf', label: 'CPF', steps: ['AWAITING_RESPONSIBLE_CPF'] },
          { key: 'birth', label: 'Data de nascimento', steps: ['AWAITING_BIRTH_DATE'] },
          { key: 'phone', label: 'WhatsApp', steps: ['AWAITING_RESPONSIBLE_PHONE'] },
          { key: 'email', label: 'E-mail', steps: ['AWAITING_RESPONSIBLE_EMAIL'] },
        ];
    if (product === 'SAUDE') {
      items.push({ key: 'plan', label: 'Plano e pessoas', steps: ['AWAITING_QUESTIONNAIRE'] });
      return items;
    }
    if (product === 'REFINANCIAMENTO') {
      items.push(
        {
          key: 'asset',
          label: 'Tipo do veículo e quitação',
          steps: ['AWAITING_ASSET_TYPE', 'AWAITING_VEHICLE_PAID'],
        },
        {
          key: 'document',
          label: 'Documento do veículo',
          steps: ['AWAITING_VEHICLE_DOCUMENT'],
        },
      );
      return items;
    }
    items.push(
      {
        key: 'asset',
        label: 'Tipo, placa, modelo e ano do bem',
        steps: [
          'AWAITING_ASSET_TYPE',
          'AWAITING_LICENSE_PLATE',
          'AWAITING_VEHICLE_MODEL',
          'AWAITING_VEHICLE_YEAR',
        ],
      },
      {
        key: 'values',
        label: 'Valor do bem e entrada',
        steps: ['AWAITING_AMOUNT', 'AWAITING_DOWN_PAYMENT'],
      },
    );
    items.push({
      key: 'account',
      label: 'Conta corrente',
      steps: ['AWAITING_BANK_CODE', 'AWAITING_AGENCY', 'AWAITING_ACCOUNT'],
    });
    return items;
  }

  /** F49: começa a correção de um item: a primeira pergunta dele. */
  private startEdit(context: FlowContext, item: EditItem): void {
    const { session, phone, outbox } = context;
    const corporate: boolean = this.isCorporateIndication(session);
    session.setTempData(TEMP.editing, item.key);
    if (item.key === 'plan') {
      this.startQuestionnaire(context);
      return;
    }
    const first: Record<string, [BotStep, string]> = {
      company: ['AWAITING_CLIENT_CNPJ', CLIENT_CNPJ_PROMPT],
      name: corporate
        ? ['AWAITING_RESPONSIBLE_NAME', RESPONSIBLE_NAME_PROMPT]
        : ['AWAITING_NAME', CLIENT_NAME_EDIT_PROMPT],
      cpf: ['AWAITING_RESPONSIBLE_CPF', cpf_prompt(corporate)],
      birth: ['AWAITING_BIRTH_DATE', birth_date_prompt(corporate)],
      phone: ['AWAITING_RESPONSIBLE_PHONE', responsible_phone_prompt(corporate)],
      email: ['AWAITING_RESPONSIBLE_EMAIL', responsible_email_prompt(corporate)],
      asset: ['AWAITING_ASSET_TYPE', ASSET_TYPE_PROMPT],
      values: ['AWAITING_AMOUNT', AMOUNT_PROMPT],
      document: ['AWAITING_VEHICLE_DOCUMENT', VEHICLE_DOCUMENT_PROMPT],
      account: ['AWAITING_BANK_CODE', bank_code_prompt(corporate)],
    };
    const [step, prompt] = first[item.key];
    session.setCurrentStep(step);
    this.reply(outbox, phone, prompt);
  }

  /** F49: escolha no menu "O que você quer corrigir?". */
  private async handleCorrectionField(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const items: EditItem[] = this.editItems(session);
    const count: number = items.length + 1;
    const answer: string = operatorChoice(text);
    const index: number = /^\d+$/.test(answer) ? Number(answer) : 0;
    if (index < 1 || index > count) {
      this.reply(outbox, phone, correction_menu_invalid_message(count));
      return;
    }
    if (index === count) {
      await this.discardVehicleDocuments(session);
      this.restartClientData(context);
      return;
    }
    this.startEdit(context, items[index - 1]);
  }

  /** "Refazer tudo": fica o produto escolhido e o termo assinado; os dados do cliente são refeitos. */
  private restartClientData(context: FlowContext): void {
    const { session, phone, outbox } = context;
    const productType: ProductType | undefined = session.getTempDataKey<ProductType>(
      TEMP.productType,
    );
    const productOptions: ProductType[] | undefined = session.getTempDataKey<ProductType[]>(
      TEMP.productOptions,
    );
    const partnerTermId: string | undefined = session.getTempDataKey<string>(TEMP.partnerTermId);
    session.clearTempData();
    if (productType) session.setTempData(TEMP.productType, productType);
    if (productOptions) session.setTempData(TEMP.productOptions, productOptions);
    if (partnerTermId) session.setTempData(TEMP.partnerTermId, partnerTermId);
    session.setCurrentStep('AWAITING_PERSON_TYPE');
    this.reply(outbox, phone, CORRECTION_PROMPT);
  }

  /**
   * F09: guarda a mensagem recebida e as respostas, ligadas à indicação (termo
   * do parceiro) quando são da conversa deste telefone.
   */
  private logConversation(
    em: EntityManager,
    phone: string,
    text: string | null,
    receivedAt: Date,
    outbox: OutboundMessage[],
    options: { termId?: string },
  ): void {
    const term: PartnerTermAcceptance | undefined = options.termId
      ? em.getReference(PartnerTermAcceptance, options.termId)
      : undefined;
    if (text !== null) {
      em.persist(
        BotMessage.create({
          phone,
          direction: 'IN',
          text,
          partnerTerm: term,
          createdAt: receivedAt,
        }),
      );
    }
    let at: number = Math.max(Date.now(), receivedAt.getTime() + 1);
    for (const message of outbox) {
      const to: string = this.canonicalOrRaw(message.phone);
      em.persist(
        BotMessage.create({
          phone: to,
          direction: 'OUT',
          text: message.text,
          partnerTerm: to === phone ? term : undefined,
          createdAt: new Date(at),
        }),
      );
      at += 1;
    }
  }

  private canonicalOrRaw(phone: string): string {
    try {
      return Phone.canonical(phone);
    } catch {
      return phone.replace(/\D/g, '');
    }
  }

  private async dispatch(context: FlowContext): Promise<void> {
    const step = context.session.currentStep;
    this.logger.log(`Step ${step} for ${context.phone}: "${context.text}"`);

    // F41: operador desativado no meio da conversa não continua no menu.
    if (step.startsWith('OPERATOR_') && !(await this.operatorStillActive(context))) {
      this.logger.log(`Operator of ${context.phone} is no longer active, closing the menu`);
      context.session.reset();
      return this.handleGreeting(context);
    }

    if (
      REFI_REMOVED_STEPS.includes(step) &&
      context.session.getTempDataKey<ProductType>(TEMP.productType) === 'REFINANCIAMENTO'
    ) {
      this.askVehicleDocument(context);
      return;
    }

    switch (step) {
      case 'IDLE':
      case 'AWAITING_LINK':
        return this.handleGreeting(context);
      case 'AWAITING_TERM_ACCEPTANCE':
      case 'AWAITING_PARTNER_TERM':
        return this.handlePartnerTermWaiting(context);
      case 'AWAITING_PRODUCT':
        return this.handleProductType(context);
      case 'AWAITING_PERSON_TYPE':
        return this.handlePersonType(context);
      case 'AWAITING_NAME':
        return this.handleName(context);
      case 'AWAITING_TRADE_NAME':
        return this.handleTradeName(context);
      case 'AWAITING_CLIENT_CNPJ':
        return this.handleClientCnpj(context);
      case 'AWAITING_COMPANY_CONFIRMATION':
        return this.handleCompanyConfirmation(context);
      case 'AWAITING_RESPONSIBLE_NAME':
        return this.handleResponsibleName(context);
      case 'AWAITING_RESPONSIBLE_CPF':
        return this.handleResponsibleCpf(context);
      case 'AWAITING_BIRTH_DATE':
        return this.handleBirthDate(context);
      case 'AWAITING_RESPONSIBLE_PHONE':
        return this.handleResponsiblePhone(context);
      case 'AWAITING_RESPONSIBLE_EMAIL':
        return this.handleResponsibleEmail(context);
      case 'AWAITING_ASSET_TYPE':
        return this.handleAssetType(context);
      case 'AWAITING_LICENSE_PLATE':
        return this.handleLicensePlate(context);
      case 'AWAITING_QUESTIONNAIRE':
        return this.handleQuestionnaire(context);
      case 'AWAITING_AMOUNT':
        return this.handleAmount(context);
      case 'AWAITING_DOWN_PAYMENT':
        return this.handleDownPayment(context);
      case 'AWAITING_VEHICLE_PAID':
        return this.handleVehiclePaid(context);
      case 'AWAITING_VEHICLE_DOCUMENT':
        return this.handleVehicleDocument(context);
      case 'AWAITING_VEHICLE_MODEL':
        return this.handleVehicleModel(context);
      case 'AWAITING_VEHICLE_YEAR':
        return this.handleVehicleYear(context);
      case 'AWAITING_BANK_CODE':
        return this.handleBankCode(context);
      case 'AWAITING_AGENCY':
        return this.handleAgency(context);
      case 'AWAITING_ACCOUNT':
        return this.handleAccount(context);
      case 'CONFIRMATION':
        return this.handleConfirmation(context);
      case 'AWAITING_CORRECTION_FIELD':
        return this.handleCorrectionField(context);
      case 'OPERATOR_SELECT':
        return this.handleOperatorSelect(context);
      case 'OPERATOR_DECISION':
        return this.handleOperatorDecision(context);
      case 'OPERATOR_REJECT_REASON':
        return this.handleOperatorRejectReason(context);
      case 'OPERATOR_DOCUMENTS':
        return this.handleOperatorDocuments(context);
      case 'OPERATOR_APPROVED_AMOUNT':
        return this.handleOperatorApprovedAmount(context);
      default:
        this.logger.warn(`Unknown step ${String(step)}, resetting session`);
        context.session.reset();
        return this.handleGreeting(context);
    }
  }

  /**
   * F11: o parceiro manda qualquer mensagem e é reconhecido pelo telefone de
   * onde ela veio, sem digitar e-mail ou documento. O operador regional entra
   * do mesmo jeito, pelo telefone do cadastro dele.
   */
  private async handleGreeting(context: FlowContext): Promise<void> {
    const { em, session, phone, outbox } = context;

    const partner: Client | null = await this.findPartnerByPhone(em, phone);
    if (partner) {
      await this.logConsultation(em, phone, partner.documentNumber, 'GRANTED');
      session.setDocumentNumber(partner.documentNumber);
      this.reply(outbox, phone, partner_greeting_message(partner.name, partner.personType));
      await this.startPartnerTerm(context, partner);
      return;
    }

    const operator: Operator | null = await this.findOperatorByPhone(em, phone);
    if (operator) {
      await this.logConsultation(em, phone, operator.cpf, 'GRANTED');
      session.setOperatorId(operator.id);
      session.setDocumentNumber(operator.cpf);
      session.setCurrentStep('OPERATOR_SELECT');
      this.reply(outbox, phone, operator_authenticated_message(operator.fullName));
      await this.sendOperatorMenu(context);
      return;
    }

    await this.logConsultation(em, phone, undefined, 'NOT_FOUND');
    session.reset();
    // F60: aprovado pelo Link 1, mas ainda sem o Link 2: manda o link de novo.
    const pending: string | null = await this.pendingRegistrationToken(em, phone);
    this.reply(
      outbox,
      phone,
      pending
        ? registration_pending_message(registrationUrl(pending))
        : PHONE_NOT_REGISTERED_MESSAGE,
    );
  }

  /** F60: Link 2 ainda aberto de um contato aprovado com este telefone. */
  private async pendingRegistrationToken(em: EntityManager, phone: string): Promise<string | null> {
    const lastEight: string = Phone.lastEight(phone);
    if (lastEight.length < 8) return null;
    const rows: { phone: string; registration_token: string }[] = await em.getConnection().execute(
      `SELECT phone, registration_token FROM leads
          WHERE registration_token IS NOT NULL AND registration_completed_at IS NULL
            AND client_id IS NULL
            AND right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 8) = ?
          ORDER BY updated_at DESC`,
      [lastEight],
    );
    return rows.find((row) => Phone.matches(phone, row.phone))?.registration_token ?? null;
  }

  /**
   * F08 (D06): toda indicação começa com o termo do parceiro, assinado numa
   * página. O bot manda o link e espera; a página avisa o bot quando o
   * parceiro assina (continueAfterPartnerTerm).
   */
  private async startPartnerTerm(context: FlowContext, partner: Client): Promise<void> {
    const { em, session, phone, outbox } = context;

    // Termo já assinado e ainda sem proposta (ex.: a conversa expirou logo depois
    // da assinatura): vale para esta indicação.
    const unused: PartnerTermAcceptance | null = await em.findOne(
      PartnerTermAcceptance,
      {
        partner: partner.id,
        status: 'ACCEPTED',
        proposal: null,
        decidedAt: { $gte: new Date(Date.now() - PARTNER_TERM_TTL_MS) },
      },
      { orderBy: { decidedAt: 'DESC' } },
    );
    if (unused) {
      session.setTempData(TEMP.partnerTermId, unused.id);
      this.reply(outbox, phone, PARTNER_TERM_ALREADY_SIGNED_MESSAGE);
      await this.askProduct(context);
      return;
    }

    const acceptance: PartnerTermAcceptance = PartnerTermAcceptance.create({
      token: randomBytes(24).toString('hex'),
      partner,
      phone,
    });
    em.persist(acceptance);
    session.setTempData(TEMP.partnerTermId, acceptance.id);
    session.setCurrentStep('AWAITING_PARTNER_TERM');
    this.reply(outbox, phone, partner_term_link_message(partnerAcceptanceUrl(acceptance.token)));
  }

  /** Mensagem antes de assinar: lembra o link (ou manda um novo, se o anterior venceu). */
  private async handlePartnerTermWaiting(context: FlowContext): Promise<void> {
    const { em, session, phone, outbox } = context;
    const id: string | undefined = session.getTempDataKey<string>(TEMP.partnerTermId);
    const acceptance: PartnerTermAcceptance | null = id
      ? await em.findOne(PartnerTermAcceptance, { id })
      : null;

    if (acceptance?.status === 'ACCEPTED' && !acceptance.proposal) {
      await this.askProduct(context);
      return;
    }

    if (!acceptance || acceptance.status !== 'PENDING' || acceptance.isExpired()) {
      const partner: Client | null = session.documentNumber
        ? await em.findOne(Client, { documentNumber: session.documentNumber, isActive: true })
        : null;
      if (!partner) {
        session.reset();
        await this.handleGreeting(context);
        return;
      }
      await this.startPartnerTerm(context, partner);
      return;
    }

    this.reply(
      outbox,
      phone,
      partner_term_reminder_message(partnerAcceptanceUrl(acceptance.token)),
    );
  }

  /**
   * F08: chamado pela página do termo depois da decisão do parceiro. Assinou:
   * a conversa segue para o produto. Recusou: a indicação é encerrada.
   */
  public async continueAfterPartnerTerm(acceptanceId: string): Promise<void> {
    const outbox: OutboundMessage[] = [];

    await this.em.transactional(
      async (em) => {
        const acceptance: PartnerTermAcceptance | null = await em.findOne(PartnerTermAcceptance, {
          id: acceptanceId,
        });
        if (!acceptance || acceptance.status === 'PENDING') return;

        const phone: string = acceptance.phone;
        await em.getConnection().execute('SELECT pg_advisory_xact_lock(hashtext(?))', [phone]);
        const session: BotSession | null = await em.findOne(BotSession, { phone });
        const waiting: boolean =
          !!session &&
          !session.isExpired() &&
          session.currentStep === 'AWAITING_PARTNER_TERM' &&
          session.getTempDataKey<string>(TEMP.partnerTermId) === acceptance.id;

        if (acceptance.status === 'DECLINED') {
          if (waiting && session) session.reset();
          this.reply(outbox, phone, PARTNER_TERM_DECLINED_MESSAGE);
          return;
        }

        if (!waiting || !session) {
          this.reply(outbox, phone, PARTNER_TERM_SIGNED_RESTART_MESSAGE);
          return;
        }

        session.setExpiresAt(new Date(Date.now() + SESSION_TTL_MS));
        this.reply(outbox, phone, PARTNER_TERM_SIGNED_MESSAGE);
        await this.askProduct({ em, session, phone, text: '', outbox });
      },
      { clear: true },
    );

    // F09: as mensagens mandadas depois da página do termo também entram na conversa.
    const sender: string | undefined = outbox[0]?.phone;
    if (sender) await this.logOutsideTransaction(sender, null, new Date(), outbox, acceptanceId);
    await this.flushOutbox(outbox);
  }

  /**
   * Parceiro ativo com este telefone. A busca usa os últimos 8 dígitos e a
   * comparação final aceita o celular com e sem o 9 (Phone.matches).
   */
  private async findPartnerByPhone(em: EntityManager, phone: string): Promise<Client | null> {
    const ids: string[] = await this.idsByPhone(em, 'clients', phone);
    if (ids.length === 0) return null;
    const candidates: Client[] = await em.find(
      Client,
      { id: { $in: ids }, isActive: true },
      { populate: ['class', 'subclass'], orderBy: { createdAt: 'ASC' } },
    );
    return (
      candidates.find(
        (client: Client) => this.isPartner(client) && Phone.matches(phone, client.phone),
      ) ?? null
    );
  }

  /** F41: o operador desta conversa continua ativo e com este telefone. */
  private async operatorStillActive(context: FlowContext): Promise<boolean> {
    const operatorId: string | undefined = context.session.operatorId;
    if (!operatorId) return false;
    const operator: Operator | null = await context.em.findOne(Operator, {
      id: operatorId,
      isActive: true,
    });
    return !!operator && Phone.matches(context.phone, operator.phone);
  }

  private async findOperatorByPhone(em: EntityManager, phone: string): Promise<Operator | null> {
    const ids: string[] = await this.idsByPhone(em, 'operators', phone);
    if (ids.length === 0) return null;
    const candidates: Operator[] = await em.find(Operator, { id: { $in: ids }, isActive: true });
    return candidates.find((operator: Operator) => Phone.matches(phone, operator.phone)) ?? null;
  }

  private async idsByPhone(
    em: EntityManager,
    table: 'clients' | 'operators',
    phone: string,
  ): Promise<string[]> {
    const lastEight: string = Phone.lastEight(phone);
    if (lastEight.length < 8) return [];
    const rows: { id: string }[] = await em
      .getConnection()
      .execute(
        `SELECT id FROM ${table} WHERE right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 8) = ?`,
        [lastEight],
      );
    return rows.map((row) => row.id);
  }

  /**
   * F23: oferece só as linhas de produto habilitadas para o parceiro. Com uma
   * só, já escolhe; sem nenhuma, encerra. O banco não é escolhido aqui (F17).
   */
  private async askProduct(context: FlowContext): Promise<void> {
    const { em, session, phone, outbox } = context;
    const lines: BotProductLine[] = await this.partnerProductLines(em, session.documentNumber);

    if (lines.length === 0) {
      session.reset();
      this.reply(outbox, phone, NO_PRODUCT_LINES_MESSAGE);
      return;
    }

    if (lines.length === 1) {
      session.setTempData<ProductType>(TEMP.productType, lines[0].type);
      session.setCurrentStep('AWAITING_PERSON_TYPE');
      this.reply(
        outbox,
        phone,
        `${CANCEL_TIP_MESSAGE}\n\n${product_chosen_message(lines[0].label)}\n\n${PERSON_TYPE_QUESTION}`,
      );
      return;
    }

    session.setTempData<ProductType[]>(
      TEMP.productOptions,
      lines.map((line) => line.type),
    );
    session.setCurrentStep('AWAITING_PRODUCT');
    // D20: o "0" é explicado uma vez, aqui, no começo da indicação.
    this.reply(
      outbox,
      phone,
      `${CANCEL_TIP_MESSAGE}\n\n${product_menu_message(lines.map((line) => line.label))}`,
    );
  }

  private async partnerProductLines(
    em: EntityManager,
    partnerDocument: string | undefined,
  ): Promise<BotProductLine[]> {
    if (!partnerDocument) return [];
    const lines: ClientProductLine[] = await em.find(
      ClientProductLine,
      {
        client: { documentNumber: partnerDocument, isActive: true },
        productSubclass: { isActive: true },
      },
      { populate: ['productSubclass'] },
    );
    return botLinesFor(lines.map((line) => line.productSubclass.code));
  }

  private async handleProductType(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const options: ProductType[] = session.getTempDataKey<ProductType[]>(TEMP.productOptions) ?? [];

    const productType: ProductType | null = pickProductLine(text, options);
    if (!productType) {
      this.reply(outbox, phone, product_menu_invalid_message(options.length));
      return;
    }

    session.setTempData<ProductType>(TEMP.productType, productType);
    session.setCurrentStep('AWAITING_PERSON_TYPE');
    this.reply(outbox, phone, PERSON_TYPE_PROMPT);
  }

  private async handlePersonType(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;

    const personType: ClientPersonType | null = parsePersonType(text);
    if (!personType) {
      this.reply(outbox, phone, person_type_invalid_message());
      return;
    }

    session.setTempData<ClientPersonType>(TEMP.personType, personType);

    if (personType === 'INDIVIDUAL') {
      session.setCurrentStep('AWAITING_NAME');
      this.reply(outbox, phone, NAME_PROMPT);
      return;
    }

    // F28: a razão social não é perguntada, vem do CNPJ.
    session.setCurrentStep('AWAITING_CLIENT_CNPJ');
    this.reply(outbox, phone, CLIENT_CNPJ_PROMPT);
  }

  private async handleName(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const name: string = text.trim();

    if (!isValidPersonName(name)) {
      this.reply(outbox, phone, invalid_name_message(false));
      return;
    }

    session.setTempData('clientName', name);
    session.setCurrentStep('AWAITING_RESPONSIBLE_CPF');
    this.reply(outbox, phone, cpf_prompt(false));
  }

  /** Sessões antigas paradas na razão social seguem pelo CNPJ (F28). */
  private async handleTradeName(context: FlowContext): Promise<void> {
    context.session.setCurrentStep('AWAITING_CLIENT_CNPJ');
    this.reply(context.outbox, context.phone, CLIENT_CNPJ_PROMPT);
  }

  /** F28: CNPJ consultado na Receita; a razão social vem de lá e o parceiro confirma. */
  private async handleClientCnpj(context: FlowContext): Promise<void> {
    const { em, session, phone, text, outbox } = context;

    if (await this.handleSupportRequest(context, 'cnpj')) return;

    let document: Document;
    try {
      document = Document.create(text);
    } catch {
      this.reply(outbox, phone, invalid_client_document_message('cnpj', text));
      return;
    }

    if (!document.isCnpj()) {
      this.reply(outbox, phone, invalid_client_document_message('cnpj', text));
      return;
    }

    // F43: empresa já cadastrada é avisada antes de consultar a Receita.
    const { blocked, released } = await this.checkRegistered(em, session, document.value);
    if (blocked) {
      session.setTempData(TEMP.duplicateDocument, `cnpj:${document.value}`);
      this.reply(
        outbox,
        phone,
        client_already_registered_message(document.getFormatted(), 'cnpj', this.hasSupportPhone()),
      );
      await this.registerBlocked(context, blocked, 'cnpj');
      return;
    }
    session.clearTempDataKey(TEMP.duplicateDocument);

    const result: CnpjLookupResult = await this.cnpjLookup.lookup(document.value);

    if (result.status === 'not-found') {
      this.reply(outbox, phone, CNPJ_NOT_FOUND_MESSAGE);
      return;
    }

    session.setTempData(TEMP.clientDocument, document.value);
    await this.useRegisteredData(context, released, 'cnpj');

    if (result.status === 'unavailable') {
      session.clearTempDataKey(TEMP.clientName);
      session.setCurrentStep('AWAITING_RESPONSIBLE_NAME');
      this.reply(outbox, phone, `${CNPJ_LOOKUP_UNAVAILABLE_MESSAGE}\n\n${RESPONSIBLE_NAME_PROMPT}`);
      return;
    }

    session.setTempData(TEMP.clientName, result.name);
    session.setCurrentStep('AWAITING_COMPANY_CONFIRMATION');
    this.reply(outbox, phone, company_confirmation_message(result.name));
  }

  private async handleCompanyConfirmation(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const answer: string = text.trim().toLowerCase();

    if (answer === '1' || answer === 'sim' || answer === 's') {
      session.setCurrentStep('AWAITING_RESPONSIBLE_NAME');
      this.reply(outbox, phone, RESPONSIBLE_NAME_PROMPT);
      return;
    }

    if (answer === '2' || answer === 'nao' || answer === 'não' || answer === 'n') {
      session.clearTempDataKey(TEMP.clientName);
      session.clearTempDataKey(TEMP.clientDocument);
      session.setCurrentStep('AWAITING_CLIENT_CNPJ');
      this.reply(outbox, phone, `Tudo bem. ${CLIENT_CNPJ_PROMPT}`);
      return;
    }

    this.reply(outbox, phone, COMPANY_CONFIRMATION_INVALID_MESSAGE);
  }

  private async handleResponsibleName(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const name: string = text.trim();

    if (!isValidPersonName(name)) {
      this.reply(outbox, phone, invalid_name_message(true));
      return;
    }

    session.setTempData('responsibleName', name);
    session.setCurrentStep('AWAITING_RESPONSIBLE_CPF');
    this.reply(outbox, phone, cpf_prompt(true));
  }

  private async handleResponsibleCpf(context: FlowContext): Promise<void> {
    const { em, session, phone, text, outbox } = context;

    if (await this.handleSupportRequest(context, 'cpf')) return;

    let document: Document;
    try {
      document = Document.create(text);
    } catch {
      this.reply(outbox, phone, invalid_client_document_message('cpf', text));
      return;
    }

    if (!document.isCpf()) {
      this.reply(outbox, phone, invalid_client_document_message('cpf', text));
      return;
    }

    // F43: na PF, o CPF é do cliente; com cadastro ativo, avisa já aqui.
    const corporate: boolean = this.isCorporateIndication(session);
    const { blocked, released } = corporate
      ? { blocked: null, released: null }
      : await this.checkRegistered(em, session, document.value);
    if (blocked) {
      session.setTempData(TEMP.duplicateDocument, `cpf:${document.value}`);
      this.reply(
        outbox,
        phone,
        client_already_registered_message(document.getFormatted(), 'cpf', this.hasSupportPhone()),
      );
      await this.registerBlocked(context, blocked, 'cpf');
      return;
    }
    session.clearTempDataKey(TEMP.duplicateDocument);

    session.setTempData('responsibleCpf', document.value);
    if (!corporate) await this.useRegisteredData(context, released, 'cpf');
    this.askClientData(context, ['birth', 'phone', 'email']);
  }

  /** F12/F28: data real e de maior de idade; obriga o parceiro a conhecer o indicado. */
  private async handleBirthDate(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;

    const result: BirthDateResult = parseBirthDate(text);
    if (!result.ok) {
      this.reply(
        outbox,
        phone,
        result.reason === 'underage' ? BIRTH_DATE_UNDERAGE_MESSAGE : BIRTH_DATE_INVALID_MESSAGE,
      );
      return;
    }

    session.setTempData(TEMP.birthDate, result.value);
    this.askClientData(context, ['phone', 'email']);
  }

  private isCorporateIndication(session: BotSession): boolean {
    return session.getTempDataKey<ClientPersonType>(TEMP.personType) === 'CORPORATE';
  }

  private async handleResponsiblePhone(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;

    // F42: com letra ou sem DDD + 9 + 8 números, recusa (o link iria para outra pessoa).
    const responsiblePhone: string | null = parseMobilePhone(text);
    if (!responsiblePhone) {
      this.reply(outbox, phone, INVALID_PHONE_MESSAGE);
      return;
    }

    session.setTempData('responsiblePhone', responsiblePhone);
    this.askClientData(context, ['email']);
  }

  private async handleResponsibleEmail(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;

    let email: Email;
    try {
      email = Email.create(text);
    } catch {
      this.reply(outbox, phone, INVALID_EMAIL_MESSAGE);
      return;
    }

    session.setTempData('responsibleEmail', email.value);
    this.askProductData(context);
  }

  /** F55: a próxima pergunta sobre o cliente, pulando o que já está no cadastro dele. */
  private askClientData(context: FlowContext, pending: ('birth' | 'phone' | 'email')[]): void {
    const { session, phone, outbox } = context;
    const corporate: boolean = this.isCorporateIndication(session);
    const kept: KeptData[] = this.keptData(session);
    const next = pending.find((item) => !kept.includes(item));
    if (!next) {
      this.askProductData(context);
      return;
    }
    const questions: Record<typeof next, [BotStep, string]> = {
      birth: ['AWAITING_BIRTH_DATE', birth_date_prompt(corporate)],
      phone: ['AWAITING_RESPONSIBLE_PHONE', responsible_phone_prompt(corporate)],
      email: ['AWAITING_RESPONSIBLE_EMAIL', responsible_email_prompt(corporate)],
    };
    const [step, prompt] = questions[next];
    session.setCurrentStep(step);
    this.reply(outbox, phone, prompt);
  }

  /** Terminados os dados do cliente, começam as perguntas do produto. */
  private askProductData(context: FlowContext): void {
    const { session, phone, outbox } = context;
    // F49: corrigindo o e-mail, volta ao resumo sem refazer as perguntas do plano.
    if (session.getTempDataKey<string>(TEMP.editing)) {
      this.askConfirmation(context);
      return;
    }
    // F24: o Seguro Saúde não tem bem, valor nem conta: segue para as perguntas do produto.
    if (session.getTempDataKey<ProductType>(TEMP.productType) === 'SAUDE') {
      this.startQuestionnaire(context);
      return;
    }
    session.setCurrentStep('AWAITING_ASSET_TYPE');
    this.reply(outbox, phone, ASSET_TYPE_PROMPT);
  }

  // ── F24 (D15): perguntas por produto (hoje, só o Seguro Saúde) ───────────

  private questionnaireContext(session: BotSession): QuestionnaireContext {
    return {
      corporate: session.getTempDataKey<ClientPersonType>(TEMP.personType) === 'CORPORATE',
      holderBirthDate: session.getTempDataKey<string>(TEMP.birthDate),
      now: new Date(),
    };
  }

  private startQuestionnaire(context: FlowContext): void {
    const { session, phone, outbox } = context;
    const ctx: QuestionnaireContext = this.questionnaireContext(session);
    const first: Question | null = nextQuestion(HEALTH_QUESTIONNAIRE, {}, ctx);
    session.setTempData<Answers>(TEMP.questionnaire, {});
    session.setCurrentStep('AWAITING_QUESTIONNAIRE');
    if (first) this.reply(outbox, phone, first.prompt({}, ctx));
  }

  private async handleQuestionnaire(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const ctx: QuestionnaireContext = this.questionnaireContext(session);
    const answers: Answers = session.getTempDataKey<Answers>(TEMP.questionnaire) ?? {};
    const outcome: AnswerOutcome = answerQuestion(HEALTH_QUESTIONNAIRE, answers, text, ctx);
    if (outcome.kind === 'error') {
      this.reply(outbox, phone, outcome.reply);
      return;
    }
    session.setTempData<Answers>(TEMP.questionnaire, outcome.answers);
    if (outcome.kind === 'next') {
      this.reply(outbox, phone, outcome.reply);
      return;
    }
    // Sem valor pedido: o preço sai da cotação do corretor.
    session.setTempData(TEMP.amount, '0');
    this.askConfirmation(context);
  }

  private async handleAssetType(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;

    const assetType: string | null = parseAssetType(text);
    if (!assetType) {
      this.reply(outbox, phone, INVALID_ASSET_TYPE_MESSAGE);
      return;
    }

    session.setTempData('assetType', assetType);
    // F14/F52: no Refinanciamento, só a quitação e, depois, o documento do veículo.
    if (session.getTempDataKey<ProductType>(TEMP.productType) === 'REFINANCIAMENTO') {
      session.setCurrentStep('AWAITING_VEHICLE_PAID');
      this.reply(outbox, phone, VEHICLE_PAID_PROMPT);
      return;
    }
    session.setCurrentStep('AWAITING_LICENSE_PLATE');
    this.reply(outbox, phone, LICENSE_PLATE_PROMPT);
  }

  // ── F14 (D07): Refinanciamento, só para veículos quitados ─────────────────

  private async handleVehiclePaid(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const answer: string = text.trim();
    if (answer === '2') {
      await this.leaveRefinancing(context, REFI_NOT_PAID_MESSAGE);
      return;
    }
    if (answer !== '1') {
      this.reply(outbox, phone, VEHICLE_PAID_INVALID_MESSAGE);
      return;
    }
    session.setTempData(TEMP.vehiclePaidOff, true);
    this.askVehicleDocument(context);
  }

  // ── F52: documento do veículo (foto ou PDF) ───────────────────────────────

  /** Substitui titular, placa, modelo, ano, valores e conta: o operador trata o resto. */
  private askVehicleDocument(context: FlowContext): void {
    const { session, phone, outbox } = context;
    for (const key of [
      TEMP.vehicleOwner,
      TEMP.licensePlate,
      TEMP.vehicleModel,
      TEMP.vehicleYear,
      TEMP.vehicleValue,
      TEMP.downPayment,
      TEMP.bankCode,
      TEMP.agency,
      TEMP.account,
      TEMP.accountDigit,
    ])
      session.clearTempDataKey(key);
    session.setTempData(TEMP.amount, '0');
    session.setCurrentStep('AWAITING_VEHICLE_DOCUMENT');
    this.reply(outbox, phone, VEHICLE_DOCUMENT_PROMPT);
  }

  /** O passo atual aceita arquivo? No resumo, chega o verso ou outra página do documento. */
  private async expectsFile(em: EntityManager, phone: string): Promise<boolean> {
    const session: BotSession | null = await em.findOne(BotSession, { phone });
    return (
      session?.currentStep === 'AWAITING_VEHICLE_DOCUMENT' ||
      (session?.currentStep === 'CONFIRMATION' &&
        session.getTempDataKey<ProductType>(TEMP.productType) === 'REFINANCIAMENTO')
    );
  }

  private async handleVehicleDocument(context: FlowContext): Promise<void> {
    const { session, phone, outbox } = context;
    if (!context.media) {
      this.reply(outbox, phone, VEHICLE_DOCUMENT_MISSING_MESSAGE);
      return;
    }
    const saved: VehicleDocument | null = await this.saveVehicleDocument(context, context.media);
    if (!saved) return;
    // Corrigindo pelo resumo, o arquivo novo substitui os anteriores.
    await this.discardVehicleDocuments(session);
    session.setTempData<VehicleDocument[]>(TEMP.vehicleDocuments, [saved]);
    this.askConfirmation(context);
  }

  /** Mais um arquivo com o resumo na tela: soma ao documento, sem repetir o resumo. */
  private async addVehicleDocument(context: FlowContext, media: InboundMedia): Promise<void> {
    const { session, phone, outbox } = context;
    const current: VehicleDocument[] = vehicleDocumentsOf(session);
    if (current.length >= MAX_VEHICLE_DOCUMENTS) {
      this.reply(outbox, phone, vehicle_document_limit_message(MAX_VEHICLE_DOCUMENTS));
      return;
    }
    const saved: VehicleDocument | null = await this.saveVehicleDocument(context, media);
    if (!saved) return;
    session.setTempData<VehicleDocument[]>(TEMP.vehicleDocuments, [...current, saved]);
    this.reply(outbox, phone, vehicle_document_added_message(current.length + 1));
  }

  /** Baixa e guarda o arquivo; se não der, explica ao parceiro e devolve null. */
  private async saveVehicleDocument(
    context: FlowContext,
    media: InboundMedia,
  ): Promise<VehicleDocument | null> {
    const { session, phone, outbox } = context;
    let file: DownloadedMedia;
    try {
      file = await this.whatsappProvider.downloadMedia(media.raw);
    } catch (error: unknown) {
      this.logger.warn(`Failed to download media from ${phone}: ${(error as Error).message}`);
      this.reply(outbox, phone, VEHICLE_DOCUMENT_DOWNLOAD_FAILED_MESSAGE);
      return null;
    }
    // O id da proposta é reservado aqui: o arquivo já nasce na pasta dela.
    const proposalId: string =
      session.getTempDataKey<string>(TEMP.draftProposalId) ?? randomUUIDv7();
    session.setTempData(TEMP.draftProposalId, proposalId);
    try {
      const stored = await this.storage.saveVehicleDocument(file.buffer, proposalId);
      return {
        key: stored.key,
        name:
          stored.key
            .split('/')
            .pop()
            ?.replace(/-[0-9a-f-]{36}(?=\.)/, '') ?? 'documento',
        mimeType: stored.mimeType,
        size: stored.size,
        at: new Date().toISOString(),
      };
    } catch (error: unknown) {
      this.logger.warn(`Vehicle document refused for ${phone}: ${(error as Error).message}`);
      this.reply(outbox, phone, VEHICLE_DOCUMENT_INVALID_MESSAGE);
      return null;
    }
  }

  /** Indicação cancelada ou refeita: o documento não fica guardado à toa. */
  private async discardVehicleDocuments(session: BotSession): Promise<void> {
    for (const document of vehicleDocumentsOf(session)) {
      await this.storage.deleteProposalFile(document.key);
    }
    session.clearTempDataKey(TEMP.vehicleDocuments);
  }

  private async handleVehicleModel(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const model: string | null = parseVehicleModel(text);
    if (!model) {
      this.reply(outbox, phone, INVALID_VEHICLE_MODEL_MESSAGE);
      return;
    }
    session.setTempData(TEMP.vehicleModel, model);
    session.setCurrentStep('AWAITING_VEHICLE_YEAR');
    this.reply(outbox, phone, VEHICLE_YEAR_PROMPT);
  }

  private async handleVehicleYear(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const year: number | null = parseVehicleYear(text);
    if (!year) {
      this.reply(outbox, phone, invalid_vehicle_year_message(new Date().getFullYear() + 1));
      return;
    }
    session.setTempData(TEMP.vehicleYear, year);
    session.setCurrentStep('AWAITING_AMOUNT');
    this.reply(outbox, phone, AMOUNT_PROMPT);
  }

  /**
   * Veículo não quitado: a trilha termina sem gravar nada e
   * volta à escolha de produto (ou encerra, se o parceiro só tem esta linha).
   */
  private async leaveRefinancing(context: FlowContext, reason: string): Promise<void> {
    const { em, session, phone, outbox } = context;
    const lines: BotProductLine[] = await this.partnerProductLines(em, session.documentNumber);
    const partnerTermId: string | undefined = session.getTempDataKey<string>(TEMP.partnerTermId);
    if (!lines.some((line) => line.type !== 'REFINANCIAMENTO')) {
      session.reset();
      this.reply(outbox, phone, `${reason} ${REFI_ONLY_PRODUCT_MESSAGE}`);
      return;
    }
    session.clearTempData();
    // O termo assinado continua valendo para a próxima tentativa.
    if (partnerTermId) session.setTempData(TEMP.partnerTermId, partnerTermId);
    this.reply(outbox, phone, `${reason} ${REFI_OTHER_PRODUCT_MESSAGE}`);
    await this.askProduct(context);
  }

  private async handleLicensePlate(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;

    if (isSkipPlate(text)) {
      session.clearTempDataKey(TEMP.licensePlate);
    } else {
      const plate: string | null = parsePlate(text);
      if (!plate) {
        this.reply(outbox, phone, LICENSE_PLATE_INVALID_MESSAGE);
        return;
      }
      session.setTempData('licensePlate', plate);
    }

    // F53: no CDC o documento não é pedido; o operador precisa do modelo e do ano.
    session.setCurrentStep('AWAITING_VEHICLE_MODEL');
    this.reply(outbox, phone, VEHICLE_MODEL_PROMPT);
  }

  private async handleAmount(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;

    const amount: Money | null = parseMoneyInput(text);
    if (!amount) {
      this.reply(outbox, phone, INVALID_NUMBER_MESSAGE);
      return;
    }

    if (Number(amount.toString()) <= 0) {
      this.reply(outbox, phone, AMOUNT_ZERO_MESSAGE);
      return;
    }

    session.setTempData('amount', amount.toString());

    session.setCurrentStep('AWAITING_DOWN_PAYMENT');
    this.reply(outbox, phone, DOWN_PAYMENT_PROMPT);
  }

  private async handleDownPayment(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;

    const amountRaw: string | undefined = session.getTempDataKey<string>(TEMP.amount);
    if (!amountRaw) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }

    const amount: Money = Money.create(amountRaw);
    // D20: "SEM ENTRADA" (ou "0", "não tem") é entrada zero.
    const noDownPayment: boolean = /^(0|sem entrada|nao tem|não tem|nenhuma?)$/i.test(text.trim());
    const downPayment: Money | null = noDownPayment ? Money.create('0') : parseMoneyInput(text);

    if (!downPayment) {
      this.reply(outbox, phone, INVALID_NUMBER_MESSAGE);
      return;
    }

    // Entrada igual ao valor do bem não deixa nada para financiar.
    if (Number(downPayment.toString()) >= Number(amount.toString())) {
      this.reply(outbox, phone, down_payment_too_high_message(toBrl(amount.toString())));
      return;
    }

    session.setTempData('downPayment', downPayment.toString());
    this.askBankCode(context);
  }

  // ── F13: conta corrente do cliente (na PJ, a da empresa) ───────────────────

  private askBankCode(context: FlowContext): void {
    const { session, phone, outbox } = context;
    if (this.keptData(session).includes('account')) {
      this.askConfirmation(context);
      return;
    }
    const corporate: boolean =
      session.getTempDataKey<ClientPersonType>(TEMP.personType) === 'CORPORATE';
    session.setCurrentStep('AWAITING_BANK_CODE');
    this.reply(outbox, phone, bank_code_prompt(corporate));
  }

  private async handleBankCode(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const code: string | null = parseBankCode(text);
    if (!code) {
      this.reply(outbox, phone, INVALID_BANK_CODE_MESSAGE);
      return;
    }
    session.setTempData(TEMP.bankCode, code);
    session.setCurrentStep('AWAITING_AGENCY');
    this.reply(outbox, phone, AGENCY_PROMPT);
  }

  private async handleAgency(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const agency: string | null = parseAgency(text);
    if (!agency) {
      this.reply(outbox, phone, INVALID_AGENCY_MESSAGE);
      return;
    }
    session.setTempData(TEMP.agency, agency);
    session.setCurrentStep('AWAITING_ACCOUNT');
    this.reply(outbox, phone, ACCOUNT_PROMPT);
  }

  private async handleAccount(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const parsed = parseAccount(text);
    if (!parsed) {
      this.reply(outbox, phone, INVALID_ACCOUNT_MESSAGE);
      return;
    }
    session.setTempData(TEMP.account, parsed.account);
    session.setTempData(TEMP.accountDigit, parsed.digit);
    this.askConfirmation(context);
  }

  /** F43: resumo e confirmação antes de criar a proposta e mandar o link ao cliente. */
  private askConfirmation(context: FlowContext): void {
    const { session, phone, outbox } = context;
    session.clearTempDataKey(TEMP.editing);
    session.setCurrentStep('CONFIRMATION');
    this.reply(outbox, phone, confirmation_message(this.buildSummary(session)));
  }

  private async handleConfirmation(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;

    if (context.media) {
      await this.addVehicleDocument(context, context.media);
      return;
    }

    const answer: string = operatorChoice(text);

    if (answer === '1') {
      // F52: conversa que chegou ao resumo antes do documento existir.
      if (
        session.getTempDataKey<ProductType>(TEMP.productType) === 'REFINANCIAMENTO' &&
        vehicleDocumentsOf(session).length === 0
      ) {
        this.askVehicleDocument(context);
        return;
      }
      await this.confirmAndPersist(context);
      return;
    }

    if (answer === '2') {
      // F49: escolhe o que corrigir; o último item refaz tudo.
      session.setCurrentStep('AWAITING_CORRECTION_FIELD');
      this.reply(
        outbox,
        phone,
        correction_menu_message([
          ...this.editItems(session).map((item) => item.label),
          'Refazer tudo',
        ]),
      );
      return;
    }

    this.reply(outbox, phone, CONFIRMATION_INVALID_MESSAGE);
  }

  private async confirmAndPersist(context: FlowContext): Promise<void> {
    const { em, session, phone, outbox } = context;

    const personType: ClientPersonType | undefined = session.getTempDataKey<ClientPersonType>(
      TEMP.personType,
    );
    const productType: ProductType | undefined = session.getTempDataKey<ProductType>(
      TEMP.productType,
    );
    const storedClientName: string | undefined = session.getTempDataKey<string>(TEMP.clientName);
    const responsibleName: string | undefined = session.getTempDataKey<string>(
      TEMP.responsibleName,
    );
    const responsibleCpf: string | undefined = session.getTempDataKey<string>(TEMP.responsibleCpf);
    const responsiblePhone: string | undefined = session.getTempDataKey<string>(
      TEMP.responsiblePhone,
    );
    const responsibleEmail: string | undefined = session.getTempDataKey<string>(
      TEMP.responsibleEmail,
    );
    const birthDate: string | undefined = session.getTempDataKey<string>(TEMP.birthDate);
    const assetType: string | undefined = session.getTempDataKey<string>(TEMP.assetType);
    const licensePlate: string | undefined = session.getTempDataKey<string>(TEMP.licensePlate);
    const amount: string | undefined = session.getTempDataKey<string>(TEMP.amount);
    const downPayment: string | undefined = session.getTempDataKey<string>(TEMP.downPayment);

    const partnerDocument: string | undefined = session.documentNumber;

    const clientName: string | undefined =
      storedClientName ??
      (personType === 'CORPORATE' && session.getTempDataKey<string>(TEMP.clientDocument)
        ? pendingCompanyName(session.getTempDataKey<string>(TEMP.clientDocument) ?? '')
        : undefined);

    if (
      !personType ||
      !productType ||
      !clientName ||
      !responsibleCpf ||
      !responsiblePhone ||
      !responsibleEmail ||
      !amount ||
      !partnerDocument
    ) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }

    const partner: Client | null = await em.findOne(Client, {
      documentNumber: partnerDocument,
      isActive: true,
    });
    if (!partner) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }

    const clientDocument: string =
      personType === 'CORPORATE'
        ? (session.getTempDataKey<string>(TEMP.clientDocument) ?? '')
        : responsibleCpf;

    if (clientDocument.length === 0) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }

    // F55: com a liberação do gestor, a indicação usa o cadastro que já existe.
    const { blocked, released } = await this.checkRegistered(em, session, clientDocument);
    if (blocked) {
      await this.registerBlocked(context, blocked, personType === 'CORPORATE' ? 'cnpj' : 'cpf');
      await this.discardVehicleDocuments(session);
      // O termo assinado ainda não foi usado: vale para a próxima tentativa.
      const partnerTermId: string | undefined = session.getTempDataKey<string>(TEMP.partnerTermId);
      session.clearTempData();
      if (partnerTermId) session.setTempData(TEMP.partnerTermId, partnerTermId);
      this.reply(
        outbox,
        phone,
        indication_already_registered_message(Document.create(clientDocument).getFormatted()),
      );
      await this.askProduct(context);
      return;
    }

    let document: Document;
    try {
      document = Document.create(clientDocument);
    } catch {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }

    // F08: a indicação só vira proposta com o termo do parceiro assinado.
    const partnerTermId: string | undefined = session.getTempDataKey<string>(TEMP.partnerTermId);
    const partnerTerm: PartnerTermAcceptance | null = partnerTermId
      ? await em.findOne(PartnerTermAcceptance, {
          id: partnerTermId,
          partner: partner.id,
          status: 'ACCEPTED',
          proposal: null,
        })
      : null;
    if (!partnerTerm?.decidedAt) {
      session.reset();
      this.reply(outbox, phone, PARTNER_TERM_MISSING_MESSAGE);
      return;
    }

    const consumidorFinalClass: ClientClass | null = await em.findOne(ClientClass, {
      code: CONSUMIDOR_FINAL_CLASS_CODE,
      isActive: true,
    });

    const informed = {
      phone: responsiblePhone,
      email: responsibleEmail,
      birthDate: personType === 'INDIVIDUAL' ? birthDate : undefined,
    };
    // F13: conta corrente informada pelo parceiro.
    const informedAccount = {
      bankCode: session.getTempDataKey<string>(TEMP.bankCode),
      agency: session.getTempDataKey<string>(TEMP.agency),
      account: session.getTempDataKey<string>(TEMP.account),
      accountDigit: session.getTempDataKey<string>(TEMP.accountDigit),
      accountType: session.getTempDataKey<string>(TEMP.account) ? ('CHECKING' as const) : undefined,
    };
    let indicatedClient: Client;
    if (released) {
      // F55: o cadastro é mantido; só o que estava vazio é preenchido.
      indicatedClient = released.client;
      indicatedClient.phone ||= informed.phone;
      indicatedClient.email ||= informed.email;
      indicatedClient.birthDate ||= informed.birthDate;
      if (!indicatedClient.account) Object.assign(indicatedClient, informedAccount);
    } else {
      indicatedClient = Client.create({
        code: await nextClientCode(em),
        class: consumidorFinalClass ?? undefined,
        personType,
        documentNumber: document.value,
        name: clientName,
        ...informed,
        ...informedAccount,
      });
      indicatedClient.masterAgent = partner;
    }
    // O link de aceite vai para o WhatsApp do cadastro, não para outro que o parceiro digite.
    const linkPhone: string = parseMobilePhone(indicatedClient.phone ?? '') ?? responsiblePhone;
    const signerName: string | undefined =
      personType === 'INDIVIDUAL' ? indicatedClient.name : responsibleName;

    const requestedAmount: Money = Money.create(amount);
    const downPaymentMoney: Money | null = downPayment ? Money.create(downPayment) : null;
    const acceptanceToken: string = randomBytes(24).toString('hex');

    // F17: a indicação guarda só a linha; o banco é escolhido depois do aceite.
    const line: ProductSubclass | null = await this.findLineForType(em, productType);

    const proposal: CreditProposal = CreditProposal.create({
      client: indicatedClient,
      partner: partner ?? undefined,
      productSubclass: line ?? undefined,
      requestedAmount,
      downPayment: downPaymentMoney ?? undefined,
      status: 'AWAITING_ACCEPTANCE',
      assetType: assetType as AssetType | undefined,
      licensePlate: licensePlate ? (parsePlate(licensePlate) ?? undefined) : undefined,
      responsibleName: signerName,
      responsibleCpf,
      responsiblePhone: linkPhone,
      responsibleEmail: indicatedClient.email ?? responsibleEmail,
      responsibleBirthDate: personType === 'CORPORATE' ? birthDate : undefined,
      acceptanceToken,
      partnerAcceptedAt: partnerTerm.decidedAt,
    });

    // F14: respostas próprias do Refinanciamento.
    // F24: respostas do Seguro Saúde.
    if (productType === 'SAUDE') {
      const answers: Answers | undefined = session.getTempDataKey<Answers>(TEMP.questionnaire);
      if (answers)
        proposal.healthQuote = buildHealthQuote(answers, this.questionnaireContext(session));
    }
    if (productType === 'REFINANCIAMENTO') {
      proposal.vehiclePaidOff = session.getTempDataKey<boolean>(TEMP.vehiclePaidOff) ?? undefined;
      proposal.vehicleDocuments = vehicleDocumentsOf(session);
      proposal.id = session.getTempDataKey<string>(TEMP.draftProposalId) ?? proposal.id;
    }

    // F53: modelo e ano do bem no CDC.
    if (productType === 'FINANCIAMENTO') {
      proposal.vehicleModel = session.getTempDataKey<string>(TEMP.vehicleModel);
      proposal.vehicleYear = session.getTempDataKey<number>(TEMP.vehicleYear);
    }

    partnerTerm.proposal = proposal;
    if (released) {
      released.usedAt = new Date();
      released.proposalId = proposal.id;
    }
    em.persist(indicatedClient);
    em.persist(proposal);
    em.persist(
      ProposalEvent.create({
        proposal,
        type: PROPOSAL_EVENT_TYPES.PARTNER_TERM_ACCEPTED,
        payload: {
          acceptanceId: partnerTerm.id,
          acceptedAt: partnerTerm.decidedAt.toISOString(),
          phone: partnerTerm.phone,
          termVersion: partnerTerm.termVersion ?? null,
          signature: partnerTerm.signatureSource ?? null,
          ip: partnerTerm.ip ?? null,
          userAgent: partnerTerm.userAgent ?? null,
        },
      }),
    );
    em.persist(
      ProposalEvent.create({
        proposal,
        type: PROPOSAL_EVENT_TYPES.PROPOSAL_CREATED,
        payload: { source: 'WHATSAPP', partnerDocument, clientDocument: document.value },
      }),
    );
    em.persist(
      ProposalEvent.create({
        proposal,
        type: PROPOSAL_EVENT_TYPES.ACCEPTANCE_SENT,
        payload: { channel: 'WHATSAPP', url: acceptanceUrl(acceptanceToken) },
      }),
    );

    await this.logConsultation(em, phone, document.value, 'GRANTED');

    session.reset();
    this.reply(
      outbox,
      phone,
      proposal_created_message(clientName, toBrl(requestedAmount.toString())),
    );
    // Na PJ o link vai ao sócio: fala com ele e cita a empresa (com o CNPJ,
    // se a Receita não respondeu e a razão social ainda está a confirmar).
    const corporate: boolean = personType === 'CORPORATE';
    const greeting: string = signerName ?? indicatedClient.name;
    const companyName: string | undefined = corporate
      ? (storedClientName ?? `de CNPJ ${document.getFormatted()}`)
      : undefined;
    this.reply(
      outbox,
      linkPhone,
      productType === 'SAUDE'
        ? health_aceite_message({
            clientName: greeting,
            partnerName: partner.name,
            companyName,
            url: acceptanceUrl(acceptanceToken),
          })
        : aceite_message({
            clientName: greeting,
            partnerName: partner.name,
            productName: productLineLabel(line?.code, line?.name),
            companyName,
            // F52: o Refinanciamento não tem valor pedido.
            value: Number(requestedAmount.toString()) > 0 ? toBrl(requestedAmount.toString()) : '',
            url: acceptanceUrl(acceptanceToken),
          }),
    );
  }

  // ── Operador regional ─────────────────────────────────────────────────────

  private async handleOperatorSelect(context: FlowContext): Promise<void> {
    const { em, session, phone, text, outbox } = context;
    const operatorId: string | undefined = session.operatorId;

    if (!operatorId) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }

    const selection: string = text.trim();
    if (!/^\d{1,2}$/.test(selection)) {
      this.reply(outbox, phone, operator_invalid_proposal_index_message());
      return;
    }

    const index: number = Number.parseInt(selection, 10);
    const proposalIds: string[] = session.getTempDataKey<string[]>(TEMP.operatorProposals) ?? [];

    const proposalId: string | undefined = proposalIds[index - 1];
    if (!proposalId) {
      this.reply(outbox, phone, operator_invalid_proposal_index_message());
      return;
    }

    const proposal = await em.findOne(
      CreditProposal,
      { id: proposalId, status: { $in: [...OPERATOR_OPEN_STATUSES] } },
      { populate: ['client', 'product', 'productSubclass', 'supplier'] },
    );

    if (!proposal || (proposal.operator && proposal.operator.id !== operatorId)) {
      this.reply(outbox, phone, operator_proposal_unavailable_message());
      session.clearTempDataKey(TEMP.operatorProposals);
      session.setCurrentStep('OPERATOR_SELECT');
      await this.sendOperatorMenu(context);
      return;
    }

    // F21: antes do termo, nada de dados do cliente; vai só o link.
    if (!(await acceptedOperatorTerm(em, proposal.id, operatorId))) {
      await this.sendOperatorTermLink(context, proposal);
      return;
    }

    session.setTempData(TEMP.activeOperatorProposalId, proposalId);
    session.setCurrentStep('OPERATOR_DECISION');
    this.sendVehicleDocuments(outbox, phone, proposal);
    this.reply(outbox, phone, this.operatorStageMenu(proposal));
  }

  /** F21: link do termo da proposta (o mesmo, se ainda vale, ou um novo). */
  private async sendOperatorTermLink(
    context: FlowContext,
    proposal: CreditProposal,
  ): Promise<void> {
    const { em, session, phone, outbox } = context;
    const operator: Operator = await em.findOneOrFail(Operator, {
      id: session.operatorId as string,
    });
    const issue = await issueOperatorTerm(em, proposal, operator, {
      revokeOthers: proposal.operator?.id === operator.id,
    });
    const url: string = operatorAcceptanceUrl(issue.acceptance.token);
    session.clearTempDataKey(TEMP.activeOperatorProposalId);
    session.setCurrentStep('OPERATOR_SELECT');
    this.reply(outbox, phone, operator_term_required_message(proposal.code, url));
  }

  /**
   * F21: chamado pela página do termo depois da decisão do operador. Confirmou:
   * o bot manda os dados do cliente e o menu da proposta. Recusou: avisa que os
   * dados continuam bloqueados.
   */
  public async continueAfterOperatorTerm(acceptanceId: string): Promise<void> {
    const outbox: OutboundMessage[] = [];
    let sender: string | undefined;

    await this.em.transactional(
      async (em) => {
        const acceptance: OperatorTermAcceptance | null = await em.findOne(
          OperatorTermAcceptance,
          { id: acceptanceId },
          { populate: ['operator'] },
        );
        const raw: string | undefined = acceptance?.operator.phone ?? acceptance?.phone;
        if (!acceptance || !raw || acceptance.status === 'PENDING') return;
        // A sessão é guardada pelo telefone canônico, como em handleMessage.
        const phone: string = this.canonicalOrRaw(raw);
        sender = phone;

        await em.getConnection().execute('SELECT pg_advisory_xact_lock(hashtext(?))', [phone]);
        const proposal: CreditProposal | null = await em.findOne(
          CreditProposal,
          { id: acceptance.proposal.id, status: { $in: [...OPERATOR_OPEN_STATUSES] } },
          { populate: [...BANK_ROUTING_POPULATE] },
        );

        if (acceptance.status === 'DECLINED') {
          this.reply(outbox, phone, operator_term_declined_message(proposal?.code));
          return;
        }
        if (acceptance.status !== 'ACCEPTED' || !proposal) {
          this.reply(outbox, phone, OPERATOR_TERM_UNAVAILABLE_MESSAGE);
          return;
        }

        const session: BotSession = await this.acquireSession(em, phone);
        session.setOperatorId(acceptance.operator.id);
        session.setDocumentNumber(acceptance.operator.cpf);
        session.setExpiresAt(new Date(Date.now() + SESSION_TTL_MS));
        session.setTempData(TEMP.activeOperatorProposalId, proposal.id);
        session.setCurrentStep('OPERATOR_DECISION');
        this.reply(outbox, phone, operator_term_signed_message(proposal.code));
        this.sendVehicleDocuments(outbox, phone, proposal);
        this.reply(outbox, phone, this.operatorStageMenu(proposal));
      },
      { clear: true },
    );

    if (sender) await this.logOutsideTransaction(sender, null, new Date(), outbox);
    await this.flushOutbox(outbox);
  }

  /** F52: o operador recebe o documento do veículo junto com os dados, só depois do termo. */
  private sendVehicleDocuments(
    outbox: OutboundMessage[],
    phone: string,
    proposal: CreditProposal,
  ): void {
    for (const document of proposal.vehicleDocuments ?? []) {
      outbox.push({
        phone,
        text: '[Documento do veículo enviado]',
        file: { document, proposalId: proposal.id },
      });
    }
  }

  private operatorStageMenu(proposal: CreditProposal): string {
    return operator_stage_menu_message(
      this.buildOperatorDetail(proposal),
      operatorStageOptions(proposal),
    );
  }

  private async handleOperatorDecision(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const operatorId: string | undefined = session.operatorId;
    const proposalId: string | undefined = session.getTempDataKey<string>(
      TEMP.activeOperatorProposalId,
    );
    if (!operatorId || !proposalId) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }

    const proposal = await this.loadOperatorProposal(context, proposalId);
    if (!proposal) return;

    const choice: string = operatorChoice(text);
    const option: OperatorStageOption | undefined = operatorStageOptions(proposal).find(
      (item) => item.key === choice,
    );
    if (!option) {
      this.reply(outbox, phone, this.operatorStageMenu(proposal));
      return;
    }

    if (choice === OPERATOR_REJECT_KEY) {
      // F17: a recusa leva motivo, e a proposta segue para o próximo banco.
      session.setCurrentStep('OPERATOR_REJECT_REASON');
      this.reply(outbox, phone, OPERATOR_REJECT_REASON_MESSAGE);
      return;
    }

    const stage = operatorStagesFor(proposal).find((item) => item.key === choice);
    if (!stage) return;
    if (stage.status === ProposalStatusEnum.PENDING_INFO) {
      session.setCurrentStep('OPERATOR_DOCUMENTS');
      this.reply(outbox, phone, OPERATOR_DOCUMENTS_MESSAGE);
      return;
    }
    // F24: "Cotação enviada" não pede valor.
    if (stage.status === ProposalStatusEnum.APPROVED && !isHealthProposal(proposal)) {
      session.setCurrentStep('OPERATOR_APPROVED_AMOUNT');
      this.reply(outbox, phone, OPERATOR_APPROVED_AMOUNT_MESSAGE);
      return;
    }
    await this.applyOperatorStage(context, proposal, stage.status, stage.label, {});
  }

  /** F16: lista de documentos pendentes digitada pelo operador. */
  private async handleOperatorDocuments(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const proposalId: string | undefined = session.getTempDataKey<string>(
      TEMP.activeOperatorProposalId,
    );
    if (!session.operatorId || !proposalId) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }
    const documents: string = text.trim();
    if (documents.length < 3) {
      this.reply(outbox, phone, OPERATOR_DOCUMENTS_MESSAGE);
      return;
    }
    const proposal = await this.loadOperatorProposal(context, proposalId);
    if (!proposal) return;
    await this.applyOperatorStage(
      context,
      proposal,
      ProposalStatusEnum.PENDING_INFO,
      'Documentos pendentes',
      { documents },
    );
  }

  /** F16: valor aprovado digitado pelo operador. */
  private async handleOperatorApprovedAmount(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const proposalId: string | undefined = session.getTempDataKey<string>(
      TEMP.activeOperatorProposalId,
    );
    if (!session.operatorId || !proposalId) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }
    const amount = parseMoneyInput(text);
    if (!amount || Number(amount.toString()) <= 0) {
      this.reply(outbox, phone, OPERATOR_INVALID_AMOUNT_MESSAGE);
      return;
    }
    const proposal = await this.loadOperatorProposal(context, proposalId);
    if (!proposal) return;
    await this.applyOperatorStage(context, proposal, ProposalStatusEnum.APPROVED, 'Aprovada', {
      approvedAmount: amount.toString(),
    });
  }

  /** Registra a etapa, avisa parceiro e cliente e volta ao menu do operador. */
  private async applyOperatorStage(
    context: FlowContext,
    proposal: CreditProposal,
    target: ProposalStatusEnum,
    label: string,
    input: StageInput,
  ): Promise<void> {
    const { em, session, phone, outbox } = context;
    const operatorId: string = session.operatorId as string;
    proposal.operator = em.getReference(Operator, operatorId);
    const step: BankStep = await this.banks.advance(em, proposal, target, {
      ...input,
      operatorId,
      actor: `operador:${operatorId}`,
    });
    this.reply(outbox, phone, operator_stage_confirmed_message(label, step.messages.length > 0));
    for (const message of step.messages) this.reply(outbox, message.phone, message.text);

    session.clearTempDataKey(TEMP.activeOperatorProposalId);
    session.setCurrentStep('OPERATOR_SELECT');
    // Grava antes de montar o menu: a lista vem do banco e já deve refletir a etapa.
    await em.flush();
    await this.sendOperatorMenu(context);
  }

  /** F17: motivo da recusa do banco; depois a proposta vai ao próximo banco. */
  private async handleOperatorRejectReason(context: FlowContext): Promise<void> {
    const { em, session, phone, text, outbox } = context;
    const operatorId: string | undefined = session.operatorId;
    const proposalId: string | undefined = session.getTempDataKey<string>(
      TEMP.activeOperatorProposalId,
    );
    if (!operatorId || !proposalId) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }

    const index: number = Number(operatorChoice(text));
    const reason: BankRejectionReason | undefined = Number.isInteger(index)
      ? OPERATOR_REJECT_REASONS[index - 1]
      : undefined;
    if (!reason) {
      this.reply(outbox, phone, OPERATOR_REJECT_REASON_MESSAGE);
      return;
    }

    const proposal = await this.loadOperatorProposal(context, proposalId);
    if (!proposal) return;

    proposal.operator = em.getReference(Operator, operatorId);
    const step: BankStep = await this.banks.decide(em, proposal, {
      decision: 'reject',
      reason,
      operatorId,
      actor: `operador:${operatorId}`,
    });
    this.reply(
      outbox,
      phone,
      operator_rejection_confirmed_message(
        BANK_REJECTION_REASONS[reason],
        step.outcome.kind === 'rejected',
      ),
    );
    for (const message of step.messages) this.reply(outbox, message.phone, message.text);

    session.clearTempDataKey(TEMP.activeOperatorProposalId);
    session.setCurrentStep('OPERATOR_SELECT');
    // Grava antes de montar o menu: a lista vem do banco e já deve refletir a etapa.
    await em.flush();
    await this.sendOperatorMenu(context);
  }

  /** Proposta que o operador abriu, ainda com ele; senão volta ao menu. */
  private async loadOperatorProposal(
    context: FlowContext,
    proposalId: string,
  ): Promise<CreditProposal | null> {
    const { em, session, phone, outbox } = context;
    const proposal: CreditProposal | null = await em.findOne(
      CreditProposal,
      {
        id: proposalId,
        status: { $in: [...OPERATOR_OPEN_STATUSES] },
      },
      { populate: [...BANK_ROUTING_POPULATE] },
    );
    if (proposal && session.operatorId) {
      if (await acceptedOperatorTerm(em, proposal.id, session.operatorId)) return proposal;
      // F21: sem o termo, a proposta não abre (nem pelo menu de etapas).
      await this.sendOperatorTermLink(context, proposal);
      return null;
    }

    this.reply(outbox, phone, operator_proposal_unavailable_message());
    session.clearTempDataKey(TEMP.operatorProposals);
    session.clearTempDataKey(TEMP.activeOperatorProposalId);
    session.setCurrentStep('OPERATOR_SELECT');
    await this.sendOperatorMenu(context);
    return null;
  }

  private async sendOperatorMenu(context: FlowContext): Promise<void> {
    const { em, session, phone, outbox } = context;
    const operatorId: string | undefined = session.operatorId;

    if (!operatorId) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }

    const operator: Operator | null = await em.findOne(
      Operator,
      { id: operatorId },
      { populate: ['supplier'] },
    );

    if (!operator) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }

    const proposals: CreditProposal[] = await em.find(
      CreditProposal,
      {
        $or: [
          { operator: operatorId, status: { $in: [...OPERATOR_OPEN_STATUSES] } },
          {
            operator: null,
            supplier: operator.supplier.id,
            status: ProposalStatusEnum.AWAITING_OPERATOR,
          },
        ],
      },
      {
        populate: ['client', 'product', 'productSubclass'],
        limit: 20,
        orderBy: { createdAt: 'ASC' },
      },
    );

    session.setTempData(
      TEMP.operatorProposals,
      proposals.map((proposal) => proposal.id),
    );

    // F21: o nome do cliente só aparece depois do termo daquela proposta.
    const unlocked: Set<string> = await acceptedProposalIds(
      em,
      operatorId,
      proposals.map((proposal) => proposal.id),
    );
    const options: OperatorMenuOption[] = proposals.map((proposal, index) => ({
      index: index + 1,
      clientName: unlocked.has(proposal.id) ? proposal.client.name : lockedProposalLabel(proposal),
      value: proposal.healthQuote ? 'cotação de saúde' : proposalValueLabel(proposal),
      stage:
        proposal.healthQuote && proposal.status in HEALTH_STAGE_LABELS
          ? HEALTH_STAGE_LABELS[proposal.status as ProposalStatusEnum]?.toLowerCase()
          : OPERATOR_STATUS_LABELS[proposal.status],
    }));

    this.reply(outbox, phone, operator_menu_message(options));
  }

  private buildOperatorDetail(proposal: CreditProposal): string {
    // F24: no Seguro Saúde não há valor nem bem; vão as respostas da cotação.
    if (proposal.healthQuote) {
      return [
        `Cliente: ${proposal.client.name}`,
        `Documento: ${Document.create(proposal.client.documentNumber).getFormatted()}`,
        `Telefone: ${proposal.client.phone}`,
        `Banco: ${proposal.supplier?.name ?? '—'}`,
        healthQuoteSummary(proposal.healthQuote),
      ].join('\n');
    }
    const assetLabel: string = proposal.assetType
      ? (ASSET_TYPE_LABELS[proposal.assetType as AssetType] ?? proposal.assetType)
      : '—';

    const lines: string[] = [
      `Cliente: ${proposal.client.name}`,
      `Documento: ${Document.create(proposal.client.documentNumber).getFormatted()}`,
      `Telefone: ${proposal.client.phone}`,
      ...(proposal.product ? [`Produto: ${proposal.product.code} - ${proposal.product.name}`] : []),
      `Banco: ${proposal.supplier?.name ?? '—'}`,
      `Valor do crédito: ${Number(proposal.requestedAmount) > 0 ? toBrl(proposal.requestedAmount) : 'a definir com o cliente'}`,
      ...(proposal.downPayment
        ? [`Valor da entrada: ${toBrl(proposal.getDownPayment()?.toString() ?? '0')}`]
        : []),
      `Tipo do Bem: ${assetLabel}`,
      ...(proposal.licensePlate ? [`Placa: ${proposal.licensePlate}`] : []),
      ...(proposal.vehiclePaidOff ? ['Quitado, sem restrições: sim'] : []),
      ...(proposal.vehicleDocuments?.length
        ? [`Documento do veículo: ${filesLabel(proposal.vehicleDocuments.length)} (enviado acima)`]
        : []),
      ...(proposal.vehicleModel ? [`Veículo: ${proposal.vehicleModel}`] : []),
      ...(proposal.vehicleYear ? [`Ano de fabricação: ${proposal.vehicleYear}`] : []),
      ...(proposal.vehicleOwner
        ? [
            `No nome de: ${proposal.vehicleOwner === 'CLIENT' ? (proposal.client.personType === 'CORPORATE' ? 'a empresa' : 'o cliente') : 'parente de 1º grau'}`,
          ]
        : []),
      ...(proposal.vehicleValue
        ? [
            `Valor estimado do veículo: ${toBrl(proposal.vehicleValue)} (pedido de ${Math.round((Number(proposal.requestedAmount) / Number(proposal.vehicleValue)) * 100)}%)`,
          ]
        : []),
      ...(proposal.client.bankCode
        ? [
            `Conta corrente: banco ${proposal.client.bankCode}, agência ${proposal.client.agency ?? '—'}, conta ${proposal.client.account ?? '—'}${proposal.client.accountDigit ? `-${proposal.client.accountDigit}` : ''}`,
          ]
        : []),
    ];

    return lines.join('\n');
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  /** F43: o que o parceiro informou, para conferir antes de enviar. */
  private buildSummary(session: BotSession): string {
    const get = <T = string>(key: string): T | undefined => session.getTempDataKey<T>(key);
    const corporate: boolean = this.isCorporateIndication(session);
    const productType: ProductType | undefined = get<ProductType>(TEMP.productType);
    // F55: o parceiro não vê o que está no cadastro do cliente.
    const kept: KeptData[] = this.keptData(session);
    const shown = (item: KeptData, value: string): string =>
      kept.includes(item) ? 'o que já está no cadastro' : value;
    const formatDocument = (value: string | undefined): string =>
      value ? Document.create(value).getFormatted() : '—';
    const formatDate = (value: string | undefined): string =>
      value ? value.split('-').reverse().join('/') : '—';
    const formatPhone = (value: string | undefined): string => {
      if (!value) return '—';
      try {
        return Phone.create(value).getFormatted();
      } catch {
        return value;
      }
    };
    const product: string =
      BOT_PRODUCT_LINES.find((line) => line.type === productType)?.label ?? '—';

    const lines: string[] = [
      `Produto: ${product}`,
      ...(corporate
        ? [
            `Empresa: ${get(TEMP.clientName) ?? 'a confirmar pela equipe'}`,
            `CNPJ: ${formatDocument(get(TEMP.clientDocument))}`,
            `Sócio ou administrador: ${get(TEMP.responsibleName) ?? '—'}`,
            `CPF do sócio: ${formatDocument(get(TEMP.responsibleCpf))}`,
          ]
        : [
            `Cliente: ${get(TEMP.clientName) ?? '—'}`,
            `CPF: ${formatDocument(get(TEMP.responsibleCpf))}`,
          ]),
      `${corporate ? 'Nascimento do sócio' : 'Nascimento'}: ${shown('birth', formatDate(get(TEMP.birthDate)))}`,
      `WhatsApp: ${shown('phone', formatPhone(get(TEMP.responsiblePhone)))}`,
      `E-mail: ${shown('email', get(TEMP.responsibleEmail) ?? '—')}`,
    ];

    if (productType === 'SAUDE') {
      const answers: Answers | undefined = get<Answers>(TEMP.questionnaire);
      const ctx: QuestionnaireContext = this.questionnaireContext(session);
      const health: string = answers
        ? `\n\n${healthQuoteSummary(buildHealthQuote(answers, ctx), ctx.now)}`
        : '';
      return `${lines.join('\n')}${health}`;
    }

    const assetType: string | undefined = get(TEMP.assetType);
    const amount: string | undefined = get(TEMP.amount);
    lines.push(
      `Tipo do bem: ${assetType ? (ASSET_TYPE_LABELS[assetType as AssetType] ?? assetType) : '—'}`,
    );
    if (productType === 'REFINANCIAMENTO') {
      lines.push(
        'Quitado, sem restrições: sim',
        `Documento do veículo: ${filesLabel(vehicleDocumentsOf(session).length)}`,
      );
      return lines.join('\n');
    }
    const downPayment: string | undefined = get(TEMP.downPayment);
    lines.push(
      `Placa: ${get(TEMP.licensePlate) ?? 'sem placa'}`,
      `Marca e modelo: ${get(TEMP.vehicleModel) ?? '—'}`,
      `Ano de fabricação: ${get<number>(TEMP.vehicleYear) ?? '—'}`,
      `Valor do bem: ${amount ? toBrl(amount) : '—'}`,
      `Entrada: ${downPayment && Number(downPayment) > 0 ? toBrl(downPayment) : 'sem entrada'}`,
    );
    const account: string | undefined = get(TEMP.account);
    lines.push(
      `Conta corrente: ${shown(
        'account',
        `banco ${get(TEMP.bankCode) ?? '—'}, agência ${get(TEMP.agency) ?? '—'}, ` +
          `conta ${account ? `${account}-${get(TEMP.accountDigit) ?? ''}` : '—'}`,
      )}`,
    );

    return lines.join('\n');
  }

  /** F17: linha de produto (subclasse) da escolha do parceiro no bot. */
  private async findLineForType(
    em: EntityManager,
    productType: ProductType | undefined,
  ): Promise<ProductSubclass | null> {
    const code: string | undefined = BOT_PRODUCT_LINES.find(
      (line) => line.type === productType,
    )?.code;
    return code ? em.findOne(ProductSubclass, { code }) : null;
  }

  private async acquireSession(em: EntityManager, phone: string): Promise<BotSession> {
    let session: BotSession | null = await em.findOne(BotSession, { phone });

    if (session?.isExpired()) {
      await this.discardVehicleDocuments(session);
      await em.remove(session);
      session = null;
    }

    if (!session) {
      session = BotSession.create({ phone, expiresAt: new Date(Date.now() + SESSION_TTL_MS) });
      em.persist(session);
    }

    return session;
  }

  /** F51: número que recebe os pedidos de atendimento do bot (só dígitos, com DDI). */
  private supportPhone(): string | null {
    const digits: string = (process.env.BOT_SUPPORT_PHONE ?? '').replace(/\D/g, '');
    return digits.length >= 10 ? digits : null;
  }

  private hasSupportPhone(): boolean {
    return this.supportPhone() !== null;
  }

  /**
   * F51: depois do aviso de CPF ou CNPJ já cadastrado, "2" encerra a indicação
   * e manda o pedido ao número do atendimento. Devolve true se tratou a mensagem.
   */
  private async handleSupportRequest(context: FlowContext, kind: 'cpf' | 'cnpj'): Promise<boolean> {
    const { em, session, phone, text, outbox } = context;
    const pending: string | undefined = session.getTempDataKey<string>(TEMP.duplicateDocument);
    const supportPhone: string | null = this.supportPhone();
    if (text.trim() !== '2' || !pending?.startsWith(`${kind}:`) || !supportPhone) return false;

    const partner: Client | null = await this.findPartnerByPhone(em, phone);
    const productType: ProductType | undefined = session.getTempDataKey<ProductType>(
      TEMP.productType,
    );
    this.reply(
      outbox,
      supportPhone,
      support_request_message({
        partnerName: partner?.name ?? 'não identificado',
        partnerPhone: this.formatPhone(phone),
        document: Document.create(pending.slice(kind.length + 1)).getFormatted(),
        kind,
        product: BOT_PRODUCT_LINES.find((line) => line.type === productType)?.label ?? '—',
      }),
    );
    this.logger.log(`Support requested by ${phone} for a ${kind} already registered`);

    session.reset();
    this.reply(outbox, phone, SUPPORT_REQUESTED_MESSAGE);
    return true;
  }

  /**
   * F43/F55: cadastro ativo com este CPF ou CNPJ. `blocked` quando não há
   * liberação do gestor para este parceiro; `released` quando há.
   */
  private async checkRegistered(
    em: EntityManager,
    session: BotSession,
    documentNumber: string,
  ): Promise<{ blocked: Client | null; released: IndicationRelease | null }> {
    const client: Client | null = await em.findOne(
      Client,
      { documentNumber, isActive: true },
      { populate: ['masterAgent'] },
    );
    if (!client) return { blocked: null, released: null };
    const released: IndicationRelease | null = await em.findOne(
      IndicationRelease,
      {
        client: client.id,
        partner: { documentNumber: session.documentNumber ?? '' },
        usedAt: null,
        cancelledAt: null,
      },
      { populate: ['client'] },
    );
    return released ? { blocked: null, released } : { blocked: client, released: null };
  }

  /** F54/F55: registra a tentativa bloqueada e avisa o gestor, a cada tentativa. */
  private async registerBlocked(
    context: FlowContext,
    client: Client,
    kind: 'cpf' | 'cnpj',
  ): Promise<void> {
    const { em, session, phone, outbox } = context;
    const previous: number = await em.count(ConsultationLog, {
      phone,
      documentNumber: client.documentNumber,
      outcome: 'DUPLICATE',
    });
    await this.logConsultation(em, phone, client.documentNumber, 'DUPLICATE');

    const supportPhone: string | null = this.supportPhone();
    if (!supportPhone) return;
    const partner: Client | null = await em.findOne(Client, {
      documentNumber: session.documentNumber ?? '',
    });
    const productType: ProductType | undefined = session.getTempDataKey<ProductType>(
      TEMP.productType,
    );
    const site: string = (process.env.SITE_URL ?? '').trim().replace(/\/+$/, '');
    this.reply(
      outbox,
      supportPhone,
      blocked_indication_notice({
        partnerName: partner?.name ?? 'não identificado',
        partnerPhone: this.formatPhone(phone),
        document: Document.create(client.documentNumber).getFormatted(),
        kind,
        product: BOT_PRODUCT_LINES.find((line) => line.type === productType)?.label ?? '—',
        agentName: client.masterAgent?.name,
        attempts: previous + 1,
        url: site && partner ? `${site}/partners/${partner.id}` : null,
      }),
    );
  }

  private formatPhone(value: string): string {
    try {
      return Phone.create(value).getFormatted();
    } catch {
      return value;
    }
  }

  private keptData(session: BotSession): KeptData[] {
    return session.getTempDataKey<KeptData[]>(TEMP.keptData) ?? [];
  }

  /**
   * F55: leva para a conversa os dados do cadastro do cliente liberado, para não
   * perguntar de novo. Com outro CPF ou CNPJ, os dados do cadastro anterior saem.
   */
  private async useRegisteredData(
    context: FlowContext,
    released: IndicationRelease | null,
    kind: 'cpf' | 'cnpj',
  ): Promise<void> {
    const { session, phone, outbox } = context;
    const before: KeptData[] = this.keptData(session);
    for (const item of before) {
      for (const key of KEPT_KEYS[item]) session.clearTempDataKey(key);
    }
    session.clearTempDataKey(TEMP.keptData);

    if (released) {
      const client: Client = released.client;
      const kept: KeptData[] = [];
      const mobile: string | null = parseMobilePhone(client.phone ?? '');
      if (kind === 'cpf' && client.birthDate) {
        session.setTempData(TEMP.birthDate, client.birthDate);
        kept.push('birth');
      }
      if (mobile) {
        session.setTempData(TEMP.responsiblePhone, mobile);
        kept.push('phone');
      }
      if (client.email) {
        session.setTempData(TEMP.responsibleEmail, client.email);
        kept.push('email');
      }
      if (client.bankCode && client.agency && client.account) {
        session.setTempData(TEMP.bankCode, client.bankCode);
        session.setTempData(TEMP.agency, client.agency);
        session.setTempData(TEMP.account, client.account);
        session.setTempData(TEMP.accountDigit, client.accountDigit ?? '');
        kept.push('account');
      }
      session.setTempData(TEMP.keptData, kept);
      this.reply(
        outbox,
        phone,
        released_client_message(Document.create(client.documentNumber).getFormatted(), kind),
      );
    }

    // Corrigindo o documento no resumo, as perguntas que faltam mudam: refaz a partir daqui.
    if ((released || before.length > 0) && session.getTempDataKey<string>(TEMP.editing)) {
      session.clearTempDataKey(TEMP.editing);
      await this.discardVehicleDocuments(session);
    }
  }

  private isPartner(client: Client): boolean {
    return (
      client.subclass?.code === PARTNER_SUBCLASS_CODE || client.class?.code === PARCEIRO_CLASS_CODE
    );
  }

  private async logConsultation(
    em: EntityManager,
    phone: string,
    documentNumber: string | undefined,
    outcome: ConsultationOutcome,
  ): Promise<void> {
    em.persist(ConsultationLog.create({ phone, documentNumber, outcome }));
  }

  private reply(outbox: OutboundMessage[], phone: string, text: string): void {
    outbox.push({ phone, text });
  }

  private async flushOutbox(outbox: OutboundMessage[]): Promise<void> {
    for (const message of outbox) {
      try {
        if (message.file) {
          await this.sendFile(message.phone, message.file);
          continue;
        }
        await this.whatsappProvider.sendMessage(message.phone, message.text);
      } catch (error: unknown) {
        this.logger.error(
          `Failed to deliver outbox message to ${message.phone}`,
          (error as Error).stack,
        );
      }
    }
  }

  /** F52: se o arquivo não sair, o operador recebe um aviso em vez de ficar sem saber. */
  private async sendFile(
    phone: string,
    file: { document: VehicleDocument; proposalId: string },
  ): Promise<void> {
    try {
      await this.whatsappProvider.sendMedia(phone, {
        bytes: await this.storage.readProposalDocument(file.document.key, file.proposalId),
        mimeType: file.document.mimeType,
        fileName: file.document.name,
        caption: 'Documento do veículo',
      });
    } catch (error: unknown) {
      this.logger.error(`Failed to send vehicle document to ${phone}`, (error as Error).stack);
      await this.whatsappProvider.sendMessage(phone, OPERATOR_DOCUMENT_FAILED_MESSAGE);
    }
  }
}
