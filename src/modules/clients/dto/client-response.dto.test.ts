import { describe, expect, it } from 'bun:test';
import type { Client } from '../entities/client.entity';
import { toNetworkResponseList } from './client-network-response.dto';
import { clientPendingItems, toClientResponse } from './client-response.dto';

function clientStub(overrides: Partial<Record<string, unknown>> = {}): Client {
  return {
    id: 'c-1',
    code: '2',
    personType: 'CORPORATE',
    documentNumber: '43003962000107',
    name: 'Alfa Comércio LTDA',
    phone: '5511920180783',
    isActive: true,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  } as unknown as Client;
}

// P39: a máscara antiga apagava os dígitos e o painel recebia documento e telefone vazios.
describe('toClientResponse (P39)', () => {
  it('returns the full document and phone for the admin panel', () => {
    const response = toClientResponse(clientStub());
    expect(response.documentNumber).toBe('43003962000107');
    expect(response.phone).toBe('5511920180783');
  });

  it('keeps a missing phone as null', () => {
    expect(toClientResponse(clientStub({ phone: undefined })).phone).toBeNull();
  });
});

describe('toNetworkResponseList (P39)', () => {
  it('returns the full document', () => {
    const [row] = toNetworkResponseList([
      {
        client_id: 'c-1',
        client_name: 'Alfa',
        client_code: '2',
        document_number: '43003962000107',
        class_name: null,
        subclass_name: null,
        headquarters_name: null,
        master_agent_name: null,
      },
    ]);
    expect(row?.document_number).toBe('43003962000107');
  });
});

describe('clientPendingItems (P22)', () => {
  const complete = {
    phone: '5511920180783',
    email: 'contato@alfa.com.br',
    class: { id: 'cl-1', code: '1', name: 'Consumidor Final' },
    bankCode: '341',
    agency: '1234',
    account: '56789',
    accountDigit: '0',
    accountType: 'CHECKING',
    frontDocumentUrl: 'https://example.com/front.jpg',
    backDocumentUrl: 'https://example.com/back.jpg',
  };

  it('is complete when nothing is missing', () => {
    const response = toClientResponse(clientStub(complete));
    expect(response.pendingItems).toEqual([]);
    expect(response.isComplete).toBe(true);
  });

  it('lists every missing field, in form order', () => {
    const response = toClientResponse(clientStub());
    expect(response.isComplete).toBe(false);
    expect(response.pendingItems).toEqual([
      'email',
      'class',
      'bank_code',
      'agency',
      'account',
      'account_digit',
      'account_type',
      'front_document',
      'back_document',
    ]);
  });

  it('treats blank strings as missing', () => {
    expect(
      clientPendingItems(clientStub({ ...complete, phone: '  ', backDocumentUrl: '' })),
    ).toEqual(['phone', 'back_document']);
  });
});
