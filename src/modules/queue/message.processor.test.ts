import { describe, expect, it } from 'bun:test';
import type { EntityRepository } from '@mikro-orm/core';
import type { EntityManager } from '@mikro-orm/postgresql';
import type { Job } from 'bullmq';
import { Client } from '../clients/client.entity';
import type { Product } from '../products/product.entity';
import { DOCUMENT_NOT_FOUND_MESSAGE } from '../whatsapp/bot-messages';
import { BotSession } from '../whatsapp/bot-session.entity';
import type { ConsultationLog } from '../whatsapp/consultation-log.entity';
import type { WhatsappProvider } from '../whatsapp/providers/whatsapp.provider';
import { MessageProcessor } from './message.processor';

const SENDER_PHONE: string = '55119998887766';
const OTHER_PHONE: string = '55217777555511';
const VALID_CPF: string = '52998224725';

interface SentMessage {
  phone: string;
  text: string;
}

interface Harness {
  sent: SentMessage[];
  logs: ConsultationLog[];
  session: BotSession;
  processor: MessageProcessor;
}

interface HarnessOptions {
  client: Client | null;
  step?: 'IDLE' | 'WAITING_AMOUNT';
}

function buildClient(phone: string | undefined): Client {
  return Client.create({
    category: 'EMPLOYEE',
    personType: 'PF',
    documentNumber: VALID_CPF,
    name: 'Maria da Silva',
    phone,
  });
}

function buildHarness(options: HarnessOptions): Harness {
  const sent: SentMessage[] = [];
  const logs: ConsultationLog[] = [];
  const session: BotSession = BotSession.create({ phone: SENDER_PHONE });

  if (options.step === 'WAITING_AMOUNT') {
    session.setCurrentStep('WAITING_AMOUNT');
    session.setDocumentNumber(VALID_CPF);
  }

  const sessionRepo: EntityRepository<BotSession> = {
    findOne: async () => session,
  } as unknown as EntityRepository<BotSession>;

  const consultationLogRepo: EntityRepository<ConsultationLog> = {
    persist: (log: ConsultationLog) => {
      logs.push(log);
      return { flush: async () => {} };
    },
  } as unknown as EntityRepository<ConsultationLog>;

  const clientRepo: EntityRepository<Client> = {
    findOne: async () => options.client,
  } as unknown as EntityRepository<Client>;

  const productRepo: EntityRepository<Product> = {
    findOne: async () => null,
  } as unknown as EntityRepository<Product>;

  const em: EntityManager = {
    persist: () => ({ flush: async () => {} }),
    remove: () => ({ flush: async () => {} }),
    findOne: async () => null,
  } as unknown as EntityManager;

  const whatsappProvider: WhatsappProvider = {
    sendMessage: async (phone: string, text: string) => {
      sent.push({ phone, text });
    },
  } as unknown as WhatsappProvider;

  const processor: MessageProcessor = new MessageProcessor(
    sessionRepo,
    consultationLogRepo,
    clientRepo,
    productRepo,
    em,
    whatsappProvider,
  );

  return { sent, logs, session, processor };
}

function buildJob(message: string): Job<{ phone: string; message: string; externalId?: string }> {
  return { data: { phone: SENDER_PHONE, message } } as unknown as Job<{
    phone: string;
    message: string;
    externalId?: string;
  }>;
}

describe('MessageProcessor ownership check', () => {
  it('denies a third-party CPF lookup with the generic message and logs DENIED', async () => {
    const harness: Harness = buildHarness({ client: buildClient(OTHER_PHONE) });

    await harness.processor.process(buildJob(VALID_CPF));

    expect(harness.sent.length).toBe(1);
    expect(harness.sent[0]?.text).toBe(DOCUMENT_NOT_FOUND_MESSAGE);
    expect(harness.sent[0]?.text).not.toContain('Maria da Silva');
    expect(harness.logs.length).toBe(1);
    expect(harness.logs[0]?.outcome).toBe('DENIED');
    expect(harness.logs[0]?.documentNumber).toBe(VALID_CPF);
    expect(harness.session.currentStep).toBe('IDLE');
  });

  it('grants the flow when the sender phone matches the client phone', async () => {
    const harness: Harness = buildHarness({ client: buildClient('(11) 99888-7766') });

    await harness.processor.process(buildJob(VALID_CPF));

    expect(harness.sent.length).toBe(1);
    expect(harness.sent[0]?.text).toContain('Maria da Silva');
    expect(harness.sent[0]?.text).toContain('R$ 10.000,00');
    expect(harness.logs.length).toBe(1);
    expect(harness.logs[0]?.outcome).toBe('GRANTED');
    expect(harness.session.currentStep).toBe('WAITING_AMOUNT');
  });

  it('fails closed when the client has no registered phone', async () => {
    const harness: Harness = buildHarness({ client: buildClient(undefined) });

    await harness.processor.process(buildJob(VALID_CPF));

    expect(harness.sent[0]?.text).toBe(DOCUMENT_NOT_FOUND_MESSAGE);
    expect(harness.logs[0]?.outcome).toBe('DENIED');
  });

  it('returns a message identical to the not-found case for unauthorized lookups', async () => {
    const denied: Harness = buildHarness({ client: buildClient(OTHER_PHONE) });
    const notFound: Harness = buildHarness({ client: null });

    await denied.processor.process(buildJob(VALID_CPF));
    await notFound.processor.process(buildJob(VALID_CPF));

    expect(denied.sent[0]?.text).toBe(notFound.sent[0]?.text);
    expect(notFound.logs[0]?.outcome).toBe('NOT_FOUND');
  });

  it('logs INVALID for a malformed document', async () => {
    const harness: Harness = buildHarness({ client: buildClient(OTHER_PHONE) });

    await harness.processor.process(buildJob('123'));

    expect(harness.sent[0]?.text).toContain('documento enviado é inválido');
    expect(harness.logs[0]?.outcome).toBe('INVALID');
    expect(harness.logs[0]?.documentNumber).toBeUndefined();
  });

  it('re-verifies ownership on the amount step and resets the session on mismatch', async () => {
    const harness: Harness = buildHarness({
      client: buildClient(OTHER_PHONE),
      step: 'WAITING_AMOUNT',
    });

    await harness.processor.process(buildJob('2500'));

    expect(harness.sent[0]?.text).toBe(DOCUMENT_NOT_FOUND_MESSAGE);
    expect(harness.logs[0]?.outcome).toBe('DENIED');
    expect(harness.session.currentStep).toBe('IDLE');
  });
});
