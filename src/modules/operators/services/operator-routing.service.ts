import type { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { areaCodeOf } from '../../../common/utils/area-codes';
import { ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';
import { CreditProposal } from '../../proposals/entities/credit-proposal.entity';
import { Operator } from '../entities/operator.entity';
import { OperatorAreaCode } from '../entities/operator-area-code.entity';
import { OperatorProduct } from '../entities/operator-product.entity';

/** Propostas "em aberto" com o operador, para o critério da D02. */
export const OPEN_PROPOSAL_STATUSES: readonly ProposalStatusEnum[] = [
  ProposalStatusEnum.AWAITING_OPERATOR,
  ProposalStatusEnum.PENDING_INFO,
  ProposalStatusEnum.REVIEW,
];

/**
 * Por que o operador foi escolhido, para o histórico da proposta:
 * - `area-code`: o único do banco que atende o produto e o DDD;
 * - `least-open`: entre vários, o que tinha menos propostas em aberto (D02);
 * - `round-robin`: empate em propostas em aberto, recebe quem está há mais
 *   tempo sem receber (D02);
 * - `default`: nenhum atende o DDD, foi para o operador padrão (D01);
 * - `unassigned`: nenhum atende e o banco não tem padrão: fica sem operador.
 */
export type RoutingReason = 'area-code' | 'least-open' | 'round-robin' | 'default' | 'unassigned';

export interface RoutingInput {
  supplierId: string;
  productId?: string | null;
  /** Telefone do cliente proponente (não o do parceiro). */
  clientPhone?: string | null;
}

export interface RoutingResult {
  operator: Operator | null;
  reason: RoutingReason;
  areaCode: string | null;
  /** Quantos operadores atendiam o produto e o DDD. */
  candidates: number;
  /** Propostas em aberto de cada candidato, quando houve mais de um. */
  openCounts?: Record<string, number>;
}

/**
 * F07: escolhe o operador da proposta pelo DDD do telefone do cliente.
 * O operador precisa ser ativo, do banco da vez, atender o produto (F05) e o
 * DDD (F06). Grava em `lastAssignedAt` quando o operador recebe, para o rodízio.
 */
@Injectable()
export class OperatorRoutingService {
  public async pick(em: EntityManager, input: RoutingInput): Promise<RoutingResult> {
    const areaCode: string | null = areaCodeOf(input.clientPhone);
    const candidates: Operator[] = areaCode ? await this.candidates(em, input, areaCode) : [];

    if (candidates.length === 1) {
      return this.assign(candidates[0], { reason: 'area-code', areaCode, candidates: 1 });
    }

    if (candidates.length > 1) {
      const openCounts: Record<string, number> = {};
      for (const operator of candidates) {
        openCounts[operator.id] = await em.count(CreditProposal, {
          operator: operator.id,
          status: { $in: [...OPEN_PROPOSAL_STATUSES] },
        });
      }
      const fewest: number = Math.min(...Object.values(openCounts));
      const tied: Operator[] = candidates.filter((operator) => openCounts[operator.id] === fewest);
      // Empate: quem está há mais tempo sem receber (nunca recebeu vem antes).
      tied.sort(
        (a, b) =>
          (a.lastAssignedAt?.getTime() ?? 0) - (b.lastAssignedAt?.getTime() ?? 0) ||
          a.code.localeCompare(b.code),
      );
      return this.assign(tied[0], {
        reason: tied.length > 1 ? 'round-robin' : 'least-open',
        areaCode,
        candidates: candidates.length,
        openCounts,
      });
    }

    const fallback: Operator | null = await em.findOne(Operator, {
      supplier: input.supplierId,
      isDefault: true,
      isActive: true,
    });
    if (fallback) {
      return this.assign(fallback, { reason: 'default', areaCode, candidates: 0 });
    }
    return { operator: null, reason: 'unassigned', areaCode, candidates: 0 };
  }

  /**
   * F17: o banco tem quem atenda este cliente (operador do produto e do DDD,
   * ou operador padrão)? Não muda nada, só consulta.
   */
  public async canServe(em: EntityManager, input: RoutingInput): Promise<boolean> {
    const areaCode: string | null = areaCodeOf(input.clientPhone);
    if (areaCode && (await this.candidates(em, input, areaCode)).length > 0) return true;
    const fallback: number = await em.count(Operator, {
      supplier: input.supplierId,
      isDefault: true,
      isActive: true,
    });
    return fallback > 0;
  }

  private async candidates(
    em: EntityManager,
    input: RoutingInput,
    areaCode: string,
  ): Promise<Operator[]> {
    const byArea: OperatorAreaCode[] = await em.find(OperatorAreaCode, { areaCode });
    let ids: string[] = byArea.map((link) => link.operator.id);
    if (ids.length === 0) return [];

    if (input.productId) {
      const byProduct: OperatorProduct[] = await em.find(OperatorProduct, {
        product: input.productId,
        operator: { $in: ids },
      });
      ids = byProduct.map((link) => link.operator.id);
      if (ids.length === 0) return [];
    }

    return em.find(Operator, {
      id: { $in: ids },
      supplier: input.supplierId,
      isActive: true,
    });
  }

  private assign(operator: Operator, result: Omit<RoutingResult, 'operator'>): RoutingResult {
    operator.lastAssignedAt = new Date();
    return { operator, ...result };
  }
}
