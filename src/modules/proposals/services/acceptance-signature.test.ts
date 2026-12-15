import { describe, expect, it } from 'bun:test';
import { AcceptanceService, SIGNATURE_REQUIRED_MESSAGE } from './acceptance.service';

const DATA_URL = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64')}`;

interface FakeProposal {
  status: string;
  client: { id: string; signatureKey?: string; signatureUpdatedAt?: Date };
  acceptanceSignatureKey?: string;
  acceptedAt?: Date;
  updatedAt?: Date;
}

function setup(proposal: FakeProposal) {
  const saved: Buffer[] = [];
  const events: Array<{ payload: Record<string, unknown> }> = [];
  const em = {
    findOne: async () => proposal,
    persist: (event: { payload: Record<string, unknown> }) => events.push(event),
  };
  const service = new AcceptanceService(
    { findOne: async () => proposal } as never,
    { transactional: async (fn: (e: typeof em) => Promise<void>) => fn(em) } as never,
    {
      forward: async () => ({ status: 'AWAITING_OPERATOR', step: {}, messages: [] }),
      notifyAll: async () => undefined,
    } as never,
    {
      saveSignature: async (png: Buffer, clientId: string) => {
        saved.push(png);
        return { key: `signatures/${clientId}/nova.png`, url: '', mimeType: 'image/png', size: 1 };
      },
      readSignature: async () => new Uint8Array([1]),
    } as never,
  );
  return { service, saved, events };
}

describe('AcceptanceService signature (L22)', () => {
  it('não aprova sem assinatura', async () => {
    const { service } = setup({ status: 'AWAITING_ACCEPTANCE', client: { id: 'c1' } });
    await expect(service.decide('t', 'approve')).rejects.toThrow(SIGNATURE_REQUIRED_MESSAGE);
  });

  it('salva a nova assinatura no cliente e no aceite', async () => {
    const proposal: FakeProposal = { status: 'AWAITING_ACCEPTANCE', client: { id: 'c1' } };
    const { service, saved, events } = setup(proposal);
    const result = await service.decide(
      't',
      'approve',
      { signature: DATA_URL, termVersion: '1.0-2026-12-09' },
      { ip: '1.2.3.4', userAgent: 'teste' },
    );
    expect(result.outcome).toBe('accepted');
    expect(saved).toHaveLength(1);
    expect(proposal.client.signatureKey).toBe('signatures/c1/nova.png');
    expect(proposal.acceptanceSignatureKey).toBe('signatures/c1/nova.png');
    expect(events[0].payload).toMatchObject({
      signature: 'new',
      termVersion: '1.0-2026-12-09',
      ip: '1.2.3.4',
      userAgent: 'teste',
    });
  });

  it('reaproveita a assinatura salva', async () => {
    const proposal: FakeProposal = {
      status: 'AWAITING_ACCEPTANCE',
      client: { id: 'c1', signatureKey: 'signatures/c1/antiga.png' },
    };
    const { service, saved } = setup(proposal);
    await service.decide('t', 'approve', { useSavedSignature: true });
    expect(saved).toHaveLength(0);
    expect(proposal.acceptanceSignatureKey).toBe('signatures/c1/antiga.png');
  });

  it('não reaproveita quando o cliente não tem assinatura salva', async () => {
    const { service } = setup({ status: 'AWAITING_ACCEPTANCE', client: { id: 'c1' } });
    await expect(service.decide('t', 'approve', { useSavedSignature: true })).rejects.toThrow(
      SIGNATURE_REQUIRED_MESSAGE,
    );
  });

  it('recusa não pede assinatura', async () => {
    const { service } = setup({ status: 'AWAITING_ACCEPTANCE', client: { id: 'c1' } });
    expect((await service.decide('t', 'reject')).outcome).toBe('rejected');
  });

  it('só mostra a assinatura salva enquanto aguarda o aceite', async () => {
    const waiting = setup({
      status: 'AWAITING_ACCEPTANCE',
      client: { id: 'c1', signatureKey: 'signatures/c1/a.png' },
    });
    expect(await waiting.service.getSavedSignature('t')).not.toBeNull();
    const done = setup({
      status: 'SUBMITTED',
      client: { id: 'c1', signatureKey: 'signatures/c1/a.png' },
    });
    expect(await done.service.getSavedSignature('t')).toBeNull();
  });
});
