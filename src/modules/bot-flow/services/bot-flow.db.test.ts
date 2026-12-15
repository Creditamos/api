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
import { Phone } from '../../../value-objects/phone.vo';
import { Client } from '../../clients/entities/client.entity';
import { ClientClass } from '../../clients/entities/client-class.entity';
import { ClientProductLine } from '../../clients/entities/client-product-line.entity';
import { ProductLinesService } from '../../clients/services/product-lines.service';
import { Operator } from '../../operators/entities/operator.entity';
import { ProductSubclass } from '../../products/entities/product-subclass.entity';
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

  /** Parceiro ativo; por padrão habilitado em CDC (1.1) e Refinanciamento (1.7). */
  async function createPartner(
    name: string,
    phone: string,
    lines: string[] = ['1.1', '1.7'],
  ): Promise<Client> {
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
    em.persist(partner);
    for (const code of lines) {
      const subclass: ProductSubclass = await em.findOneOrFail(ProductSubclass, { code });
      em.persist(ClientProductLine.create(partner, subclass));
    }
    await em.flush();
    return partner;
  }

  /** Passa pela saudação e pelo termo do parceiro, devolvendo as respostas depois do termo. */
  async function startIndication(phone: string): Promise<string[]> {
    await say(phone, 'oi');
    return say(phone, '1');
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

  describe('F23: only the product lines enabled for the partner', () => {
    it('lists the enabled lines and takes the chosen number', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Dois Produtos', phone);

      const replies: string[] = await startIndication(phone);

      expect(replies.at(-1)).toContain('1 - CDC: Financiamento');
      expect(replies.at(-1)).toContain('2 - Refinanciamento de veículo');
      expect(await step(phone)).toBe('AWAITING_PRODUCT');

      const invalid: string[] = await say(phone, '3');
      expect(invalid[0]).toContain('de 1 a 2');

      await say(phone, '2');
      expect(await step(phone)).toBe('AWAITING_PERSON_TYPE');
    });

    it('skips the menu when the partner has a single line', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Só Refin', phone, ['1.7']);

      const replies: string[] = await startIndication(phone);

      expect(replies.at(-1)).toContain('A indicação será de Refinanciamento de veículo.');
      expect(await step(phone)).toBe('AWAITING_PERSON_TYPE');
    });

    it('ends the indication when no line is enabled', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Sem Produto', phone, []);

      const replies: string[] = await startIndication(phone);

      expect(replies.at(-1)).toContain('não está habilitado para indicar nenhum produto');
      expect(await step(phone)).toBe('IDLE');
    });

    it('saves the lines chosen in the panel, replacing the old ones', async () => {
      const phone: string = newPhone();
      const partner: Client = await createPartner('Parceiro Painel', phone, ['1.1']);
      const em = harness.orm.em.fork();
      const refin: ProductSubclass = await em.findOneOrFail(ProductSubclass, { code: '1.7' });
      const service: ProductLinesService = new ProductLinesService(harness.orm.em.fork());

      const saved = await service.replace(partner.id, [refin.id]);

      expect(saved.map((line) => line.code)).toEqual(['1.7']);
      await expect(
        service.replace(partner.id, ['00000000-0000-7000-8000-000000000000']),
      ).rejects.toThrow('Linha de produto inexistente ou inativa');
      expect((await service.list(partner.id)).map((line) => line.code)).toEqual(['1.7']);
    });

    it('ignores lines the bot does not handle yet', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Consignado', phone, ['1.3']);

      const replies: string[] = await startIndication(phone);

      expect(replies.at(-1)).toContain('não está habilitado');
    });
  });

  describe('F12: individual track with the birth date', () => {
    it('asks the birth date after the CPF and saves it on the client', async () => {
      const phone: string = newPhone();
      const clientPhone: string = newPhone();
      await createPartner('Leonardo Parceiro', phone);
      const clientCpf: string = cpf(`6${unique().slice(-7)}4`);
      harness.documents.push(clientCpf);

      await startIndication(phone);
      await say(phone, '1'); // CDC
      await say(phone, '1'); // Pessoa Física
      await say(phone, 'Maria Indicada Souza');
      const afterCpf: string[] = await say(phone, clientCpf);
      expect(afterCpf[0]).toBe('Digite a data de nascimento do cliente (dd/mm/aaaa).');

      expect((await say(phone, '31/02/1980'))[0]).toContain('Data inválida');
      expect((await say(phone, '01/01/2015'))[0]).toContain('18 anos ou mais');
      expect(await step(phone)).toBe('AWAITING_BIRTH_DATE');

      const afterDate: string[] = await say(phone, '05/03/1980');
      expect(afterDate[0]).toContain('telefone');

      await say(phone, clientPhone);
      await say(phone, 'maria@example.com');
      await say(phone, '1'); // caminhão
      await say(phone, 'BRA2E19');
      await say(phone, '150000');
      const done: string[] = await say(phone, '30000');

      expect(done[0]).toContain('Obrigado pela indicação');
      const link = harness.sent.find((message) => Phone.matches(message.phone, clientPhone));
      expect(link?.text).toContain('Leonardo Parceiro, seu parceiro aqui da Creditamos');

      const rows: { birth_date: string }[] = await harness.orm.em
        .getConnection()
        .execute(
          "SELECT to_char(birth_date, 'YYYY-MM-DD') AS birth_date FROM clients WHERE document_number = ?",
          [clientCpf],
        );
      expect(rows[0]?.birth_date).toBe('1980-03-05');
    });
  });
});
