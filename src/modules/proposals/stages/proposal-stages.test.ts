import { describe, expect, it } from 'bun:test';
import type { EntityManager } from '@mikro-orm/postgresql';
import { ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';
import { type ProposalStage, STAGE_MESSAGES } from '../../bot-flow/messages/bot-messages';
import type { CreditProposal } from '../entities/credit-proposal.entity';
import type { ProposalEvent } from '../entities/proposal-event.entity';
import { changeStage, operatorStagesFor, type StageNotice, stageNotices } from './proposal-stages';

const PARTNER_PHONE = '5511988887777';
const CLIENT_PHONE = '5511977776666';

function proposal(overrides: Record<string, unknown> = {}): CreditProposal {
  return {
    id: 'p1',
    code: 6,
    status: 'AWAITING_OPERATOR',
    requestedAmount: '50000.00',
    client: { name: 'Maria Souza', personType: 'INDIVIDUAL', phone: '5511900000000' },
    partner: { name: 'Pedro Parceiro', phone: PARTNER_PHONE },
    responsiblePhone: CLIENT_PHONE,
    productSubclass: { name: 'CDC' },
    product: { name: 'CDC Banco Secreto' },
    supplier: { name: 'Banco Secreto' },
    ...overrides,
  } as unknown as CreditProposal;
}

function fakeEm(): { em: EntityManager; events: ProposalEvent[] } {
  const events: ProposalEvent[] = [];
  const em = {
    persist: (entity: ProposalEvent) => {
      events.push(entity);
      return em;
    },
  } as unknown as EntityManager;
  return { em, events };
}

const STAGES: ProposalStage[] = [
  'CLIENT_AUTHORIZED',
  'CLIENT_DECLINED',
  'IN_REVIEW',
  'PENDING_DOCUMENTS',
  'APPROVED',
  'CONTRACT_SENT',
  'CREDIT_RELEASED',
  'NOT_APPROVED',
  'CANCELLED',
];

describe('F16: stage notices', () => {
  it('every stage goes to the partner and to the client, with the code', () => {
    for (const stage of STAGES) {
      const notices: StageNotice[] = stageNotices(proposal(), stage);
      expect(notices.map((n) => [n.to, n.phone])).toEqual([
        ['partner', PARTNER_PHONE],
        ['client', CLIENT_PHONE],
      ]);
      expect(notices[0].text).toContain('#0006');
      expect(notices[1].text).toContain('#0006');
      expect(notices[0].text).toContain('Pedro');
      expect(notices[1].text).toContain('Maria');
    }
  });

  it('no notice shows the bank name or a rejection reason', () => {
    const p = proposal({ approvedAmount: '45000.00', pendingDocuments: 'RG e CNH' });
    for (const stage of STAGES) {
      for (const notice of stageNotices(p, stage)) {
        expect(notice.text).not.toContain('Banco Secreto');
        expect(notice.text).not.toMatch(/score|renda|política|motivo/i);
      }
    }
  });

  it('fills the line, the requested and approved values and the documents', () => {
    const p = proposal({ approvedAmount: '45000.00', pendingDocuments: 'RG e CNH' });
    expect(stageNotices(p, 'CLIENT_AUTHORIZED')[0].text).toBe(
      'Olá, Pedro! Maria autorizou a indicação #0006 (CDC, R$ 50.000,00). ' +
        'A proposta já está em análise, e vamos te avisar por aqui a cada etapa.',
    );
    expect(stageNotices(p, 'APPROVED')[1].text).toContain('aprovada no valor de R$ 45.000,00');
    expect(stageNotices(p, 'PENDING_DOCUMENTS')[1].text).toContain(
      'precisamos destes documentos: RG e CNH.',
    );
  });

  it('a proposal without a partner only notifies the client', () => {
    const notices = stageNotices(proposal({ partner: undefined }), 'IN_REVIEW');
    expect(notices.map((n) => n.to)).toEqual(['client']);
  });

  it('a company proposal greets the partner (sócio) by first name', () => {
    const p = proposal({
      client: { name: 'Transportes Visual Ltda', personType: 'CORPORATE', phone: '551130000000' },
      responsibleName: 'João Sócio da Silva',
    });
    expect(stageNotices(p, 'IN_REVIEW')[1].text).toStartWith('João, sua solicitação #0006');
  });
});

describe('F16: changeStage', () => {
  it('moves the stage, records it and returns the two notices', () => {
    const { em, events } = fakeEm();
    const p = proposal();
    const notices = changeStage(em, p, ProposalStatusEnum.REVIEW, { actor: 'Gestor' });
    expect(p.status).toBe('REVIEW');
    expect(notices).toHaveLength(2);
    expect(events.map((e) => e.type)).toEqual(['STATUS_CHANGED', 'NOTICE_SENT', 'NOTICE_SENT']);
    expect(events[1].payload).toMatchObject({ stage: 'IN_REVIEW', to: 'partner' });
  });

  it('the same stage again changes nothing and sends nothing', () => {
    const { em, events } = fakeEm();
    const p = proposal({ status: 'REVIEW' });
    expect(changeStage(em, p, ProposalStatusEnum.REVIEW)).toEqual([]);
    expect(events).toHaveLength(0);
  });

  it('refuses a stage out of order', () => {
    const { em } = fakeEm();
    expect(() => changeStage(em, proposal(), ProposalStatusEnum.CONTRACT_SENT)).toThrow();
    expect(() =>
      changeStage(em, proposal({ status: 'CREDIT_RELEASED' }), ProposalStatusEnum.CANCELLED),
    ).toThrow();
    expect(() =>
      changeStage(em, proposal({ status: 'APPROVED' }), ProposalStatusEnum.REJECTED),
    ).toThrow();
  });

  it('documents pending needs the list; approved keeps the approved value', () => {
    const { em } = fakeEm();
    expect(() => changeStage(em, proposal(), ProposalStatusEnum.PENDING_INFO)).toThrow(
      'Informe os documentos pendentes.',
    );
    const p = proposal();
    changeStage(em, p, ProposalStatusEnum.APPROVED, { approvedAmount: '45000' });
    expect(p.approvedAmount).toBe('45000.00');
  });

  it('back to "awaiting operator" (bank change) sends no notice', () => {
    const { em } = fakeEm();
    expect(
      changeStage(em, proposal({ status: 'REVIEW' }), ProposalStatusEnum.AWAITING_OPERATOR),
    ).toEqual([]);
  });

  it('follows the order up to credit released', () => {
    const { em } = fakeEm();
    const p = proposal();
    for (const status of [
      ProposalStatusEnum.REVIEW,
      ProposalStatusEnum.PENDING_INFO,
      ProposalStatusEnum.REVIEW,
      ProposalStatusEnum.APPROVED,
      ProposalStatusEnum.CONTRACT_SENT,
      ProposalStatusEnum.CREDIT_RELEASED,
    ]) {
      expect(changeStage(em, p, status, { documents: 'RG' })).toHaveLength(2);
    }
    expect(p.status).toBe('CREDIT_RELEASED');
  });
});

describe('F24: health insurance stages', () => {
  const health = (overrides: Record<string, unknown> = {}) =>
    proposal({
      requestedAmount: '0.00',
      productSubclass: { name: 'Seguro Saúde' },
      healthQuote: { planFor: 'SELF', livesCount: 1 },
      ...overrides,
    });

  it('"quote sent" and "plan active" replace approved and credit released, with no value', () => {
    for (const stage of ['CLIENT_AUTHORIZED', 'APPROVED', 'CREDIT_RELEASED'] as ProposalStage[]) {
      const texts: string = stageNotices(health(), stage)
        .map((n) => n.text)
        .join('\n');
      expect(texts).not.toContain('R$');
      expect(texts).not.toContain('crédito');
    }
    expect(stageNotices(health(), 'APPROVED')[1].text).toContain('cotação');
    expect(stageNotices(health(), 'CREDIT_RELEASED')[1].text).toContain('plano de saúde');
    // As outras etapas seguem os textos gerais.
    expect(stageNotices(health(), 'CONTRACT_SENT')[1].text).toContain('contrato');
  });

  it('the operator menu shows the health labels and "quote sent" keeps no approved value', () => {
    expect(operatorStagesFor(health()).map((s) => s.label)).toEqual([
      'Em análise',
      'Documentos pendentes',
      'Cotação enviada',
      'Contrato enviado',
      'Plano ativo',
    ]);
    expect(operatorStagesFor(proposal()).find((s) => s.key === '3')?.label).toBe('Aprovada');
    const { em, events } = fakeEm();
    const p = health({ status: 'REVIEW' });
    changeStage(em, p, ProposalStatusEnum.APPROVED, { approvedAmount: '45000' });
    expect(p.status).toBe('APPROVED');
    expect(p.approvedAmount).toBeUndefined();
    expect(events[0].payload).not.toHaveProperty('approvedAmount');
  });
});

describe('F41: proposal without a partner', () => {
  it('tells the client to talk to Creditamos, never to a partner', () => {
    const vars = {
      cliente: 'Maria',
      parceiro: 'parceiro',
      codigo: '#0019',
      produto: 'CDC',
      valor: 'R$ 1,00',
      valorAprovado: 'R$ 1,00',
      documentos: '',
    };
    for (const stage of ['CANCELLED', 'NOT_APPROVED'] as const) {
      const alone: string = STAGE_MESSAGES[stage].client({ ...vars, semParceiro: true });
      expect(alone).toContain('fale com a Creditamos por aqui');
      expect(alone).not.toContain('parceiro');
      expect(STAGE_MESSAGES[stage].client(vars)).toContain('parceiro que te indicou');
    }
  });
});
