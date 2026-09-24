import { Injectable } from '@nestjs/common';
import { Money } from '../../../value-objects/money.vo';
import { loadBankPortalConfig } from '../bank-portal.config';
import type {
  BankPortalClient,
  PortalPreAnalysisRequest,
  PortalPreAnalysisResponse,
} from './bank-portal.interface';

/**
 * Stub determinístico do portal do banco para pré-análise.
 *
 * Substitui a integração real (que virá via HTTP) e segue regras simples:
 * - valor acima de `PORTAL_FAKE_MAX_AMOUNT` → `DENIED`;
 * - igual ao limite → `PENDING` (acende o caso de espera por mais informações);
 * - abaixo → `PRE_APPROVED`, com limite igual ao valor solicitado.
 *
 * A referência retornada segue o formato `CT-XXXXXXXX-<timestamp>` e vira o
 * `externalKey` da proposta.
 */
@Injectable()
export class FakeBankPortalClient implements BankPortalClient {
  public async submitForPreAnalysis(
    request: PortalPreAnalysisRequest,
  ): Promise<PortalPreAnalysisResponse> {
    const config = loadBankPortalConfig();
    const amount: Money = Money.create(request.requestedAmount);
    const max: Money = Money.create(config.fakeMaxAmount);

    const reference: string = this.buildReference(request);

    if (amount.isGreaterThan(max)) {
      return {
        decision: 'DENIED',
        reference,
        note: 'Valor acima do limite de pré-análise automática.',
      };
    }

    if (amount.equals(max)) {
      return {
        decision: 'PENDING',
        reference,
        note: 'Solicitação em análise manual no portal.',
      };
    }

    return {
      decision: 'PRE_APPROVED',
      reference,
      preApprovedLimit: amount.toString(),
      note: 'Pré-aprovação automática (portal de homologação).',
    };
  }

  private buildReference(request: PortalPreAnalysisRequest): string {
    const idTag: string = request.externalKey ?? request.proposalId.replace(/-/g, '').slice(0, 8);
    return `CT-${idTag}-${Date.now()}`;
  }
}
