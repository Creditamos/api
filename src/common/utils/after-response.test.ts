import { describe, expect, it } from 'bun:test';
import { Logger } from '@nestjs/common';
import { runAfterResponse, settleAfterResponse } from './after-response';

describe('runAfterResponse (F41)', () => {
  it('não segura quem chamou e roda o envio logo depois', async () => {
    const order: string[] = [];
    runAfterResponse(new Logger('teste'), 'envio', async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      order.push('enviado');
    });
    order.push('respondido');
    await settleAfterResponse();
    expect(order).toEqual(['respondido', 'enviado']);
  });

  it('uma falha no envio só vai para o log', async () => {
    const logger = new Logger('teste');
    const errors: string[] = [];
    logger.error = (message: unknown) => {
      errors.push(String(message));
    };
    runAfterResponse(logger, 'Falha ao avisar', async () => {
      throw new Error('WhatsApp fora do ar');
    });
    await settleAfterResponse();
    expect(errors[0]).toContain('WhatsApp fora do ar');
  });
});
