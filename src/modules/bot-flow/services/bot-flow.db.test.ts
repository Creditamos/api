/**
 * Conversas completas do bot contra um Postgres de verdade.
 *
 * Só roda com BOT_FLOW_TEST_DB apontando para um banco descartável já migrado
 * e com os seeds (o `bun test` comum pula este arquivo). Exemplo:
 *
 *   BOT_FLOW_TEST_DB=creditamos_bottest DB_USER=bottest DB_PASSWORD=bottest \
 *     bun test src/modules/bot-flow/services/bot-flow.db.test.ts
 *
 * Cada teste cria os próprios cadastros, com telefones e documentos únicos, e
 * apaga tudo no fim. Nenhuma mensagem sai de verdade: o WhatsApp é um falso.
 */
import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import { MikroORM } from '@mikro-orm/postgresql';
import mikroOrmConfig from '../../../mikro-orm.config';
import { Client } from '../../clients/entities/client.entity';
import { ClientClass } from '../../clients/entities/client-class.entity';
import { Operator } from '../../operators/entities/operator.entity';
import { Supplier } from '../../suppliers/supplier.entity';
import type { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import { BotSession } from '../entities/bot-session.entity';
import { BotFlowService } from './bot-flow.service';

const DB: string | undefined = process.env.BOT_FLOW_TEST_DB;
const suite = DB ? describe : describe.skip;

async function loadEntities(): Promise<unknown[]> {
  const root: string = new URL('../../../', import.meta.url).pathname;
  const entities: unknown[] = [];
  for await (const file of new Bun.Glob('**/*.entity.ts').scan(root)) {
    const mod: Record<string, unknown> = await import(`${root}${file}`);
    for (const value of Object.values(mod)) {
      if (typeof value === 'function' && /^class /.test(String(value))) entities.push(value);
    }
  }
  return entities;
}

/** CPF válido a partir de 9 dígitos. */
function cpf(base: string): string {
  const digits: number[] = base.split('').map(Number);
  for (const size of [9, 10]) {
    const sum: number = digits.slice(0, size).reduce((acc, d, i) => acc + d * (size + 1 - i), 0);
    const rest: number = (sum * 10) % 11;
    digits.push(rest === 10 ? 0 : rest);
  }
  return digits.join('');
}

let seq: number = Math.floor(Math.random() * 1_000_000);
function unique(): string {
  seq += 1;
  return String(seq).padStart(7, '0');
}

export interface Harness {
  orm: MikroORM;
  sent: { phone: string; text: string }[];
  bot: BotFlowService;
  phones: string[];
  documents: string[];
}

export const harness = {} as Harness;

suite('bot flow (Postgres)', () => {
  beforeAll(async () => {
    harness.orm = await MikroORM.init({
      ...mikroOrmConfig,
      dbName: DB,
      debug: false,
      entities: (await loadEntities()) as never[],
    });
    harness.sent = [];
    harness.phones = [];
    harness.documents = [];
    const whatsapp = {
      sendMessage: async (phone: string, text: string) => {
        harness.sent.push({ phone, text });
      },
    } as unknown as WhatsappProvider;
    harness.bot = new BotFlowService(harness.orm.em.fork(), whatsapp);
  });

  beforeEach(() => {
    harness.sent.length = 0;
  });

  afterAll(async () => {
    const conn = harness.orm.em.getConnection();
    for (const doc of harness.documents) {
      await conn.execute(
        'DELETE FROM proposal_events WHERE proposal_id IN (SELECT p.id FROM credit_proposals p JOIN clients c ON c.id = p.client_id OR c.id = p.partner_id WHERE c.document_number = ?)',
        [doc],
      );
      await conn.execute(
        'DELETE FROM credit_proposals WHERE client_id IN (SELECT id FROM clients WHERE document_number = ?) OR partner_id IN (SELECT id FROM clients WHERE document_number = ?)',
        [doc, doc],
      );
    }
    for (const doc of harness.documents) {
      await conn.execute(
        'UPDATE clients SET master_agent_id = NULL WHERE master_agent_id IN (SELECT id FROM clients WHERE document_number = ?)',
        [doc],
      );
    }
    for (const doc of harness.documents) {
      await conn.execute('DELETE FROM clients WHERE document_number = ?', [doc]);
      await conn.execute('DELETE FROM operators WHERE cpf = ?', [doc]);
    }
    for (const phone of harness.phones) {
      await conn.execute('DELETE FROM bot_sessions WHERE phone = ?', [phone]);
      await conn.execute('DELETE FROM consultation_logs WHERE phone = ?', [phone]);
    }
    await harness.orm.close();
  });

  /** Celular único com DDD 11, no formato que o WhatsApp entrega (55 + DDD + 9 + 8). */
  function newPhone(): string {
    const phone: string = `55119${unique().slice(-7)}1`;
    harness.phones.push(phone.slice(2));
    return phone;
  }

  async function createPartner(name: string, phone: string): Promise<Client> {
    const em = harness.orm.em.fork();
    const parceiro: ClientClass = await em.findOneOrFail(ClientClass, { code: '2' });
    const document: string = cpf(`9${unique().slice(-7)}1`);
    harness.documents.push(document);
    const partner: Client = Client.create({
      code: `T${unique()}`,
      personType: 'INDIVIDUAL',
      documentNumber: document,
      name,
      phone,
      class: parceiro,
    });
    await em.persist(partner).flush();
    return partner;
  }

  async function say(phone: string, text: string): Promise<string[]> {
    const before: number = harness.sent.length;
    await harness.bot.handleMessage(phone, text);
    return harness.sent.slice(before).map((message) => message.text);
  }

  async function step(phone: string): Promise<string | undefined> {
    const session: BotSession | null = await harness.orm.em
      .fork()
      .findOne(BotSession, { phone: phone.replace(/^55/, '') });
    return session?.currentStep;
  }

  describe('F11: partner recognized by phone', () => {
    it('greets the partner by first name and goes to the term', async () => {
      const phone: string = newPhone();
      await createPartner('Leonardo Teste da Silva', phone);

      const replies: string[] = await say(phone, 'oi');

      expect(replies[0]).toMatch(/^(Bom dia|Boa tarde|Boa noite), Leonardo, tudo bem\?$/);
      expect(replies.join('\n')).not.toContain('CPF');
      expect(await step(phone)).not.toBe('IDLE');
    });

    it('recognizes the partner when WhatsApp drops the leading 9', async () => {
      const phone: string = newPhone();
      await createPartner('Maria Sem Nove', phone);
      const withoutNine: string = `5511${phone.slice(5)}`;
      harness.phones.push(withoutNine.slice(2));

      const replies: string[] = await say(withoutNine, 'bom dia');

      expect(replies[0]).toContain('Maria, tudo bem?');
    });

    it('turns away an unknown number without asking for a document', async () => {
      const phone: string = newPhone();

      const replies: string[] = await say(phone, 'oi');

      expect(replies).toHaveLength(1);
      expect(replies[0]).toContain('Não encontramos este número');
      expect(replies[0]).not.toMatch(/CPF|CNPJ|e-?mail/i);
      expect(await step(phone)).toBe('IDLE');
    });

    it('does not let a client that is not a partner in', async () => {
      const phone: string = newPhone();
      const em = harness.orm.em.fork();
      const document: string = cpf(`8${unique().slice(-7)}2`);
      harness.documents.push(document);
      await em
        .persist(
          Client.create({
            code: `T${unique()}`,
            personType: 'INDIVIDUAL',
            documentNumber: document,
            name: 'Cliente Comum',
            phone,
          }),
        )
        .flush();

      const replies: string[] = await say(phone, 'oi');

      expect(replies[0]).toContain('Não encontramos este número');
    });

    it('sends a regional operator straight to the menu', async () => {
      const phone: string = newPhone();
      const em = harness.orm.em.fork();
      const supplier: Supplier = await em.findOneOrFail(Supplier, { isActive: true });
      const document: string = cpf(`7${unique().slice(-7)}3`);
      harness.documents.push(document);
      await em
        .persist(
          Operator.create({
            supplier,
            code: `T${unique()}`,
            fullName: 'Operadora Teste',
            cpf: document,
            phone,
          }),
        )
        .flush();

      const replies: string[] = await say(phone, 'oi');

      expect(replies[0]).toContain('Operadora Teste');
      expect(await step(phone)).toBe('OPERATOR_SELECT');
    });
  });
});
