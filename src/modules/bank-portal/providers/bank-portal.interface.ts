export const BANK_PORTAL_CLIENT = Symbol('BANK_PORTAL_CLIENT');

export type PortalDecision = 'PRE_APPROVED' | 'PENDING' | 'DENIED';

export interface PortalPreAnalysisRequest {
  proposalId: string;
  externalKey: string | null;
  client: {
    documentNumber: string;
    name: string;
    personType: string;
  };
  product: {
    code: string | null;
    name: string | null;
    supplierName: string | null;
  };
  requestedAmount: string;
  downPayment: string | null;
  assetType: string | null;
  licensePlate: string | null;
}

export interface PortalPreAnalysisResponse {
  decision: PortalDecision;
  reference: string;
  preApprovedLimit?: string;
  note?: string;
}

export interface BankPortalClient {
  submitForPreAnalysis(request: PortalPreAnalysisRequest): Promise<PortalPreAnalysisResponse>;
}
