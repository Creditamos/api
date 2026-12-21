/**
 * Varredura de todas as conversas do bot: cada produto (CDC, Refinanciamento,
 * Seguro Saúde) em PF e PJ, cada item do "Corrigir" do resumo, "Refazer tudo"
 * e o envio; mais número não cadastrado, parceiro sem produto, termo recusado
 * e cancelamento. O parceiro responde sozinho, pelo texto de cada pergunta.
 * Nenhuma conversa pode travar, dar erro ou mandar texto quebrado.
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
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MikroORM } from '@mikro-orm/postgresql';
import { settleAfterResponse } from '../../../common/utils/after-response';
import mikroOrmConfig from '../../../mikro-orm.config';
import { BankRoutingService } from '../../bank-routing/bank-routing.service';
import { Client } from '../../clients/entities/client.entity';
import { ClientClass } from '../../clients/entities/client-class.entity';
import { ClientProductLine } from '../../clients/entities/client-product-line.entity';
import { OperatorRoutingService } from '../../operators/services/operator-routing.service';
import { ProductSubclass } from '../../products/entities/product-subclass.entity';
import { PartnerAcceptanceService } from '../../proposals/services/partner-acceptance.service';
import { StorageService } from '../../storage/storage.service';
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
/** F52: começo de um JPEG; o tipo é reconhecido pelo conteúdo. */
const PHOTO: Buffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

suite('bot flow: every chat end to end (Postgres)', () => {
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

  async function say(phone: string, text: string): Promise<string[]> {
    const before: number = harness.sent.length;
    await harness.bot.handleMessage(phone, text);
    return harness.sent.slice(before).map((message) => message.text);
  }

  /** F52: o parceiro manda uma foto ou um arquivo. */
  async function sendFile(phone: string, bytes: Buffer): Promise<string[]> {
    const before: number = harness.sent.length;
    await harness.bot.handleMessage(phone, '', { kind: 'image', raw: { bytes } });
    return harness.sent.slice(before).map((message) => message.text);
  }

  async function step(phone: string): Promise<string | undefined> {
    const session: BotSession | null = await harness.orm.em
      .fork()
      .findOne(BotSession, { phone: phone.replace(/^55/, '') });
    return session?.currentStep;
  }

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

  /** Um CPF e um CNPJ novos a cada pedido (a Receita falsa conhece os CNPJs). */
  function newCpf(): string {
    const value: string = cpf(`7${unique().slice(-7)}3`);
    harness.documents.push(value);
    return value;
  }
  function newCnpj(): string {
    const value: string = cnpj(`8${unique()}0001`.slice(0, 12));
    harness.documents.push(value);
    harness.receita.set(value, { status: 'found', name: `EMPRESA ${value.slice(0, 6)} LTDA` });
    return value;
  }

  /** Mensagem do bot que não pode aparecer em nenhuma conversa. */
  function checkText(text: string): void {
    expect(text).not.toContain('Ocorreu um erro');
    expect(text).not.toMatch(/undefined|null|NaN|\[object/);
    expect(text).not.toContain('```');
    expect(text).not.toContain('"0"');
    expect(text).not.toContain('0 - Cancelar');
    expect(text).not.toContain('R$ 0,00');
  }

  /** Resposta válida para a pergunta, pelo texto dela. */
  function answerFor(question: string, plan: { corporate: boolean; product: number }): string {
    const rules: [RegExp, () => string][] = [
      [/Qual será o produto/, () => String(plan.product)],
      [/O que você quer corrigir/, () => '1'],
      [/tipo do cliente/, () => (plan.corporate ? '2' : '1')],
      [/CNPJ da empresa/, () => newCnpj()],
      [/É a empresa/, () => '1'],
      [/nome completo/, () => 'Maria Teste da Silva'],
      [/CPF do (cliente|sócio)/, () => newCpf()],
      [/Pessoa \d+ de \d+: qual a data/, () => '05/06/1990'],
      [/parentesco/, () => '1'],
      [/vínculo com a empresa/, () => '1'],
      [/data de nascimento/, () => '10/10/1980'],
      [/telefone \(WhatsApp\)/, () => newPhone()],
      [/e-mail/i, () => 'maria@example.com'],
      [/tipo do bem/, () => '1'],
      [/está quitado/, () => '1'],
      [/placa do veículo/, () => 'BRA2E19'],
      [/marca e o modelo/, () => 'Volvo FH 540'],
      [/ano de fabricação/, () => '2020'],
      [/valor total do bem/, () => '200000'],
      [/valor da entrada/, () => '20000'],
      [/banco da conta corrente/, () => '341'],
      [/número da agência/, () => '1234'],
      [/conta corrente com o dígito/, () => '12345-6'],
      [/Para quem é o plano/, () => (plan.corporate ? '3' : '2')],
      [/cidade e estado/, () => 'Campinas/SP'],
      [/Quantas pessoas/, () => '2'],
      [/CNPJ está aberto/, () => '3'],
      [/Já tem plano/, () => '2'],
      [/enfermaria ou apartamento/, () => '2'],
      [/coparticipação/, () => '1'],
      [/hospital ou laboratório/, () => 'PULAR'],
      [/profissão/, () => 'Arquiteta'],
    ];
    const rule = rules.find(([pattern]) => pattern.test(question));
    if (!rule) throw new Error(`Pergunta sem resposta na varredura: ${question}`);
    return rule[1]();
  }

  /** Responde até o resumo; falha se der erro ou travar na mesma pergunta. */
  async function untilSummary(
    phone: string,
    first: string[],
    plan: { corporate: boolean; product: number },
  ): Promise<string> {
    let replies: string[] = first;
    let repeated = 0;
    let previous = '';
    for (let turn = 0; turn < 60; turn++) {
      replies.forEach(checkText);
      const question: string = replies.at(-1) ?? '';
      if (question.includes('Confira os dados antes de enviar')) return question;
      repeated = question === previous ? repeated + 1 : 0;
      expect(repeated).toBeLessThan(2);
      previous = question;
      replies = /documento do veículo\.$/.test(question)
        ? await sendFile(phone, PHOTO)
        : await say(phone, answerFor(question, plan));
      expect(replies.length).toBeGreaterThan(0);
    }
    throw new Error('A conversa não chegou ao resumo');
  }

  const CASES = [
    { name: 'CDC PF', product: 1, corporate: false },
    { name: 'CDC PJ', product: 1, corporate: true },
    { name: 'Refinanciamento PF', product: 2, corporate: false },
    { name: 'Refinanciamento PJ', product: 2, corporate: true },
    { name: 'Seguro Saúde PF', product: 3, corporate: false },
    { name: 'Seguro Saúde PJ', product: 3, corporate: true },
  ];

  for (const plan of CASES) {
    it(`${plan.name}: chega ao resumo, corrige cada item, refaz tudo e envia`, async () => {
      const phone: string = newPhone();
      await createPartner('Parceiro Varredura', phone, ['1.1', '1.7', '2.1']);
      const afterTerm: string[] = await startIndication(phone);
      let summary: string = await untilSummary(phone, afterTerm, plan);

      const menu: string = (await say(phone, '2'))[0] ?? '';
      checkText(menu);
      const items: number = (menu.match(/^\d+ - /gm) ?? []).length;
      expect(items).toBeGreaterThan(5);
      expect(menu).toContain(`${items} - Refazer tudo`);

      for (let item = 1; item <= items; item++) {
        if (item > 1) {
          checkText((await say(phone, '2'))[0] ?? '');
        }
        summary = await untilSummary(phone, await say(phone, String(item)), plan);
        expect(summary).toContain('1 - Confirmar e enviar');
      }

      const done: string[] = await say(phone, '1');
      done.forEach(checkText);
      expect(done[0]).toBe('Obrigado pela indicação, em breve retornaremos.');
      const link: string = done.find((text) => text.includes('/aceite/')) ?? '';
      expect(link).toMatch(plan.corporate ? /para a empresa/ : /para você/);
      expect(await step(phone)).toBe('IDLE');
    });
  }

  it('número não cadastrado, parceiro sem produto, termo recusado e cancelamento', async () => {
    const stranger: string = newPhone();
    const notRegistered: string[] = await say(stranger, 'oi');
    notRegistered.forEach(checkText);
    expect(notRegistered[0]).toContain('Não encontramos este número');

    const noLines: string = newPhone();
    await createPartner('Parceiro Sem Produto', noLines, []);
    await say(noLines, 'oi');
    const closed = await signTerm(noLines);
    closed.replies.forEach(checkText);
    expect(closed.replies.join('\n')).toContain('não está habilitado');

    const declines: string = newPhone();
    await createPartner('Parceiro Recusa', declines, ['1.1']);
    await say(declines, 'oi');
    const declined = await signTerm(declines, 'reject');
    declined.replies.forEach(checkText);
    expect(declined.replies.join('\n')).toContain('Indicação encerrada');

    const cancels: string = newPhone();
    await createPartner('Parceiro Cancela', cancels, ['1.1', '1.7']);
    await startIndication(cancels);
    await say(cancels, '1');
    // F50: o "0" não cancela mais; é só uma resposta inválida.
    const zero: string[] = await say(cancels, '0');
    zero.forEach(checkText);
    expect(zero.join('\n')).not.toContain('Indicação cancelada');
    await say(cancels, '1');
    const cancelled: string[] = await say(cancels, 'X');
    cancelled.forEach(checkText);
    expect(cancelled[0]).toContain('Indicação cancelada');
    const again: string[] = await say(cancels, 'oi');
    again.forEach(checkText);
    expect(again.join('\n')).toContain('Você já assinou o termo');
  });
});
