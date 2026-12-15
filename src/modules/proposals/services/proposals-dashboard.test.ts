import { describe, expect, it } from 'bun:test';
import {
  DASHBOARD_PENDING_STATUSES,
  ProposalsService,
  parseStatusFilter,
} from './proposals.service';

describe('parseStatusFilter (P19)', () => {
  it('sem filtro devolve undefined', () => {
    expect(parseStatusFilter(undefined)).toBeUndefined();
    expect(parseStatusFilter('')).toBeUndefined();
    expect(parseStatusFilter(' , ')).toBeUndefined();
  });

  it('aceita um status ou vários separados por vírgula, sem repetir', () => {
    expect(parseStatusFilter('APPROVED')).toEqual(['APPROVED']);
    expect(parseStatusFilter('pending, REVIEW,PENDING')).toEqual(['PENDING', 'REVIEW']);
  });
});

describe('ProposalsService dashboard (P19)', () => {
  function build() {
    const calls: { find?: unknown; count: unknown[]; sql?: string } = { count: [] };
    const repo = {
      count: (where: unknown) => {
        calls.count.push(where);
        return Promise.resolve(3);
      },
      find: (where: unknown, options: unknown) => {
        calls.find = { where, options };
        return Promise.resolve([]);
      },
    };
    const clientRepo = { count: () => Promise.resolve(5) };
    const em = {
      getConnection: () => ({
        execute: (sql: string) => {
          calls.sql = sql;
          return Promise.resolve([{ count: '2', total: '15000.00' }]);
        },
      }),
    };
    const service = new (
      ProposalsService as unknown as new (
        ...args: unknown[]
      ) => ProposalsService
    )(repo, clientRepo, {}, {}, {}, {}, {}, {}, {}, em);
    return { service, calls };
  }

  it('"Pendências" conta só PENDING_INFO', async () => {
    const { service, calls } = build();
    const summary = await service.getDashboardSummary();
    expect([...DASHBOARD_PENDING_STATUSES]).toEqual(['PENDING_INFO']);
    expect(calls.count[1]).toEqual({ status: { $in: ['PENDING_INFO'] } });
    expect(summary.pending).toBe(3);
  });

  it('"Limite aprovado" soma o valor aprovado, com o pré-aprovado e o solicitado como reserva', async () => {
    const { service, calls } = build();
    const summary = await service.getDashboardSummary();
    expect(calls.sql).toContain('coalesce(approved_amount, pre_approved_limit, requested_amount)');
    // F16: contrato enviado e crédito liberado continuam aprovadas.
    expect(calls.sql).toContain("status in ('APPROVED', 'CONTRACT_SENT', 'CREDIT_RELEASED')");
    expect(summary.approvedLimit).toBe('15000.00');
    expect(summary.approvedCount).toBe(2);
  });

  it('lista filtra por vários status e ordena da mais nova para a mais antiga', async () => {
    const { service, calls } = build();
    await service.findAll({ status: 'PENDING,REVIEW', limit: 6 });
    expect(calls.find).toEqual({
      where: { status: { $in: ['PENDING', 'REVIEW'] } },
      options: {
        populate: ['client', 'product', 'productSubclass', 'supplier', 'operator'],
        orderBy: { createdAt: 'DESC' },
        limit: 6,
      },
    });
  });
});
