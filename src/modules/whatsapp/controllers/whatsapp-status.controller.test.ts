import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import type { EvolutionManagerService } from '../services/evolution-manager.service';
import { QRCODE_VALIDITY_MS, WhatsappStateService } from '../services/whatsapp-state.service';
import { WhatsappStatusController } from './whatsapp-status.controller';

function harness(initiallyConnected = false) {
  const state = new WhatsappStateService();
  let connected = initiallyConnected;
  let counter = 0;
  let restarts = 0;
  let deviceFetches = 0;
  const sent: Array<{ number: string; text: string }> = [];
  const evolution = {
    isInstanceConnected: async () => connected,
    fetchConnectedDevice: async () => {
      deviceFetches++;
      return { phoneNumber: '5511920180783', profileName: 'Creditamos' };
    },
    logoutInstance: async () => {
      connected = false;
    },
    sendText: async (number: string, text: string) => {
      sent.push({ number, text });
    },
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
  return {
    controller,
    fetches: () => counter,
    restarts: () => restarts,
    deviceFetches: () => deviceFetches,
    sent,
  };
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
      phoneNumber: '5511920180783',
      profileName: 'Creditamos',
    });
  });
});

describe('WhatsappStatusController — aparelho conectado (C18)', () => {
  it('busca o número do aparelho uma vez por conexão', async () => {
    const { controller, deviceFetches } = harness(true);
    await controller.getStatus();
    await controller.getStatus();

    expect(deviceFetches()).toBe(1);
  });

  it('desconectar encerra a sessão e some com o número', async () => {
    const { controller } = harness(true);
    await controller.getStatus();

    const res = await controller.logout();
    expect(res.connectionStatus).toBe('close');
    expect(res.phoneNumber).toBeNull();

    const next = await controller.getStatus();
    expect(next.connectionStatus).toBe('close');
    expect(next.qrcode).toBe('qr-code-1');
  });

  it('mensagem de teste vai para o próprio número conectado', async () => {
    const { controller, sent } = harness(true);
    await controller.getStatus();

    const res = await controller.sendTestMessage();
    expect(res).toEqual({ sent: true, phoneNumber: '5511920180783' });
    expect(sent).toHaveLength(1);
    expect(sent[0].number).toBe('5511920180783');
  });

  it('mensagem de teste sem conexão responde 409', async () => {
    const { controller, sent } = harness(false);
    await controller.getStatus();

    await expect(controller.sendTestMessage()).rejects.toThrow('não está conectado');
    expect(sent).toHaveLength(0);
  });
});
