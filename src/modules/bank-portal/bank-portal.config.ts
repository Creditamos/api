export interface BankPortalConfig {
  enabled: boolean;
  fakeMaxAmount: string;
  submissionIntervalMs: number;
}

export function loadBankPortalConfig(): BankPortalConfig {
  return {
    enabled: (process.env.PORTAL_ENABLED ?? 'true').trim().toLowerCase() !== 'false',
    fakeMaxAmount: process.env.PORTAL_FAKE_MAX_AMOUNT ?? '500000.00',
    submissionIntervalMs: Number.parseInt(process.env.PORTAL_SUBMISSION_INTERVAL_MS ?? '60000', 10),
  };
}
