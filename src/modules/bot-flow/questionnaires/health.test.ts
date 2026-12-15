import { describe, expect, it } from 'bun:test';
import {
  ageAt,
  ansBand,
  buildHealthQuote,
  HEALTH_QUESTIONNAIRE,
  healthQuoteSummary,
  parseCityState,
  parseLifeBirthDate,
} from './health';
import {
  type Answers,
  answerQuestion,
  nextQuestion,
  type QuestionnaireContext,
} from './questionnaire';

const NOW = new Date('2026-12-16T12:00:00Z');

/** Responde em sequência e devolve as respostas e as mensagens do bot. */
function run(ctx: QuestionnaireContext, inputs: string[]) {
  let answers: Answers = {};
  const replies: string[] = [];
  let done = false;
  for (const input of inputs) {
    const outcome = answerQuestion(HEALTH_QUESTIONNAIRE, answers, input, ctx);
    if (outcome.kind === 'error') replies.push(outcome.reply);
    else {
      answers = outcome.answers;
      if (outcome.kind === 'next') replies.push(outcome.reply);
      else done = true;
    }
  }
  return { answers, replies, done };
}

describe('F24: ANS age bands', () => {
  it('uses the 10 bands with the right limits', () => {
    expect(ansBand(0)).toBe('0 a 18');
    expect(ansBand(18)).toBe('0 a 18');
    expect(ansBand(19)).toBe('19 a 23');
    expect(ansBand(23)).toBe('19 a 23');
    expect(ansBand(24)).toBe('24 a 28');
    expect(ansBand(53)).toBe('49 a 53');
    expect(ansBand(58)).toBe('54 a 58');
    expect(ansBand(59)).toBe('59 ou mais');
    expect(ansBand(90)).toBe('59 ou mais');
  });

  it('counts the age by the birthday', () => {
    expect(ageAt('2008-12-16', NOW)).toBe(18);
    expect(ageAt('2008-12-17', NOW)).toBe(17);
    expect(ageAt('1967-12-16', NOW)).toBe(59);
    expect(ageAt('1967-12-17', NOW)).toBe(58);
  });
});

describe('F24: answer parsing', () => {
  it('accepts minors and refuses impossible or future dates', () => {
    expect(parseLifeBirthDate('01/02/2020', NOW)).toBe('2020-02-01');
    expect(parseLifeBirthDate('31/02/2020', NOW)).toBeNull();
    expect(parseLifeBirthDate('01/01/2027', NOW)).toBeNull();
    expect(parseLifeBirthDate('01/01/1890', NOW)).toBeNull();
  });

  it('reads city and state', () => {
    expect(parseCityState('Campinas/SP')).toEqual({ city: 'Campinas', state: 'SP' });
    expect(parseCityState('São José dos Campos - sp')).toEqual({
      city: 'São José dos Campos',
      state: 'SP',
    });
    expect(parseCityState('Campinas')).toBeNull();
    expect(parseCityState('Campinas/XX')).toBeNull();
  });
});

describe('F24: health questionnaire', () => {
  it('individual, only for me: no lives question, asks the profession', () => {
    const ctx = { corporate: false, holderBirthDate: '1980-03-05', now: NOW };
    expect(nextQuestion(HEALTH_QUESTIONNAIRE, {}, ctx)?.prompt({}, ctx)).not.toContain('empresa');
    const { answers, done, replies } = run(ctx, [
      '1',
      'Campinas/SP',
      '2',
      '2',
      '1',
      'pular',
      'Advogado',
    ]);
    expect(done).toBe(true);
    expect(replies.join('\n')).not.toContain('Quantas pessoas');
    const quote = buildHealthQuote(answers, ctx);
    expect(quote).toMatchObject({
      planFor: 'SELF',
      city: 'Campinas',
      state: 'SP',
      livesCount: 1,
      lives: [{ order: 1, relation: 'HOLDER', birthDate: '1980-03-05' }],
      cnpjAge: null,
      currentPlan: null,
      room: 'PRIVATE',
      copay: true,
      hospital: null,
      profession: 'Advogado',
    });
  });

  it('individual with family: one birth date and relation per person, invalid dates refused', () => {
    const ctx = { corporate: false, holderBirthDate: '1980-03-05', now: NOW };
    const { answers, done, replies } = run(ctx, [
      '2',
      'Recife/PE',
      '1', // mínimo 2
      '3',
      '31/02/1982',
      '10/10/1982',
      '1',
      '05/05/2015',
      '2',
      '1',
      'Amil, 3 anos',
      '1',
      '2',
      'Hospital Português',
      'Professora',
    ]);
    expect(done).toBe(true);
    expect(replies.some((r) => r.startsWith('Número inválido'))).toBe(true);
    expect(replies.some((r) => r.startsWith('Data inválida'))).toBe(true);
    const quote = buildHealthQuote(answers, ctx);
    expect(quote.lives).toEqual([
      { order: 1, relation: 'HOLDER', birthDate: '1980-03-05' },
      { order: 2, relation: 'SPOUSE', birthDate: '1982-10-10' },
      { order: 3, relation: 'CHILD', birthDate: '2015-05-05' },
    ]);
    expect(quote.currentPlan).toBe('Amil, 3 anos');
    expect(healthQuoteSummary(quote, NOW)).toContain('Filho(a): 11 anos (faixa 0 a 18)');
  });

  it('company: partners, employees and dependents, CNPJ age, no profession', () => {
    const ctx = { corporate: true, holderBirthDate: '1975-10-10', now: NOW };
    const first = nextQuestion(HEALTH_QUESTIONNAIRE, {}, ctx)?.prompt({}, ctx) ?? '';
    expect(first).toContain('3 - Para minha empresa');
    const { answers, done, replies } = run(ctx, [
      '3',
      'Belo Horizonte/MG',
      '3',
      '01/01/1990',
      '1',
      '02/02/2000',
      '2',
      '3',
      '2',
      '1',
      '1',
      'não',
    ]);
    expect(done).toBe(true);
    expect(replies.join('\n')).toContain('vínculo com a empresa');
    expect(replies.join('\n')).not.toContain('profissão');
    const quote = buildHealthQuote(answers, ctx);
    expect(quote.lives.map((life) => life.relation)).toEqual(['PARTNER', 'PARTNER', 'EMPLOYEE']);
    expect(quote).toMatchObject({ cnpjAge: 'OVER_2_YEARS', room: 'WARD', copay: true });
  });

  it('more than 29 people: keeps the count and does not ask person by person', () => {
    const ctx = { corporate: true, holderBirthDate: '1975-10-10', now: NOW };
    const { answers, done } = run(ctx, ['3', 'Curitiba/PR', '40', '3', '2', '1', '2', 'pular']);
    expect(done).toBe(true);
    const quote = buildHealthQuote(answers, ctx);
    expect(quote.livesCount).toBe(40);
    expect(quote.lives).toHaveLength(1);
    expect(healthQuoteSummary(quote, NOW)).toContain('o corretor pede depois');
  });
});
