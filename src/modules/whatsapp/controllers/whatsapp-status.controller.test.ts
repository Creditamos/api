import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import type { EvolutionManagerService } from '../services/evolution-manager.service';
import { QRCODE_VALIDITY_MS, WhatsappStateService } from '../services/whatsapp-state.service';
import { WhatsappStatusController } from './whatsapp-status.controller';

function harness(connected = false) {
  const state = new WhatsappStateService();
  let counter = 0;
  let restarts = 0;
  const evolution = {
    isInstanceConnected: async () => connected,
    fetchQrcodeCode: async () => `qr-code-${++counter}`,
    restartInstance: async () => {
      restarts++;
      return true;
    },
  };
  const controller = new WhatsappStatusController(
    state,
    evolution as unknown as EvolutionManagerService,
  );
  return { controller, fetches: () => counter, restarts: () => restarts };
}

describe('WhatsappStatusController — validade do QR code (P20)', () => {
  afterEach(() => {
    (Date.now as unknown as { mockRestore?: () => void }).mockRestore?.();
  });

  it('busca o QR uma vez e devolve a validade', async () => {
    const { controller, fetches } = harness();
    const res = await controller.getStatus();

    expect(res.qrcode).toBe('qr-code-1');
    expect(res.qrcodeExpired).toBe(false);
    expect(res.qrcodeExpiresAt).not.toBeNull();
    expect(fetches()).toBe(1);
  });

  it('não troca o QR enquanto ele estiver válido', async () => {
    const { controller, fetches } = harness();
    const t0 = Date.now();
    await controller.getStatus();

    spyOn(Date, 'now').mockReturnValue(t0 + QRCODE_VALIDITY_MS - 1000);
    const res = await controller.getStatus();

    expect(res.qrcode).toBe('qr-code-1');
    expect(fetches()).toBe(1);
  });

  it('depois de vencido, devolve expirado sem buscar um código novo', async () => {
    const { controller, fetches } = harness();
    const t0 = Date.now();
    await controller.getStatus();

    spyOn(Date, 'now').mockReturnValue(t0 + QRCODE_VALIDITY_MS + 1);
    const res = await controller.getStatus();

    expect(res.qrcode).toBeNull();
    expect(res.qrcodeExpired).toBe(true);
    expect(fetches()).toBe(1);
  });

  it('"Gerar novo código" reinicia a sessão, busca outro QR e reinicia a validade', async () => {
    const { controller, fetches, restarts } = harness();
    const t0 = Date.now();
    await controller.getStatus();

    spyOn(Date, 'now').mockReturnValue(t0 + QRCODE_VALIDITY_MS + 1);
    const res = await controller.regenerateQrcode();

    expect(res.qrcode).toBe('qr-code-2');
    expect(res.qrcodeExpired).toBe(false);
    expect(fetches()).toBe(2);
    expect(restarts()).toBe(1);
  });

  it('conectado: sem QR e sem validade', async () => {
    const { controller } = harness(true);
    const res = await controller.getStatus();

    expect(res).toEqual({
      connectionStatus: 'open',
      qrcode: null,
      qrcodeExpiresAt: null,
      qrcodeExpired: false,
    });
  });
});
