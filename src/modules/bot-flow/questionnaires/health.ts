import type {
  Answers,
  ParseResult,
  Question,
  Questionnaire,
  QuestionnaireContext,
} from './questionnaire';

/**
 * F24 (D15): perguntas do Seguro Saúde. O bot só coleta e encaminha: a
 * cotação é feita por um corretor ou operador. Nunca pergunta sobre doenças
 * (dado sensível): a declaração de saúde fica com a operadora, na contratação.
 */

export type HealthPlanFor = 'SELF' | 'FAMILY' | 'COMPANY';
export type HealthRelation =
  | 'HOLDER'
  | 'SPOUSE'
  | 'CHILD'
  | 'PARENT'
  | 'RELATIVE'
  | 'PARTNER'
  | 'EMPLOYEE'
  | 'DEPENDENT';

export interface HealthLife {
  /** 1 é o titular (PF) ou o responsável (PJ). */
  order: number;
  relation: HealthRelation;
  /** AAAA-MM-DD; ausente quando a pessoa não foi detalhada (mais de 29 pessoas). */
  birthDate: string | null;
}

export interface HealthQuote {
  planFor: HealthPlanFor;
  city: string;
  state: string;
  livesCount: number;
  lives: HealthLife[];
  /** Só na PJ. */
  cnpjAge: 'UNDER_6_MONTHS' | '6_MONTHS_TO_2_YEARS' | 'OVER_2_YEARS' | null;
  /** Plano de hoje (operadora e tempo), para a portabilidade de carências. */
  currentPlan: string | null;
  room: 'WARD' | 'PRIVATE';
  copay: boolean;
  hospital: string | null;
  /** Só na PF, para os planos por adesão. */
  profession: string | null;
}

/** Acima disso, o bot não pergunta pessoa por pessoa: o corretor pede a lista. */
export const HEALTH_MAX_DETAILED_LIVES = 29;
const HEALTH_MAX_LIVES = 999;

export const HEALTH_RELATION_LABELS: Record<HealthRelation, string> = {
  HOLDER: 'Titular',
  SPOUSE: 'Cônjuge',
  CHILD: 'Filho(a)',
  PARENT: 'Pai ou mãe',
  RELATIVE: 'Outro parente',
  PARTNER: 'Sócio',
  EMPLOYEE: 'Funcionário',
  DEPENDENT: 'Dependente',
};

const UFS: ReadonlySet<string> = new Set(
  'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '),
);

const SKIP_WORDS: ReadonlySet<string> = new Set([
  'pular',
  'pula',
  'nao',
  'não',
  'nenhum',
  'nenhuma',
  '-',
]);

const menu = (title: string, options: string[]): string =>
  `${title}\n\`\`\`\n${options.map((option, index) => `${index + 1} - ${option}`).join('\n')}\n\`\`\``;

function pick<T>(text: string, values: T[], prompt: string): ParseResult {
  const index: number = Number(text.trim());
  if (Number.isInteger(index) && index >= 1 && index <= values.length) {
    return { ok: true, value: values[index - 1] };
  }
  return { ok: false, error: `Opção inválida. Digite o número de uma das opções.\n\n${prompt}` };
}

function freeText(text: string, min: number, max: number, error: string): ParseResult {
  const value: string = text.trim().replace(/\s+/g, ' ');
  if (value.length < min || value.length > max || !/\p{L}/u.test(value)) {
    return { ok: false, error };
  }
  return { ok: true, value };
}

/** Data de nascimento de qualquer pessoa do plano (inclusive menores), AAAA-MM-DD. */
export function parseLifeBirthDate(input: string, today: Date = new Date()): string | null {
  const match: RegExpExecArray | null =
    /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(input.trim()) ??
    /^(\d{2})(\d{2})(\d{4})$/.exec(input.trim());
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date: Date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    date.getTime() > today.getTime() ||
    ageAt(date.toISOString().slice(0, 10), today) > 120
  ) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

/** Idade completa numa data (AAAA-MM-DD). */
export function ageAt(birthDate: string, today: Date = new Date()): number {
  const [year, month, day] = birthDate.split('-').map(Number);
  const passed: boolean =
    today.getUTCMonth() + 1 > month ||
    (today.getUTCMonth() + 1 === month && today.getUTCDate() >= day);
  return today.getUTCFullYear() - year - (passed ? 0 : 1);
}

/** As 10 faixas etárias da ANS: 0–18, 19–23, …, 54–58 e 59 ou mais. */
export function ansBand(age: number): string {
  if (age <= 18) return '0 a 18';
  if (age >= 59) return '59 ou mais';
  const start: number = 19 + Math.floor((age - 19) / 5) * 5;
  return `${start} a ${start + 4}`;
}

export function parseCityState(input: string): { city: string; state: string } | null {
  const match: RegExpExecArray | null = /^(.{2,80}?)\s*[/,-]\s*([A-Za-z]{2})$/.exec(input.trim());
  if (!match) return null;
  const state: string = match[2].toUpperCase();
  if (!UFS.has(state) || !/\p{L}/u.test(match[1])) return null;
  return { city: match[1].trim().replace(/\s+/g, ' '), state };
}

function planFor(answers: Answers): HealthPlanFor | undefined {
  return answers.planFor as HealthPlanFor | undefined;
}

function livesCount(answers: Answers): number | undefined {
  return planFor(answers) === 'SELF' ? 1 : (answers.livesCount as number | undefined);
}

function relationOptions(answers: Answers): HealthRelation[] {
  return planFor(answers) === 'COMPANY'
    ? ['PARTNER', 'EMPLOYEE', 'DEPENDENT']
    : ['SPOUSE', 'CHILD', 'PARENT', 'RELATIVE'];
}

function lifeQuestions(answers: Answers): Question[] {
  const total: number | undefined = livesCount(answers);
  if (!total || total < 2 || total > HEALTH_MAX_DETAILED_LIVES) return [];
  const questions: Question[] = [];
  for (let order = 2; order <= total; order += 1) {
    const birthPrompt = `Pessoa ${order} de ${total}: qual a data de nascimento? (dd/mm/aaaa)`;
    questions.push({
      id: `life${order}Birth`,
      prompt: () => birthPrompt,
      parse: (text, _answers, ctx) => {
        const value: string | null = parseLifeBirthDate(text, ctx.now);
        return value ? { ok: true, value } : { ok: false, error: `Data inválida. ${birthPrompt}` };
      },
    });
    questions.push({
      id: `life${order}Relation`,
      prompt: (current) =>
        menu(
          `Pessoa ${order} de ${total}: ${planFor(current) === 'COMPANY' ? 'qual o vínculo com a empresa?' : 'qual o parentesco com o titular?'}`,
          relationOptions(current).map((relation) => HEALTH_RELATION_LABELS[relation]),
        ),
      parse: (text, current) => {
        const options: HealthRelation[] = relationOptions(current);
        return pick(
          text,
          options,
          menu(
            'Escolha:',
            options.map((relation) => HEALTH_RELATION_LABELS[relation]),
          ),
        );
      },
    });
  }
  return questions;
}

const PLAN_PROMPT = (ctx: QuestionnaireContext): string =>
  menu('Para quem é o plano?', [
    'Só para mim',
    'Para mim e minha família',
    ...(ctx.corporate ? ['Para minha empresa (CNPJ ou MEI)'] : []),
  ]);

const CITY_PROMPT = 'Em qual cidade e estado o plano será usado? (ex.: Campinas/SP)';
const ROOM_PROMPT = menu('Prefere enfermaria ou apartamento?', ['Enfermaria', 'Apartamento']);
const COPAY_PROMPT = menu('Aceita coparticipação? Ela deixa a mensalidade mais barata.', [
  'Sim',
  'Não',
]);
const HAS_PLAN_PROMPT = menu('Já tem plano de saúde hoje?', ['Sim', 'Não']);
const CNPJ_AGE_PROMPT = menu('Há quanto tempo o CNPJ está aberto?', [
  'Menos de 6 meses',
  'De 6 meses a 2 anos',
  'Mais de 2 anos',
]);

export const HEALTH_QUESTIONNAIRE: Questionnaire = {
  questions: (answers, ctx) => {
    const questions: Question[] = [
      {
        id: 'planFor',
        prompt: (_a, c) => PLAN_PROMPT(c),
        parse: (text, _a, c) =>
          pick<HealthPlanFor>(
            text,
            c.corporate ? ['SELF', 'FAMILY', 'COMPANY'] : ['SELF', 'FAMILY'],
            PLAN_PROMPT(c),
          ),
      },
      {
        id: 'cityState',
        prompt: () => CITY_PROMPT,
        parse: (text) => {
          const value = parseCityState(text);
          return value
            ? { ok: true, value }
            : { ok: false, error: `Não entendi a cidade. ${CITY_PROMPT}` };
        },
      },
    ];
    if (planFor(answers) !== 'SELF') {
      const family: boolean = planFor(answers) === 'FAMILY';
      const prompt = `Quantas pessoas no total, contando o titular?${family ? ' (mínimo 2)' : ''}`;
      questions.push({
        id: 'livesCount',
        prompt: () => prompt,
        parse: (text) => {
          const count: number = Number(text.trim());
          const min: number = family ? 2 : 1;
          return Number.isInteger(count) && count >= min && count <= HEALTH_MAX_LIVES
            ? { ok: true, value: count }
            : { ok: false, error: `Número inválido. ${prompt}` };
        },
      });
    }
    questions.push(...lifeQuestions(answers));
    if (ctx.corporate) {
      questions.push({
        id: 'cnpjAge',
        prompt: () => CNPJ_AGE_PROMPT,
        parse: (text) =>
          pick(text, ['UNDER_6_MONTHS', '6_MONTHS_TO_2_YEARS', 'OVER_2_YEARS'], CNPJ_AGE_PROMPT),
      });
    }
    questions.push({
      id: 'hasPlan',
      prompt: () => HAS_PLAN_PROMPT,
      parse: (text) => pick(text, [true, false], HAS_PLAN_PROMPT),
    });
    if (answers.hasPlan === true) {
      questions.push({
        id: 'currentPlan',
        prompt: () => 'Qual a operadora e há quanto tempo tem o plano? (ex.: Amil, 3 anos)',
        parse: (text) =>
          freeText(text, 2, 120, 'Digite a operadora e há quanto tempo (ex.: Amil, 3 anos).'),
      });
    }
    questions.push(
      {
        id: 'room',
        prompt: () => ROOM_PROMPT,
        parse: (text) => pick(text, ['WARD', 'PRIVATE'], ROOM_PROMPT),
      },
      {
        id: 'copay',
        prompt: () => COPAY_PROMPT,
        parse: (text) => pick(text, [true, false], COPAY_PROMPT),
      },
      {
        id: 'hospital',
        prompt: () =>
          'Tem algum hospital ou laboratório de preferência? Digite o nome, ou PULAR se não tiver.',
        parse: (text) => {
          if (SKIP_WORDS.has(text.trim().toLowerCase())) return { ok: true, value: null };
          return freeText(text, 2, 120, 'Digite o nome do hospital ou laboratório, ou PULAR.');
        },
      },
    );
    if (!ctx.corporate) {
      questions.push({
        id: 'profession',
        prompt: () => 'Qual a profissão do titular? Serve para os planos por adesão.',
        parse: (text) => freeText(text, 2, 80, 'Digite a profissão do titular (ex.: Advogado).'),
      });
    }
    return questions;
  },
};

/** Monta a cotação a partir das respostas (o titular vem do cadastro). */
export function buildHealthQuote(answers: Answers, ctx: QuestionnaireContext): HealthQuote {
  const plan: HealthPlanFor = planFor(answers) ?? 'SELF';
  const total: number = livesCount(answers) ?? 1;
  const location = answers.cityState as { city: string; state: string };
  const lives: HealthLife[] = [
    {
      order: 1,
      relation: plan === 'COMPANY' ? 'PARTNER' : 'HOLDER',
      birthDate: ctx.holderBirthDate ?? null,
    },
  ];
  if (total <= HEALTH_MAX_DETAILED_LIVES) {
    for (let order = 2; order <= total; order += 1) {
      lives.push({
        order,
        relation: answers[`life${order}Relation`] as HealthRelation,
        birthDate: (answers[`life${order}Birth`] as string | undefined) ?? null,
      });
    }
  }
  return {
    planFor: plan,
    city: location.city,
    state: location.state,
    livesCount: total,
    lives,
    cnpjAge: (answers.cnpjAge as HealthQuote['cnpjAge']) ?? null,
    currentPlan: answers.hasPlan === true ? (answers.currentPlan as string) : null,
    room: answers.room as HealthQuote['room'],
    copay: answers.copay === true,
    hospital: (answers.hospital as string | null | undefined) ?? null,
    profession: (answers.profession as string | undefined) ?? null,
  };
}

const PLAN_LABELS: Record<HealthPlanFor, string> = {
  SELF: 'Só para o titular',
  FAMILY: 'Titular e família',
  COMPANY: 'Empresa',
};

/** Resumo para o parceiro conferir no fim das perguntas. */
export function healthQuoteSummary(quote: HealthQuote, now: Date = new Date()): string {
  const lines: string[] = [
    `Plano: ${PLAN_LABELS[quote.planFor]}`,
    `Cidade: ${quote.city}/${quote.state}`,
    `Pessoas: ${quote.livesCount}`,
    ...quote.lives.map((life) => {
      const age: string = life.birthDate
        ? `${ageAt(life.birthDate, now)} anos (faixa ${ansBand(ageAt(life.birthDate, now))})`
        : 'idade a informar';
      return `  ${life.order}. ${HEALTH_RELATION_LABELS[life.relation]}: ${age}`;
    }),
    ...(quote.livesCount > HEALTH_MAX_DETAILED_LIVES
      ? ['  (as demais pessoas o corretor pede depois)']
      : []),
    ...(quote.cnpjAge
      ? [
          `CNPJ aberto há: ${{ UNDER_6_MONTHS: 'menos de 6 meses', '6_MONTHS_TO_2_YEARS': '6 meses a 2 anos', OVER_2_YEARS: 'mais de 2 anos' }[quote.cnpjAge]}`,
        ]
      : []),
    `Plano atual: ${quote.currentPlan ?? 'não tem'}`,
    `Acomodação: ${quote.room === 'PRIVATE' ? 'apartamento' : 'enfermaria'}`,
    `Coparticipação: ${quote.copay ? 'aceita' : 'não aceita'}`,
    `Preferência: ${quote.hospital ?? 'nenhuma'}`,
    ...(quote.profession ? [`Profissão: ${quote.profession}`] : []),
  ];
  return `Resumo do Seguro Saúde:\n\`\`\`\n${lines.join('\n')}\n\`\`\``;
}
