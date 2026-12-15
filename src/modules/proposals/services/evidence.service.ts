import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { type TermText, termText } from '../../../common/terms/term-texts';
import { PartnerTermAcceptance } from '../../bot-flow/entities/partner-term-acceptance.entity';
import { StorageService } from '../../storage/storage.service';
import { CreditProposal } from '../entities/credit-proposal.entity';
import { OperatorTermAcceptance } from '../entities/operator-term-acceptance.entity';
import { PROPOSAL_EVENT_TYPES, ProposalEvent } from '../entities/proposal-event.entity';
import { type ConversationMessage, ProposalsService } from './proposals.service';

export interface EvidenceAcceptance {
  /** Quem aceitou. */
  name: string;
  document: string | null;
  /** Número de onde aceitou (parceiro) ou para onde foi o link (cliente). */
  phone: string | null;
  acceptedAt: string | null;
  ip: string | null;
  userAgent: string | null;
  /** `new`: desenhada neste aceite; `saved`: a assinatura salva da pessoa. */
  signatureSource: 'new' | 'saved' | null;
  hasSignature: boolean;
  termVersion: string | null;
  /** Texto exato da versão aceita; null quando a versão não está no registro. */
  term: TermText | null;
}

export interface ProposalEvidence {
  partner: (EvidenceAcceptance & { linkSentAt: string | null }) | null;
  client: (EvidenceAcceptance & { linkSentAt: string | null; signerName: string | null }) | null;
  /** F21: termos dos operadores que receberam os dados (um por operador, em ordem). */
  operators: (EvidenceAcceptance & { id: string; linkSentAt: string | null })[];
  conversation: ConversationMessage[];
}

/**
 * F10: comprovantes da proposta, para mostrar ao banco ou ao cliente quem
 * indicou, quem autorizou, quando, de qual número e com qual texto.
 */
@Injectable()
export class EvidenceService {
  public constructor(
    private readonly em: EntityManager,
    private readonly proposals: ProposalsService,
    private readonly storage: StorageService,
  ) {}

  public async gather(id: string): Promise<ProposalEvidence | null> {
    const em: EntityManager = this.em.fork();
    const proposal: CreditProposal | null = await em.findOne(
      CreditProposal,
      { id },
      { populate: ['client'] },
    );
    if (!proposal) return null;

    const term: PartnerTermAcceptance | null = await this.partnerTerm(em, id);
    const events: ProposalEvent[] = await em.find(
      ProposalEvent,
      {
        proposal: id,
        type: { $in: [PROPOSAL_EVENT_TYPES.CLIENT_ACCEPTED, PROPOSAL_EVENT_TYPES.ACCEPTANCE_SENT] },
      },
      { orderBy: { createdAt: 'ASC' } },
    );
    const accepted: ProposalEvent | undefined = events.find(
      (event) => event.type === PROPOSAL_EVENT_TYPES.CLIENT_ACCEPTED,
    );
    const linkSent: ProposalEvent | undefined = events.find(
      (event) => event.type === PROPOSAL_EVENT_TYPES.ACCEPTANCE_SENT,
    );
    const payload: Record<string, unknown> = accepted?.payload ?? {};
    const clientVersion: string | null = text(payload.termVersion);
    const corporate: boolean = proposal.client.personType === 'CORPORATE';

    return {
      partner: term
        ? {
            name: term.partner.name,
            document: term.partner.documentNumber ?? null,
            phone: term.phone,
            acceptedAt: term.decidedAt?.toISOString() ?? null,
            ip: term.ip ?? null,
            userAgent: term.userAgent ?? null,
            signatureSource: term.signatureSource ?? null,
            hasSignature: !!term.signatureKey,
            termVersion: term.termVersion ?? null,
            term: termText(term.termVersion),
            linkSentAt: term.createdAt?.toISOString() ?? null,
          }
        : null,
      client:
        proposal.acceptedAt || linkSent
          ? {
              name: proposal.client.name,
              document: proposal.client.documentNumber ?? null,
              signerName: corporate ? (proposal.responsibleName ?? null) : null,
              phone: proposal.responsiblePhone ?? proposal.client.phone ?? null,
              acceptedAt: proposal.acceptedAt?.toISOString() ?? null,
              ip: text(payload.ip),
              userAgent: text(payload.userAgent),
              signatureSource:
                payload.signature === 'new' || payload.signature === 'saved'
                  ? payload.signature
                  : null,
              hasSignature: !!proposal.acceptanceSignatureKey,
              termVersion: clientVersion,
              term: termText(clientVersion),
              linkSentAt: linkSent?.createdAt.toISOString() ?? null,
            }
          : null,
      operators: (
        await em.find(
          OperatorTermAcceptance,
          { proposal: id, status: 'ACCEPTED' },
          { populate: ['operator'], orderBy: { decidedAt: 'ASC' } },
        )
      ).map((accepted) => ({
        id: accepted.id,
        name: accepted.operator.fullName,
        document: accepted.operator.cpf ?? null,
        phone: accepted.phone ?? null,
        acceptedAt: accepted.decidedAt?.toISOString() ?? null,
        ip: accepted.ip ?? null,
        userAgent: accepted.userAgent ?? null,
        signatureSource: accepted.signatureSource ?? null,
        hasSignature: !!accepted.signatureKey,
        termVersion: accepted.termVersion ?? null,
        term: termText(accepted.termVersion),
        linkSentAt: accepted.createdAt.toISOString(),
      })),
      conversation: (await this.proposals.conversation(id)) ?? [],
    };
  }

  /** Assinatura usada pelo parceiro no termo da indicação. */
  public async partnerSignature(id: string): Promise<Uint8Array | null> {
    const term: PartnerTermAcceptance | null = await this.partnerTerm(this.em.fork(), id);
    if (!term?.signatureKey) return null;
    return this.storage.readSignature(term.signatureKey);
  }

  /** F21: assinatura usada pelo operador no termo daquela proposta. */
  public async operatorSignature(id: string, acceptanceId: string): Promise<Uint8Array | null> {
    const accepted: OperatorTermAcceptance | null = await this.em
      .fork()
      .findOne(OperatorTermAcceptance, { id: acceptanceId, proposal: id, status: 'ACCEPTED' });
    if (!accepted?.signatureKey) return null;
    return this.storage.readSignature(accepted.signatureKey);
  }

  private partnerTerm(
    em: EntityManager,
    proposalId: string,
  ): Promise<PartnerTermAcceptance | null> {
    return em.findOne(
      PartnerTermAcceptance,
      { proposal: proposalId, status: 'ACCEPTED' },
      { populate: ['partner'], orderBy: { decidedAt: 'DESC' } },
    );
  }
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}
