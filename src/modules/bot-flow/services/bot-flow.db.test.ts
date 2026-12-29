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
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MikroORM } from '@mikro-orm/postgresql';
import { settleAfterResponse } from '../../../common/utils/after-response';
import mikroOrmConfig from '../../../mikro-orm.config';
import { Phone } from '../../../value-objects/phone.vo';
import { BankRoutingService } from '../../bank-routing/bank-routing.service';
import { Client } from '../../clients/entities/client.entity';
import { ClientClass } from '../../clients/entities/client-class.entity';
import { ClientProductLine } from '../../clients/entities/client-product-line.entity';
import { IndicationRelease } from '../../clients/entities/indication-release.entity';
import { IndicationReleasesService } from '../../clients/services/indication-releases.service';
import { PartnersService } from '../../clients/services/partners.service';
import { ProductLinesService } from '../../clients/services/product-lines.service';
import { Operator } from '../../operators/entities/operator.entity';
import { OperatorRoutingService } from '../../operators/services/operator-routing.service';
import { Product } from '../../products/entities/product.entity';
import { ProductSubclass } from '../../products/entities/product-subclass.entity';
import { CreditProposal } from '../../proposals/entities/credit-proposal.entity';
import { ProposalEvent } from '../../proposals/entities/proposal-event.entity';
import { EvidenceService } from '../../proposals/services/evidence.service';
import { PartnerAcceptanceService } from '../../proposals/services/partner-acceptance.service';
import { ProposalsService } from '../../proposals/services/proposals.service';
import { StorageService } from '../../storage/storage.service';
import { CompanySupplier } from '../../suppliers/entities/company-supplier.entity';
import { Supplier } from '../../suppliers/supplier.entity';
import type { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import { BotSession } from '../entities/bot-session.entity';
import { PartnerTermAcceptance } from '../entities/partner-term-acceptance.entity';
import { BotFlowService } from './bot-flow.service';
import type { CnpjLookupResult, CnpjLookupService } from './cnpj-lookup.service';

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
  partnerTerms: PartnerAcceptanceService;
  /** Assinaturas salvas pelo armazenamento falso. */
  signatures: string[];
  phones: string[];
  documents: string[];
  /** Resposta da Receita falsa por CNPJ (padrão: fora do ar). */
  receita: Map<string, CnpjLookupResult>;
}

export const harness = {} as Harness;
/** F46: tudo o que o bot mandou no arquivo inteiro (harness.sent é zerado em cada teste). */
const everySent: string[] = [];
const uploads: string = mkdtempSync(join(tmpdir(), 'bot-uploads-'));
/** F52: começo de um JPEG e de um PDF; o tipo é reconhecido pelo conteúdo. */
const PHOTO: Buffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PDF: Buffer = Buffer.from('%PDF-1.4 documento');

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
        everySent.push(text);
      },
      downloadMedia: async (raw: Record<string, unknown>) => {
        if (!raw.bytes) throw new Error('fora do ar');
        return { buffer: raw.bytes as Buffer };
      },
    } as unknown as WhatsappProvider;
    harness.receita = new Map();
    const cnpjLookup = {
      lookup: async (cnpj: string): Promise<CnpjLookupResult> =>
        harness.receita.get(cnpj) ?? { status: 'unavailable' },
    } as unknown as CnpjLookupService;
    // Armazenamento de verdade, numa pasta temporária.
    process.env.STORAGE_LOCAL_DIR = uploads;
    const files = new StorageService();
    harness.bot = new BotFlowService(
      harness.orm.em.fork(),
      whatsapp,
      cnpjLookup,
      new BankRoutingService(new OperatorRoutingService()),
      files,
    );
    harness.signatures = [];
    const storage = {
      saveSignature: async (_png: Buffer, clientId: string) => {
        const key = `signatures/${clientId}-${harness.signatures.length}.png`;
        harness.signatures.push(key);
        return { key };
      },
      readSignature: async () => new Uint8Array([137, 80, 78, 71]),
    } as unknown as StorageService;
    harness.partnerTerms = new PartnerAcceptanceService(
      harness.orm.em.fork(),
      storage,
      harness.bot,
    );
  });

  beforeEach(() => {
    harness.sent.length = 0;
  });

  afterAll(async () => {
    rmSync(uploads, { recursive: true, force: true });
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
        'DELETE FROM partner_term_acceptances WHERE partner_id IN (SELECT id FROM clients WHERE document_number = ?)',
        [doc],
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
      await conn.execute('DELETE FROM bot_messages WHERE phone = ?', [phone]);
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
  /** PNG 1x1, como a página manda a assinatura desenhada. */
  const SIGNATURE: string =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

  /** Termo do parceiro que o bot acabou de mandar para este telefone. */
  async function pendingTerm(phone: string): Promise<PartnerTermAcceptance> {
    return harness.orm.em
      .fork()
      .findOneOrFail(
        PartnerTermAcceptance,
        { phone: phone.replace(/^55/, '') },
        { orderBy: { createdAt: 'DESC' }, populate: ['partner'] },
      );
  }

  /** O parceiro decide na página; devolve o que o bot mandou depois. */
  async function signTerm(
    phone: string,
    decision: 'approve' | 'reject' = 'approve',
    signature: { signature?: string; useSavedSignature?: boolean } = { signature: SIGNATURE },
  ): Promise<{ outcome: string; replies: string[] }> {
    const term: PartnerTermAcceptance = await pendingTerm(phone);
    const before: number = harness.sent.length;
    const result = await harness.partnerTerms.decide(
      term.token,
      decision,
      { ...signature, termVersion: 'parceiro-teste' },
      { ip: '203.0.113.7', userAgent: 'teste' },
    );
    await settleAfterResponse();
    return { outcome: result.outcome, replies: harness.sent.slice(before).map((m) => m.text) };
  }

  /** Saudação e termo do parceiro assinado; devolve as respostas depois da assinatura. */
  async function startIndication(phone: string): Promise<string[]> {
    await say(phone, 'oi');
    return (await signTerm(phone)).replies;
  }

  /** F52: quitado e o documento do veículo; termina no resumo. */
  async function refinancingVehicle(phone: string): Promise<string[]> {
    await say(phone, '1');
    return sendFile(phone, PHOTO);
  }

  async function say(phone: string, text: string): Promise<string[]> {
    const before: number = harness.sent.length;
    await harness.bot.handleMessage(phone, text);
    return harness.sent.slice(before).map((message) => message.text);
  }

  /** F52: o parceiro manda uma foto ou um arquivo. Sem `bytes`, o download falha. */
  async function sendFile(phone: string, bytes?: Buffer, caption = ''): Promise<string[]> {
    const before: number = harness.sent.length;
    await harness.bot.handleMessage(phone, caption, { kind: 'image', raw: { bytes } });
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

    it('F60: sends Link 2 again to an approved contact that has not finished it', async () => {
      const phone: string = newPhone();
      const token: string = `f60-${unique()}`;
      const conn = harness.orm.em.getConnection();
      const [row]: { id: string }[] = await conn.execute(
        `INSERT INTO leads (kind, status, name, phone, fields, documents, registration_token, registration_approval)
         VALUES ('PARTNER', 'IN_PROGRESS', 'Maria Link Um', ?, '[]', '[]', ?, '{}') RETURNING id`,
        [phone, token],
      );
      try {
        const replies: string[] = await say(phone, 'oi');

        expect(replies).toHaveLength(1);
        expect(replies[0]).toContain('ainda falta terminar');
        expect(replies[0]).toContain(`/cadastro/${token}`);
        expect(await step(phone)).toBe('IDLE');
      } finally {
        await conn.execute('DELETE FROM leads WHERE id = ?', [row?.id]);
      }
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

      expect(replies.at(-1)).toContain('1 - Financiamento (CDC)');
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
      // O bot escolheu sozinho: sem "Ah, ótimo!".
      expect(replies.at(-1)).not.toContain('Ah, ótimo!');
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

      // D20/F50: o "X" é explicado uma vez, no começo da indicação.
      expect((await startIndication(phone)).join('\n')).toContain(
        'Se quiser cancelar a indicação, é só digitar X a qualquer momento.',
      );
      await say(phone, '1'); // CDC
      await say(phone, '1'); // Pessoa Física
      // F43: nome inválido diz o erro.
      expect((await say(phone, '-'))[0]).toContain('Nome inválido');
      await say(phone, 'Maria Indicada Souza');
      const afterCpf: string[] = await say(phone, clientCpf);
      expect(afterCpf[0]).toBe('Digite a data de nascimento do cliente (dd/mm/aaaa).');

      expect((await say(phone, '31/02/1980'))[0]).toContain('Data inválida');
      expect((await say(phone, '01/01/2015'))[0]).toContain('18 anos ou mais');
      expect(await step(phone)).toBe('AWAITING_BIRTH_DATE');

      const afterDate: string[] = await say(phone, '05/03/1980');
      expect(afterDate[0]).toContain('telefone');

      // F42: letra no meio, número curto ou fixo são recusados.
      expect((await say(phone, '1198q670324'))[0]).toContain('Telefone inválido');
      expect((await say(phone, '1133334444'))[0]).toContain('Telefone inválido');
      expect(await step(phone)).toBe('AWAITING_RESPONSIBLE_PHONE');

      await say(phone, clientPhone);
      expect((await say(phone, 'maria@'))[0]).toContain('E-mail inválido');
      await say(phone, 'maria@example.com');
      expect((await say(phone, 'Barco'))[0]).toContain('tipo do bem, de 1 a 5');
      await say(phone, '1'); // caminhão
      await say(phone, 'BRA2E19');
      await say(phone, 'Volvo FH 540');
      await say(phone, '2020');
      expect((await say(phone, '0,00'))[0]).toContain('maior que zero');
      await say(phone, '150000');
      // D20: entrada igual ao valor do bem não deixa nada para financiar.
      expect((await say(phone, '150000'))[0]).toContain(
        'A entrada precisa ser menor que o valor do bem',
      );
      expect((await say(phone, '30000'))[0]).toContain('banco da conta corrente do cliente');
      expect((await say(phone, 'Itaú'))[0]).toContain('Código do banco inválido');
      expect((await say(phone, '341'))[0]).toContain('agência');
      expect((await say(phone, '12'))[0]).toContain('conta corrente com o dígito');
      expect((await say(phone, '7'))[0]).toContain('Conta inválida');
      // F43: resumo e confirmação antes de enviar.
      const summary: string[] = await say(phone, '12345-6');
      expect(summary[0]).toContain('Confira os dados antes de enviar a indicação');
      expect(summary[0]).toContain('Cliente: Maria Indicada Souza');
      expect(summary[0]).toContain('Marca e modelo: Volvo FH 540');
      expect(summary[0]).toContain('Ano de fabricação: 2020');
      expect(summary[0]).toContain('X - Cancelar');
      expect(summary[0]).not.toContain('0 - Cancelar');
      expect(summary[0]).toContain('Conta corrente: banco 341, agência 12, conta 12345-6');
      expect(await step(phone)).toBe('CONFIRMATION');
      expect((await say(phone, '9'))[0]).toContain('Não entendi');
      const done: string[] = await say(phone, '1');

      expect(done[0]).toContain('Obrigado pela indicação');
      const link = harness.sent.find((message) => Phone.matches(message.phone, clientPhone));
      expect(link?.text).toContain('Leonardo Parceiro, seu parceiro aqui da Creditamos');

      const rows: Record<string, string>[] = await harness.orm.em
        .getConnection()
        .execute(
          "SELECT to_char(birth_date, 'YYYY-MM-DD') AS birth_date, bank_code, agency, account, account_digit, account_type FROM clients WHERE document_number = ?",
          [clientCpf],
        );
      expect(rows[0]?.birth_date).toBe('1980-03-05');
      // F13: conta corrente gravada no cadastro do cliente.
      expect(rows[0]).toMatchObject({
        bank_code: '341',
        agency: '12',
        account: '12345',
        account_digit: '6',
        account_type: 'CHECKING',
      });
    });
  });

  describe('F43: summary, correction and early duplicate check', () => {
    it('warns right after the CPF when the client is already registered', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Duplicidade', phone);
      const existing: Client = await createPartner('Cliente Já Cadastrado', newPhone());

      await startIndication(phone);
      await say(phone, '1'); // CDC
      await say(phone, '1'); // Pessoa Física
      await say(phone, 'Cliente Já Cadastrado');
      const replies: string[] = await say(phone, existing.documentNumber);

      expect(replies[0]).toContain('já tem cadastro ativo na Creditamos');
      expect(replies[0]).toContain('Digite outro CPF');
      expect(await step(phone)).toBe('AWAITING_RESPONSIBLE_CPF');
    });

    // F51: com o número do atendimento configurado, "2" manda o pedido para ele.
    it('F51: "2" after a duplicate CPF sends the request to the support number', async () => {
      const supportPhone: string = '5511999990051';
      const previous: string | undefined = process.env.BOT_SUPPORT_PHONE;
      process.env.BOT_SUPPORT_PHONE = supportPhone;
      try {
        const phone: string = newPhone();
        await createPartner('Parceiro Atendimento', phone);
        const existing: Client = await createPartner('Cliente Já Cadastrado', newPhone());

        await startIndication(phone);
        await say(phone, '1'); // CDC
        await say(phone, '1'); // Pessoa Física
        await say(phone, 'Cliente Já Cadastrado');
        const warning: string = (await say(phone, existing.documentNumber))[0] ?? '';
        expect(warning).toContain('já tem cadastro ativo na Creditamos');
        expect(warning).toContain('Digite outro CPF ou 2 para falar com nosso atendimento.');

        const before: number = harness.sent.length;
        await harness.bot.handleMessage(phone, '2');
        const sent = harness.sent.slice(before);
        const toSupport = sent.find((message) => message.phone.endsWith('999990051'));
        expect(toSupport?.text).toContain('Pedido de atendimento pelo bot');
        expect(toSupport?.text).toContain('Parceiro: Parceiro Atendimento');
        expect(toSupport?.text).toContain('Produto: Financiamento (CDC)');
        expect(toSupport?.text).toContain('CPF indicado:');
        const toPartner = sent.find((message) => !message.phone.endsWith('999990051'));
        expect(toPartner?.text).toContain('Avisamos nosso atendimento');
        expect(await step(phone)).toBe('IDLE');
      } finally {
        if (previous === undefined) delete process.env.BOT_SUPPORT_PHONE;
        else process.env.BOT_SUPPORT_PHONE = previous;
      }
    });

    it('F51: without a duplicate, "2" on the CPF step is just an invalid CPF', async () => {
      const previous: string | undefined = process.env.BOT_SUPPORT_PHONE;
      process.env.BOT_SUPPORT_PHONE = '5511999990051';
      try {
        const phone: string = newPhone();
        await createPartner('Parceiro Sem Duplicidade', phone);
        await startIndication(phone);
        await say(phone, '1'); // CDC
        await say(phone, '1'); // Pessoa Física
        await say(phone, 'Cliente Novo Silva');
        const replies: string[] = await say(phone, '2');
        expect(replies.join('\n')).not.toContain('Avisamos nosso atendimento');
        expect(await step(phone)).toBe('AWAITING_RESPONSIBLE_CPF');
      } finally {
        if (previous === undefined) delete process.env.BOT_SUPPORT_PHONE;
        else process.env.BOT_SUPPORT_PHONE = previous;
      }
    });

    it('"2" on the summary goes back to the client data, keeping product and term', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Corrige', phone);
      const clientCpf: string = cpf(`7${unique().slice(-7)}3`);
      harness.documents.push(clientCpf);

      await startIndication(phone);
      await say(phone, '1'); // CDC
      await say(phone, '1'); // Pessoa Física
      await say(phone, 'Nome Errado Silva');
      await say(phone, clientCpf);
      await say(phone, '05/03/1980');
      await say(phone, newPhone());
      await say(phone, 'errado@example.com');
      await say(phone, '2'); // carro
      await say(phone, 'BRA2E19');
      await say(phone, 'Volvo FH 540');
      await say(phone, '2020');
      await say(phone, '50000');
      // D20: sem entrada.
      expect((await say(phone, 'SEM ENTRADA'))[0]).toContain('banco da conta corrente');
      await say(phone, '341');
      await say(phone, '1234');
      const summary: string = (await say(phone, '12345-6'))[0] ?? '';
      expect(summary).toContain('Nome Errado Silva');
      expect(summary).toContain('Entrada: sem entrada');

      // F49: "2" mostra o que corrigir; o último item refaz tudo.
      const menu: string = (await say(phone, '2'))[0] ?? '';
      expect(menu).toContain('O que você quer corrigir?');
      expect(menu).toContain('1 - Nome do cliente');
      expect(menu).toContain('7 - Valor do bem e entrada');
      expect(menu).toContain('9 - Refazer tudo');
      expect((await say(phone, '12'))[0]).toContain('de 1 a 9');

      // Só o e-mail: uma pergunta e volta ao resumo, com o resto igual.
      expect((await say(phone, '5'))[0]).toBe('Digite o e-mail do cliente.');
      expect((await say(phone, 'certo@'))[0]).toContain('E-mail inválido');
      const afterEmail: string = (await say(phone, 'certo@example.com'))[0] ?? '';
      expect(afterEmail).toContain('Confira os dados antes de enviar');
      expect(afterEmail).toContain('E-mail: certo@example.com');
      expect(afterEmail).toContain('Nome Errado Silva');
      expect(await step(phone)).toBe('CONFIRMATION');

      // Valores: valor do bem e entrada, depois resumo (sem perguntar a conta de novo).
      await say(phone, '2');
      expect((await say(phone, '7'))[0]).toBe('Digite o valor total do bem.');
      await say(phone, '80000');
      const afterValues: string = (await say(phone, '20000'))[0] ?? '';
      expect(afterValues).toContain('Valor do bem: R$ 80.000,00');
      expect(afterValues).toContain('Entrada: R$ 20.000,00');
      expect(afterValues).toContain('Conta corrente: banco 341');

      // Refazer tudo: volta ao tipo de cliente, com o mesmo produto e o mesmo termo.
      await say(phone, '2');
      const correction: string[] = await say(phone, '9');
      expect(correction[0]).toContain('vamos refazer os dados do cliente');
      expect(await step(phone)).toBe('AWAITING_PERSON_TYPE');
      expect((await say(phone, '1'))[0]).toContain('nome completo do cliente');
      expect((await pendingTerm(phone)).status).toBe('ACCEPTED');
    });
  });

  describe('F28: corporate track', () => {
    /** CNPJ válido a partir de 12 dígitos. */
    function cnpj(base: string): string {
      const digits: number[] = base.split('').map(Number);
      for (const weights of [
        [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
        [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
      ]) {
        const sum: number = weights.reduce((acc, w, i) => acc + w * digits[i], 0);
        const rest: number = sum % 11;
        digits.push(rest < 2 ? 0 : 11 - rest);
      }
      return digits.join('');
    }

    async function toCnpjStep(phone: string): Promise<void> {
      await createPartner('Parceira PJ', phone);
      await startIndication(phone);
      await say(phone, '1'); // CDC
      const replies: string[] = await say(phone, '2'); // Pessoa Jurídica
      expect(replies[0]).toBe('Digite o CNPJ da empresa.');
    }

    async function finishCorporate(phone: string, clientPhone: string): Promise<void> {
      expect((await say(phone, 'João Sócio da Silva'))[0]).toBe(
        'Digite o CPF do sócio ou administrador.',
      );
      expect((await say(phone, cpf(`5${unique().slice(-7)}5`)))[0]).toBe(
        'Digite a data de nascimento do sócio ou administrador (dd/mm/aaaa).',
      );
      expect((await say(phone, '99/99/1990'))[0]).toContain('Data inválida');
      expect((await say(phone, '10/10/1975'))[0]).toContain('sócio ou administrador, com DDD');
      await say(phone, clientPhone);
      await say(phone, 'socio@example.com');
      await say(phone, '1');
      await say(phone, 'BRA2E19');
      await say(phone, 'Volvo FH 540');
      await say(phone, '2020');
      await say(phone, '200000');
      expect((await say(phone, '50000'))[0]).toContain('banco da conta corrente da empresa');
      await say(phone, '237');
      await say(phone, '0001-9');
      expect((await say(phone, '98765-x'))[0]).toContain('Confira os dados');
      expect((await say(phone, '1'))[0]).toContain('Obrigado pela indicação');
      // Na PJ o link vai ao sócio: fala com ele e cita a empresa.
      const link = harness.sent.find((m) => Phone.matches(m.phone, clientPhone))?.text ?? '';
      expect(link).toStartWith('Olá, João Sócio da Silva!');
      expect(link).toContain('para a empresa');
    }

    async function savedCompany(
      document: string,
    ): Promise<{ name: string; birth: string } | undefined> {
      const rows: { name: string; birth: string }[] = await harness.orm.em
        .getConnection()
        .execute(
          "SELECT c.name, to_char(p.responsible_birth_date, 'YYYY-MM-DD') AS birth FROM clients c JOIN credit_proposals p ON p.client_id = c.id WHERE c.document_number = ?",
          [document],
        );
      return rows[0];
    }

    it('shows the company name from the CNPJ and asks the partner to confirm', async () => {
      const phone: string = newPhone();
      const document: string = cnpj(`4${unique()}0001`);
      harness.documents.push(document);
      harness.receita.set(document, { status: 'found', name: 'TRANSPORTES TESTE LTDA' });
      await toCnpjStep(phone);

      const confirm: string[] = await say(phone, document);
      expect(confirm[0]).toContain('É a empresa TRANSPORTES TESTE LTDA?');
      expect(confirm[0]).not.toContain('Razão Social');

      expect((await say(phone, 'talvez'))[0]).toContain('Digite 1 se for essa empresa');
      expect((await say(phone, '1'))[0]).toContain('sócio ou administrador');

      await finishCorporate(phone, newPhone());
      expect(await savedCompany(document)).toEqual({
        name: 'TRANSPORTES TESTE LTDA',
        birth: '1975-10-10',
      });
    });

    it('F49: corrects only the company from the summary, keeping the partner data', async () => {
      const phone: string = newPhone();
      const first: string = cnpj(`5${unique()}0001`);
      const second: string = cnpj(`6${unique()}0001`);
      harness.documents.push(first, second);
      harness.receita.set(first, { status: 'found', name: 'PRIMEIRA EMPRESA LTDA' });
      harness.receita.set(second, { status: 'found', name: 'NOVA EMPRESA LTDA' });
      await toCnpjStep(phone);
      await say(phone, first);
      await say(phone, '1');
      await say(phone, 'João Sócio da Silva');
      await say(phone, cpf(`5${unique().slice(-7)}5`));
      await say(phone, '10/10/1975');
      await say(phone, newPhone());
      await say(phone, 'socio@example.com');
      await say(phone, '1');
      await say(phone, 'BRA2E19');
      await say(phone, 'Volvo FH 540');
      await say(phone, '2020');
      await say(phone, '200000');
      await say(phone, '50000');
      await say(phone, '237');
      await say(phone, '0001-9');
      expect((await say(phone, '98765-x'))[0]).toContain('Empresa: PRIMEIRA EMPRESA LTDA');

      const menu: string = (await say(phone, '2'))[0] ?? '';
      expect(menu).toContain('1 - Empresa (CNPJ)');
      expect(menu).toContain('2 - Nome do sócio');
      expect((await say(phone, '1'))[0]).toBe('Digite o CNPJ da empresa.');
      expect((await say(phone, second))[0]).toContain('É a empresa NOVA EMPRESA LTDA?');
      const summary: string = (await say(phone, '1'))[0] ?? '';
      expect(summary).toContain('Empresa: NOVA EMPRESA LTDA');
      expect(summary).toContain('Sócio ou administrador: João Sócio da Silva');
      expect((await say(phone, '1'))[0]).toContain('Obrigado pela indicação');
      expect((await savedCompany(second))?.name).toBe('NOVA EMPRESA LTDA');
    });

    it('asks the CNPJ again when the partner says it is not the company', async () => {
      const phone: string = newPhone();
      const document: string = cnpj(`3${unique()}0001`);
      harness.receita.set(document, { status: 'found', name: 'OUTRA EMPRESA LTDA' });
      await toCnpjStep(phone);
      await say(phone, document);

      const replies: string[] = await say(phone, '2');

      expect(replies[0]).toBe('Tudo bem. Digite o CNPJ da empresa.');
      expect(await step(phone)).toBe('AWAITING_CLIENT_CNPJ');
    });

    it('asks again when the CNPJ does not exist at Receita', async () => {
      const phone: string = newPhone();
      const document: string = cnpj(`2${unique()}0001`);
      harness.receita.set(document, { status: 'not-found' });
      await toCnpjStep(phone);

      const replies: string[] = await say(phone, document);

      expect(replies[0]).toContain('Não encontramos esse CNPJ na Receita Federal');
      expect(await step(phone)).toBe('AWAITING_CLIENT_CNPJ');
    });

    it('goes on without the name when Receita is down, leaving it to the operator', async () => {
      const phone: string = newPhone();
      const document: string = cnpj(`1${unique()}0001`);
      harness.documents.push(document);
      await toCnpjStep(phone);

      const replies: string[] = await say(phone, document);
      expect(replies[0]).toContain('Não consegui consultar a Receita Federal agora');
      expect(replies[0]).toContain('sócio ou administrador');

      await finishCorporate(phone, newPhone());
      const saved = await savedCompany(document);
      expect(saved?.name).toStartWith('Razão social a confirmar (CNPJ ');
    });
  });

  describe('F08: partner term signed on a page for each indication', () => {
    it('sends the term link after the greeting and waits for it', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Espera', phone);

      const replies: string[] = await say(phone, 'oi');
      const term: PartnerTermAcceptance = await pendingTerm(phone);

      expect(replies[1]).toContain(`/aceite-parceiro/${term.token}`);
      expect(term.status).toBe('PENDING');
      expect(await step(phone)).toBe('AWAITING_PARTNER_TERM');

      const reminder: string[] = await say(phone, '1');
      expect(reminder[0]).toContain('falta assinar o termo do parceiro');
      expect(reminder[0]).toContain(term.token);
      expect(await step(phone)).toBe('AWAITING_PARTNER_TERM');
    });

    it('first signature: saves it on the partner and the chat goes on', async () => {
      const phone: string = newPhone();
      const partner: Client = await createPartner('Parceiro Primeira', phone);
      await say(phone, 'oi');
      const summary = await harness.partnerTerms.getByToken((await pendingTerm(phone)).token);
      expect(summary?.hasSavedSignature).toBe(false);
      expect(summary?.partnerName).toBe('Parceiro Primeira');

      const { outcome, replies } = await signTerm(phone);

      expect(outcome).toBe('accepted');
      expect(replies[0]).toBe('Termo assinado, obrigado! Vamos à indicação.');
      expect(replies[1]).toContain('Qual será o produto?');
      expect(await step(phone)).toBe('AWAITING_PRODUCT');

      const term: PartnerTermAcceptance = await pendingTerm(phone);
      expect(term.status).toBe('ACCEPTED');
      expect(term.signatureSource).toBe('new');
      expect(term.ip).toBe('203.0.113.7');
      expect(term.termVersion).toBe('parceiro-teste');
      expect(term.decidedAt).toBeInstanceOf(Date);
      const saved: Client = await harness.orm.em.fork().findOneOrFail(Client, { id: partner.id });
      expect(saved.signatureKey).toBe(term.signatureKey);
    });

    it('next indication reuses the saved signature', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Reuso', phone);
      await startIndication(phone);
      await say(phone, 'x'); // F50: cancela esta indicação
      await say(phone, 'oi');
      const term: PartnerTermAcceptance = await pendingTerm(phone);

      // O termo assinado e não usado vale para a próxima indicação.
      expect(term.status).toBe('ACCEPTED');
      expect(await step(phone)).toBe('AWAITING_PRODUCT');

      // Já usado numa proposta, um novo termo é pedido e a assinatura salva serve.
      const conn = harness.orm.em.getConnection();
      const proposalId: { id: string }[] = await conn.execute(
        'SELECT id FROM credit_proposals LIMIT 1',
      );
      await conn.execute('UPDATE partner_term_acceptances SET proposal_id = ? WHERE id = ?', [
        proposalId[0].id,
        term.id,
      ]);
      await say(phone, 'X');
      await say(phone, 'oi');
      const next: PartnerTermAcceptance = await pendingTerm(phone);
      expect(next.id).not.toBe(term.id);
      expect((await harness.partnerTerms.getByToken(next.token))?.hasSavedSignature).toBe(true);

      const { outcome } = await signTerm(phone, 'approve', { useSavedSignature: true });

      expect(outcome).toBe('accepted');
      expect((await pendingTerm(phone)).signatureSource).toBe('saved');
      expect(await step(phone)).toBe('AWAITING_PRODUCT');
      await conn.execute('UPDATE partner_term_acceptances SET proposal_id = NULL WHERE id = ?', [
        term.id,
      ]);
    });

    it('refuses to accept without a signature', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Sem Assinatura', phone);
      await say(phone, 'oi');

      await expect(signTerm(phone, 'approve', {})).rejects.toThrow('Assine no campo de assinatura');

      expect((await pendingTerm(phone)).status).toBe('PENDING');
      expect(await step(phone)).toBe('AWAITING_PARTNER_TERM');
    });

    it('declining the term ends the indication', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Recusa', phone);
      await say(phone, 'oi');

      const { outcome, replies } = await signTerm(phone, 'reject');

      expect(outcome).toBe('rejected');
      expect(replies[0]).toContain(
        'Indicação encerrada, porque o termo do parceiro não foi aceito',
      );
      expect(await step(phone)).toBe('IDLE');
      expect((await signTerm(phone)).outcome).toBe('already-rejected');
    });

    it('an expired link cannot be signed', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Atrasado', phone);
      await say(phone, 'oi');
      const term: PartnerTermAcceptance = await pendingTerm(phone);
      await harness.orm.em
        .getConnection()
        .execute(
          "UPDATE partner_term_acceptances SET expires_at = now() - interval '1 minute' WHERE id = ?",
          [term.id],
        );

      expect((await harness.partnerTerms.getByToken(term.token))?.status).toBe('EXPIRED');
      expect((await signTerm(phone)).outcome).toBe('expired');

      // Ao mandar mensagem, o parceiro recebe um link novo.
      const replies: string[] = await say(phone, 'oi');
      expect(replies[0]).toContain('/aceite-parceiro/');
      expect((await pendingTerm(phone)).id).not.toBe(term.id);
    });

    it('the proposal keeps the signed term as proof', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Prova', phone, ['1.7']);
      const clientCpf: string = cpf(`3${unique().slice(-7)}6`);
      harness.documents.push(clientCpf);

      await startIndication(phone);
      await say(phone, '1');
      await say(phone, 'José Indicado');
      await say(phone, clientCpf);
      await say(phone, '01/01/1970');
      await say(phone, newPhone());
      await say(phone, 'jose@example.com');
      await say(phone, '1');
      expect((await refinancingVehicle(phone))[0]).toContain('Confira os dados');
      expect((await say(phone, '1'))[0]).toContain('Obrigado pela indicação');

      const term: PartnerTermAcceptance = await pendingTerm(phone);
      const rows: { id: string; partner_accepted_at: Date; events: string }[] = await harness.orm.em
        .getConnection()
        .execute(
          "SELECT p.id, p.partner_accepted_at, (SELECT string_agg(type, ',') FROM proposal_events e WHERE e.proposal_id = p.id) AS events FROM credit_proposals p JOIN clients c ON c.id = p.client_id WHERE c.document_number = ?",
          [clientCpf],
        );
      expect(rows[0]?.id).toBe(term.proposal?.id as string);
      expect(new Date(rows[0].partner_accepted_at).getTime()).toBe(
        term.decidedAt?.getTime() as number,
      );
      expect(rows[0].events).toContain('PARTNER_TERM_ACCEPTED');
    });

    it('F09: keeps the whole conversation of the indication, tied to the proposal', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Conversa', phone, ['1.7']);
      const clientCpf: string = cpf(`3${unique().slice(-7)}7`);
      harness.documents.push(clientCpf);

      await startIndication(phone);
      await say(phone, '1');
      await say(phone, 'Ana Conversa');
      await say(phone, clientCpf);
      await say(phone, '01/01/1970');
      await say(phone, newPhone());
      await say(phone, 'ana@example.com');
      await say(phone, '1');
      await refinancingVehicle(phone);
      await say(phone, '1'); // confirma o resumo

      const term: PartnerTermAcceptance = await pendingTerm(phone);
      expect(term.proposal?.id).toBeTruthy();
      const messages: { direction: string; phone: string; text: string }[] = await harness.orm.em
        .getConnection()
        .execute(
          'SELECT direction, phone, text FROM bot_messages WHERE partner_term_id = ? ORDER BY created_at, id',
          [term.id],
        );
      const local: string = phone.slice(2);
      // Do "oi" até o "Obrigado pela indicação", na ordem, recebidas e enviadas.
      expect(messages[0]).toMatchObject({ direction: 'IN', phone: local, text: 'oi' });
      expect(messages.some((m) => m.direction === 'OUT' && m.text.includes('Parceiro'))).toBe(true);
      expect(messages.some((m) => m.direction === 'IN' && m.text === 'Ana Conversa')).toBe(true);
      expect(messages.at(-1)).toMatchObject({ direction: 'OUT' });
      expect(messages.at(-1)?.text).toContain('Obrigado pela indicação');
      expect(messages.filter((m) => m.direction === 'IN')).toHaveLength(11);
      // As mensagens depois da página do termo também entram.
      expect(messages.some((m) => m.direction === 'OUT' && /assin/i.test(m.text))).toBe(true);
      // F10: os comprovantes trazem o termo do parceiro com o texto aceito e a conversa.
      const em = harness.orm.em.fork();
      const proposals = new ProposalsService(
        em.getRepository(CreditProposal),
        em.getRepository(Client),
        em.getRepository(Product),
        em.getRepository(CompanySupplier),
        em.getRepository(Supplier),
        em.getRepository(Operator),
        em.getRepository(ProposalEvent),
        null as never,
        null as never,
        em,
        null as never,
        null as never,
      );
      const evidence = new EvidenceService(em, proposals, null as never);
      const proof = await evidence.gather(term.proposal?.id as string);
      expect(proof?.partner).toMatchObject({
        name: 'Parceiro Conversa',
        phone: term.phone,
        termVersion: 'parceiro-teste',
        hasSignature: true,
      });
      // Versão de teste, fora do registro: o painel avisa que o texto não está guardado.
      expect(proof?.partner?.term).toBeNull();
      expect(proof?.client).toMatchObject({ acceptedAt: null });
      expect(proof?.conversation[0]).toMatchObject({ direction: 'IN', text: 'oi', kind: 'bot' });
      expect(proof?.conversation.length).toBe(messages.length);
    });
  });
  describe('F14: refinancing track (paid-off vehicles only)', () => {
    /** Começa a indicação e escolhe o Refinanciamento até o tipo do bem (Pessoa Física). */
    async function toVehicle(phone: string, clientCpf: string): Promise<void> {
      const menu: string = (await startIndication(phone)).join('\n');
      const refi = /(\d+) - Refinanciamento/.exec(menu);
      if (refi) await say(phone, refi[1]);
      await say(phone, '1'); // Pessoa Física
      await say(phone, 'Rafael Refin');
      await say(phone, clientCpf);
      await say(phone, '05/03/1980');
      await say(phone, newPhone());
      await say(phone, 'rafael@example.com');
    }

    async function proposalOf(clientCpf: string): Promise<Record<string, unknown> | undefined> {
      const rows: Record<string, unknown>[] = await harness.orm.em
        .getConnection()
        .execute(
          'SELECT p.requested_amount, p.down_payment, p.vehicle_paid_off, p.vehicle_owner, p.vehicle_model, p.vehicle_year, p.vehicle_value, p.license_plate, p.vehicle_documents, p.id, c.bank_code FROM credit_proposals p JOIN clients c ON c.id = p.client_id WHERE c.document_number = ?',
          [clientCpf],
        );
      return rows[0];
    }

    it('F52: asks only paid-off and the vehicle document, photo or PDF', async () => {
      const phone: string = newPhone();
      const partner: Client = await createPartner('Parceiro Refin', phone, ['1.7']);
      const clientCpf: string = cpf(`4${unique().slice(-7)}1`);
      harness.documents.push(clientCpf);
      // Foto fora de hora continua ignorada.
      expect(await sendFile(phone, PHOTO)).toEqual([]);
      await toVehicle(phone, clientCpf);

      expect((await say(phone, '1'))[0]).toContain('está quitado');
      expect((await say(phone, 'talvez'))[0]).toContain(
        'Não entendi. Digite 1 se o veículo estiver quitado',
      );
      expect((await say(phone, '1'))[0]).toBe(
        'Agora envie uma foto ou o PDF do documento do veículo.',
      );
      expect((await say(phone, 'BRA2E19'))[0]).toContain('preciso do documento do veículo');
      expect((await sendFile(phone))[0]).toContain('Envie de novo');
      expect((await sendFile(phone, Buffer.from('texto')))[0]).toContain('uma foto ou um PDF');
      expect(await step(phone)).toBe('AWAITING_VEHICLE_DOCUMENT');

      const summary: string = (await sendFile(phone, PHOTO, 'segue'))[0] ?? '';
      expect(summary).toContain('Documento do veículo: 1 arquivo');
      expect(summary).toContain('X - Cancelar');
      expect(summary).not.toMatch(/Placa|Valor|Conta corrente|Marca/);
      // O verso chega com o resumo na tela.
      expect((await sendFile(phone, PDF))[0]).toContain('2 no total');

      const sent: string[] = await say(phone, '1');
      expect(sent[0]).toContain('Obrigado pela indicação');
      const link: string = sent.find((text) => text.includes('/aceite/')) ?? '';
      expect(link).toContain('Refinanciamento de veículo para você.');
      expect(link).not.toContain('R$');

      const saved = await proposalOf(clientCpf);
      expect(saved).toMatchObject({
        requested_amount: '0.00',
        vehicle_paid_off: true,
        vehicle_owner: null,
        vehicle_model: null,
        vehicle_value: null,
        license_plate: null,
        bank_code: null,
      });
      const documents = saved?.vehicle_documents as { key: string; mimeType: string }[];
      expect(documents.map((d) => d.mimeType)).toEqual(['image/jpeg', 'application/pdf']);
      for (const document of documents) {
        expect(document.key).toStartWith(`proposals/${saved?.id}/`);
        expect(existsSync(join(uploads, document.key))).toBe(true);
      }

      // F54: a ficha do parceiro mostra a conversa, com o registro do arquivo.
      const activity = await new PartnersService(harness.orm.em.fork()).botActivity(partner.id);
      expect(activity.messages.some((m) => m.text === '[Foto enviada] segue')).toBe(true);
      expect(activity.messages.at(-1)?.text).toContain('Obrigado pela indicação');
      expect(activity.phones).toEqual([]);
    });

    it('F52: a corrected document replaces the old one, and cancelling deletes the file', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Troca', phone, ['1.7']);
      const clientCpf: string = cpf(`4${unique().slice(-7)}5`);
      harness.documents.push(clientCpf);
      await toVehicle(phone, clientCpf);
      await say(phone, '1');
      await refinancingVehicle(phone);
      const files = async (): Promise<string[]> => {
        const session = await harness.orm.em.fork().findOneOrFail(BotSession, {
          phone: phone.slice(2),
        });
        const list = session.getTempDataKey<{ key: string }[]>('vehicleDocuments') ?? [];
        return list.map((document) => join(uploads, document.key));
      };
      const [first] = await files();
      expect(existsSync(first)).toBe(true);

      const menu: string = (await say(phone, '2'))[0] ?? '';
      const item = /(\d+) - Documento do veículo/.exec(menu);
      expect((await say(phone, item?.[1] ?? ''))[0]).toContain('foto ou o PDF');
      expect((await sendFile(phone, PDF))[0]).toContain('Documento do veículo: 1 arquivo');
      const [second] = await files();
      expect(existsSync(first)).toBe(false);
      expect(existsSync(second)).toBe(true);

      expect((await say(phone, 'X'))[0]).toContain('Indicação cancelada');
      expect(existsSync(second)).toBe(false);
    });

    it('F52: a conversation stopped on a removed question goes to the document', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Antigo', phone, ['1.7']);
      const clientCpf: string = cpf(`4${unique().slice(-7)}6`);
      harness.documents.push(clientCpf);
      await toVehicle(phone, clientCpf);
      const em = harness.orm.em.fork();
      const session = await em.findOneOrFail(BotSession, { phone: phone.slice(2) });
      session.setCurrentStep('AWAITING_VEHICLE_OWNER');
      await em.flush();
      expect((await say(phone, '1'))[0]).toContain('foto ou o PDF do documento');
    });

    it('F54: blocked documents and repeated phones show up for the manager', async () => {
      const phone: string = newPhone();
      const partner: Client = await createPartner('Parceiro Atenção', phone, ['1.7']);
      const existing: Client = await createPartner('Já Cadastrado', newPhone());
      const own: string = cpf(`4${unique().slice(-7)}7`);
      harness.documents.push(own);
      await startIndication(phone);
      await say(phone, '1');
      await say(phone, 'Cliente Repetido');
      await say(phone, existing.documentNumber);
      await say(phone, existing.documentNumber);
      await say(phone, own);
      await say(phone, '05/03/1980');
      await say(phone, phone); // o telefone do próprio parceiro
      await say(phone, 'x@example.com');
      await say(phone, '1');
      await refinancingVehicle(phone);
      await say(phone, '1');

      const activity = await new PartnersService(harness.orm.em.fork()).botActivity(partner.id);
      expect(activity.blocked).toHaveLength(1);
      expect(activity.blocked[0]).toMatchObject({
        document: existing.documentNumber,
        attempts: 2,
      });
      expect(activity.phones).toHaveLength(1);
      expect(activity.phones[0]).toMatchObject({ clients: ['Cliente Repetido'], ownPhone: true });
    });

    describe('F55: the manager releases a registered client', () => {
      const SUPPORT: string = '5511999990055';
      let previousSupport: string | undefined;
      let previousSite: string | undefined;

      beforeAll(() => {
        previousSupport = process.env.BOT_SUPPORT_PHONE;
        previousSite = process.env.SITE_URL;
        process.env.BOT_SUPPORT_PHONE = SUPPORT;
        process.env.SITE_URL = 'https://painel.example.com/';
      });

      afterAll(() => {
        if (previousSupport === undefined) delete process.env.BOT_SUPPORT_PHONE;
        else process.env.BOT_SUPPORT_PHONE = previousSupport;
        if (previousSite === undefined) delete process.env.SITE_URL;
        else process.env.SITE_URL = previousSite;
      });

      const releases = (fail = false): IndicationReleasesService =>
        new IndicationReleasesService(harness.orm.em.fork(), {
          sendMessage: async (phone: string, text: string) => {
            if (fail) return false;
            harness.sent.push({ phone, text });
            return true;
          },
        } as unknown as WhatsappProvider);

      /** Cliente já cadastrado, na rede de outro parceiro. */
      async function registered(data: Partial<Client> = {}): Promise<Client> {
        const agent: Client = await createPartner('Parceiro Antigo Dono', newPhone());
        const em = harness.orm.em.fork();
        const document: string = data.documentNumber ?? cpf(`5${unique().slice(-7)}1`);
        harness.documents.push(document);
        const client: Client = Client.create({
          code: `T${unique()}`,
          personType: data.personType ?? 'INDIVIDUAL',
          documentNumber: document,
          name: data.name ?? 'Cliente do Cadastro',
          phone: newPhone().slice(2),
          email: 'cadastro@example.com',
          birthDate: '1980-03-05',
          bankCode: '341',
          agency: '1234',
          account: '98765',
          accountDigit: '4',
        });
        Object.assign(client, data);
        client.masterAgent = em.getReference(Client, agent.id);
        em.persist(client);
        await em.flush();
        return client;
      }

      const reload = (id: string): Promise<Client> =>
        harness.orm.em.fork().findOneOrFail(Client, { id });

      async function toCpf(phone: string, document: string): Promise<string[]> {
        const menu: string = (await startIndication(phone)).join('\n');
        const cdc = /(\d+) - Financiamento \(CDC\)/.exec(menu);
        if (cdc) await say(phone, cdc[1]);
        await say(phone, '1'); // Pessoa Física
        await say(phone, 'Nome Digitado Silva');
        return say(phone, document);
      }

      it('warns the manager on every blocked attempt', async () => {
        const phone: string = newPhone();
        const partner: Client = await createPartner('Parceiro Bloqueado', phone);
        const client: Client = await registered();
        const notices = (): string[] =>
          harness.sent
            .filter((m) => m.phone === SUPPORT && m.text.startsWith('Indicação bloqueada'))
            .map((m) => m.text);

        await toCpf(phone, client.documentNumber);
        expect(notices()).toHaveLength(1);
        expect(notices()[0]).toContain('Parceiro: Parceiro Bloqueado');
        expect(notices()[0]).toContain('Cliente hoje na rede de: Parceiro Antigo Dono');
        expect(notices()[0]).toContain('com este CPF: 1');
        expect(notices()[0]).toContain(`https://painel.example.com/partners/${partner.id}`);

        await say(phone, client.documentNumber);
        expect(notices()).toHaveLength(2);
        expect(notices()[1]).toContain('com este CPF: 2');
      });

      it('indicates once with the registered data, without showing it to the partner', async () => {
        const phone: string = newPhone();
        const partner: Client = await createPartner('Parceiro Liberado', phone, ['1.1']);
        const client: Client = await registered();
        await toCpf(phone, client.documentNumber);

        const result = await releases().release(partner.id, {
          document: client.documentNumber,
          transfer: false,
        });
        expect(result.notified).toBe(true);
        expect(harness.sent.at(-1)?.text).toContain('foi liberado para você indicar');
        expect(
          releases().release(partner.id, { document: client.documentNumber, transfer: false }),
        ).rejects.toThrow('já está liberado');

        // Na mesma conversa: digita o CPF de novo e pula nascimento, WhatsApp e e-mail.
        const replies: string[] = await say(phone, client.documentNumber);
        expect(replies[0]).toContain('está liberado para você indicar');
        expect(await step(phone)).toBe('AWAITING_ASSET_TYPE');
        await say(phone, '2');
        await say(phone, 'BRA2E19');
        await say(phone, 'Volvo FH 540');
        await say(phone, '2020');
        await say(phone, '50000');
        const summary: string = (await say(phone, 'SEM ENTRADA')).join('\n');
        expect(summary).toContain('WhatsApp: o que já está no cadastro');
        expect(summary).toContain('Conta corrente: o que já está no cadastro');
        for (const secret of ['cadastro@example.com', '98765', '05/03/1980', 'do Cadastro']) {
          expect(summary).not.toContain(secret);
        }
        const menu: string = (await say(phone, '2'))[0] ?? '';
        expect(menu).not.toContain('E-mail');
        expect(menu).not.toContain('Conta corrente');
        const last = /(\d+) - Valor do bem e entrada/.exec(menu);
        await say(phone, last?.[1] ?? '');
        await say(phone, '60000');
        expect((await say(phone, 'SEM ENTRADA')).join('\n')).toContain('Confira os dados');

        const before: number = harness.sent.length;
        await say(phone, '1');
        const link = harness.sent.slice(before).find((m) => m.text.includes('/aceite'));
        expect(link?.phone).toBe(client.phone as string);
        expect(link?.text).toContain('Cliente');

        const after: Client = await reload(client.id);
        expect(after.name).toBe('Cliente do Cadastro');
        expect(after.email).toBe('cadastro@example.com');
        expect(after.masterAgent?.id).toBe(client.masterAgent?.id);
        const proposals = await harness.orm.em
          .fork()
          .find(CreditProposal, { client: client.id, partner: partner.id });
        expect(proposals).toHaveLength(1);
        expect(proposals[0].responsibleName).toBe('Cliente do Cadastro');
        expect(proposals[0].responsiblePhone).toBe(client.phone as string);

        // A liberação valeu para uma indicação.
        const activity = await new PartnersService(harness.orm.em.fork()).botActivity(partner.id);
        expect(activity.blocked[0].client?.agentName).toBe('Parceiro Antigo Dono');
        expect(activity.blocked[0].release?.proposalId).toBe(proposals[0].id);
        expect(activity.blocked[0].release?.usedAt).toBeTruthy();
        expect((await toCpf(phone, client.documentNumber))[0]).toContain('já tem cadastro ativo');
      });

      it('asks only what is missing and fills the blanks of the record', async () => {
        const phone: string = newPhone();
        const partner: Client = await createPartner('Parceiro Completa', phone, ['1.7']);
        const client: Client = await registered({
          email: undefined,
          birthDate: undefined,
          account: undefined,
        });
        await releases().release(partner.id, { document: client.documentNumber, transfer: true });
        expect((await reload(client.id)).masterAgent?.id).toBe(partner.id);

        await toCpf(phone, client.documentNumber);
        expect(await step(phone)).toBe('AWAITING_BIRTH_DATE');
        await say(phone, '05/03/1981');
        expect(await step(phone)).toBe('AWAITING_RESPONSIBLE_EMAIL');
        await say(phone, 'novo@example.com');
        await say(phone, '1');
        await refinancingVehicle(phone);
        expect((await say(phone, '1'))[0]).toContain('Obrigado pela indicação');
        const after: Client = await reload(client.id);
        expect(after.email).toBe('novo@example.com');
        expect(after.phone).toBe(client.phone);
      });

      it('another partner stays blocked, and a cancelled release blocks again', async () => {
        const phone: string = newPhone();
        const otherPhone: string = newPhone();
        const partner: Client = await createPartner('Parceiro Um', phone);
        await createPartner('Parceiro Dois', otherPhone);
        const client: Client = await registered();
        const { id, notified } = await releases(true).release(partner.id, {
          document: client.documentNumber,
          transfer: false,
        });
        expect(notified).toBe(false); // WhatsApp fora do ar não desfaz a liberação
        expect((await toCpf(otherPhone, client.documentNumber))[0]).toContain('já tem cadastro');
        await releases().cancel(partner.id, id);
        expect((await toCpf(phone, client.documentNumber))[0]).toContain('já tem cadastro');
        expect(releases().cancel(partner.id, id)).rejects.toThrow('não encontrada');
      });

      it('changing the CPF on the summary asks again what came from the record', async () => {
        const phone: string = newPhone();
        const partner: Client = await createPartner('Parceiro Muda CPF', phone, ['1.7']);
        const client: Client = await registered();
        const fresh: string = cpf(`5${unique().slice(-7)}2`);
        harness.documents.push(fresh);
        await releases().release(partner.id, { document: client.documentNumber, transfer: false });
        await toCpf(phone, client.documentNumber);
        await say(phone, '1');
        await refinancingVehicle(phone);
        const menu: string = (await say(phone, '2'))[0] ?? '';
        await say(phone, /(\d+) - CPF/.exec(menu)?.[1] ?? '');
        await say(phone, fresh);
        expect(await step(phone)).toBe('AWAITING_BIRTH_DATE');
        await say(phone, '05/03/1980');
        expect(await step(phone)).toBe('AWAITING_RESPONSIBLE_PHONE');
        const typed: string = newPhone();
        await say(phone, typed);
        await say(phone, 'fresco@example.com');
        await say(phone, '1');
        const summary: string = (await refinancingVehicle(phone)).join('\n');
        expect(summary).toContain('fresco@example.com');
        expect(summary).not.toContain('já está no cadastro');
        await say(phone, '1');
        const created = await harness.orm.em
          .fork()
          .findOneOrFail(Client, { documentNumber: fresh });
        expect(created.phone).toBe(typed.slice(2));
        expect(created.masterAgent?.id).toBe(partner.id);
        // A liberação do outro CPF continua disponível.
        const open = await harness.orm.em
          .fork()
          .count(IndicationRelease, { client: client.id, usedAt: null });
        expect(open).toBe(1);
      });

      it('a released company keeps its record and asks only for the partner owner', async () => {
        const phone: string = newPhone();
        const partner: Client = await createPartner('Parceiro Empresa', phone, ['1.7']);
        const company: Client = await registered({
          personType: 'CORPORATE',
          documentNumber: '11222333000181',
          name: 'TRANSPORTES DO CADASTRO LTDA',
          birthDate: undefined,
        });
        await releases().release(partner.id, { document: '11.222.333/0001-81', transfer: false });
        await startIndication(phone);
        await say(phone, '2'); // Pessoa Jurídica
        const replies: string[] = await say(phone, '11222333000181');
        expect(replies[0]).toContain('O CNPJ 11.222.333/0001-81');
        await say(phone, 'Sócio da Silva');
        await say(phone, cpf(`5${unique().slice(-7)}3`));
        await say(phone, '05/03/1970');
        expect(await step(phone)).toBe('AWAITING_ASSET_TYPE');
        await say(phone, '1');
        await refinancingVehicle(phone);
        const before: number = harness.sent.length;
        await say(phone, '1');
        const link = harness.sent.slice(before).find((m) => m.text.includes('/aceite'));
        expect(link?.phone).toBe(company.phone as string);
        expect(link?.text).toContain('Sócio');
      });

      it('refuses the partner itself, a transfer of another partner and an unknown document', async () => {
        const partner: Client = await createPartner('Parceiro Regras', newPhone());
        const other: Client = await createPartner('Outro Parceiro', newPhone());
        const service = releases();
        expect(
          service.release(partner.id, { document: partner.documentNumber, transfer: false }),
        ).rejects.toThrow('próprio parceiro');
        expect(
          service.release(partner.id, { document: other.documentNumber, transfer: true }),
        ).rejects.toThrow('também é de um parceiro');
        expect(
          service.release(partner.id, { document: cpf('512345678'), transfer: false }),
        ).rejects.toThrow('Não há cadastro ativo');
      });
    });

    it('a vehicle that is not paid off ends the track without saving and goes back to the products', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Duas Linhas', phone, ['1.1', '1.7']);
      const clientCpf: string = cpf(`4${unique().slice(-7)}2`);
      harness.documents.push(clientCpf);
      await toVehicle(phone, clientCpf);

      await say(phone, '1'); // caminhão
      const replies: string[] = await say(phone, '2');
      expect(replies[0]).toContain('só para veículos quitados');
      expect(replies[0]).toContain('outro produto');
      expect(replies.join('\n')).toContain('Refinanciamento');
      expect(await proposalOf(clientCpf)).toBeUndefined();

      // O termo assinado continua valendo: a nova indicação segue sem pedir outro.
      const menu: string = replies.join('\n');
      const cdc = /(\d+) - Financiamento \(CDC\)/.exec(menu);
      expect(cdc).not.toBeNull();
      expect((await say(phone, cdc?.[1] ?? '1'))[0]).not.toContain('/aceite-parceiro/');
    });

    it('the CDC track does not ask the refinancing questions', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro CDC', phone, ['1.1']);
      const clientCpf: string = cpf(`4${unique().slice(-7)}4`);
      harness.documents.push(clientCpf);
      await startIndication(phone);
      await say(phone, '1');
      await say(phone, 'Carla Cdc');
      await say(phone, clientCpf);
      await say(phone, '05/03/1980');
      await say(phone, newPhone());
      await say(phone, 'carla@example.com');
      await say(phone, '1');
      // F53: modelo e ano, para o operador; sem quitação nem documento.
      expect((await say(phone, 'BRA2E19'))[0]).toContain('marca e o modelo');
      expect((await say(phone, 'Fiat Strada'))[0]).toContain('ano de fabricação');
      expect((await say(phone, '1949'))[0]).toContain('Ano inválido');
      expect((await say(phone, '2019'))[0]).toContain('valor total do bem');
    });
  });

  describe('F24: health insurance questionnaire', () => {
    async function healthOf(clientCpf: string): Promise<Record<string, unknown> | undefined> {
      const rows: Record<string, unknown>[] = await harness.orm.em
        .getConnection()
        .execute(
          'SELECT p.requested_amount, p.asset_type, p.health_quote, s.code AS line FROM credit_proposals p JOIN clients c ON c.id = p.client_id LEFT JOIN product_subclasses s ON s.id = p.product_subclass_id WHERE c.document_number = ?',
          [clientCpf],
        );
      return rows[0];
    }

    it('asks the product questions instead of asset, value and account, and saves the answers', async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Saúde', phone, ['2.1']);
      const clientCpf: string = cpf(`5${unique().slice(-7)}1`);
      harness.documents.push(clientCpf);
      const clientPhone: string = newPhone();

      await startIndication(phone);
      await say(phone, '1'); // Pessoa Física
      await say(phone, 'Sara Saude');
      await say(phone, clientCpf);
      await say(phone, '05/03/1980');
      await say(phone, clientPhone);
      expect((await say(phone, 'sara@example.com'))[0]).toContain('Para quem é o plano?');
      expect(await step(phone)).toBe('AWAITING_QUESTIONNAIRE');
      expect((await say(phone, '3'))[0]).toContain('Opção inválida'); // empresa só na PJ
      expect((await say(phone, '2'))[0]).toContain('cidade e estado');
      expect((await say(phone, 'Campinas'))[0]).toBeDefined();
      await say(phone, 'Campinas/SP');
      await say(phone, '2');
      expect((await say(phone, '10/10/2015'))[0]).toContain('parentesco');
      await say(phone, '2'); // Filho(a)
      await say(phone, '2'); // não tem plano
      await say(phone, '2'); // apartamento
      await say(phone, '1'); // aceita coparticipação
      await say(phone, 'pular');
      const done: string[] = await say(phone, 'Advogado');
      expect(done[0]).toContain('Resumo do Seguro Saúde');
      expect(done[0]).toContain('Filho(a)');
      expect(done[0]).toContain('Confira os dados antes de enviar');
      expect(done.join('\n')).not.toContain('R$');

      // F49: corrigir só o e-mail não refaz as perguntas do plano.
      expect((await say(phone, '2'))[0]).toContain('6 - Plano e pessoas');
      expect((await say(phone, '5'))[0]).toBe('Digite o e-mail do cliente.');
      const edited: string = (await say(phone, 'nova@example.com'))[0] ?? '';
      expect(edited).toContain('E-mail: nova@example.com');
      expect(edited).toContain('Resumo do Seguro Saúde');
      expect(edited).toContain('Filho(a)');
      expect((await say(phone, '1')).join('\n')).toContain('Obrigado pela indicação');

      const toClient: string[] = harness.sent
        .filter((m) => m.phone.endsWith(clientPhone.slice(2)))
        .map((m) => m.text);
      expect(toClient.join('\n')).toContain('cotação de Seguro Saúde');
      expect(toClient.join('\n')).not.toContain('R$');

      const row = await healthOf(clientCpf);
      expect(row).toMatchObject({ requested_amount: '0.00', asset_type: null, line: '2.1' });
      expect(row?.health_quote).toMatchObject({
        planFor: 'FAMILY',
        city: 'Campinas',
        state: 'SP',
        livesCount: 2,
        lives: [
          { order: 1, relation: 'HOLDER', birthDate: '1980-03-05' },
          { order: 2, relation: 'CHILD', birthDate: '2015-10-10' },
        ],
        currentPlan: null,
        room: 'PRIVATE',
        copay: true,
        hospital: null,
        profession: 'Advogado',
      });
    });
  });

  // F46: o WhatsApp mostra bloco de código em letra de máquina de escrever.
  // Roda por último e confere tudo o que o bot mandou nos testes acima.
  it('F46: no message uses a code block or bold, only the normal WhatsApp font', () => {
    expect(everySent.length).toBeGreaterThan(100);
    for (const text of everySent) {
      expect(text).not.toContain('```');
      // D20: o "0" não aparece entre aspas em nenhuma mensagem.
      expect(text).not.toContain('"0"');
      expect(text).not.toMatch(/\*[^\s*][^*]*\*/);
    }
  });
});
