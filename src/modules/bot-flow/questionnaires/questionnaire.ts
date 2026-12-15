/**
 * F24: perguntas por produto. Cada produto descreve a sua sequência; o bot só
 * pergunta a próxima, valida a resposta e guarda. Um produto novo ganha a sua
 * sequência sem reescrever o bot (um único passo, AWAITING_QUESTIONNAIRE).
 */
export type Answers = Record<string, unknown>;

/** O que o bot já sabe antes das perguntas do produto. */
export interface QuestionnaireContext {
  corporate: boolean;
  /** Data de nascimento do titular (PF) ou do responsável (PJ), AAAA-MM-DD. */
  holderBirthDate?: string;
  now: Date;
}

export type ParseResult = { ok: true; value: unknown } | { ok: false; error: string };

export interface Question {
  id: string;
  prompt: (answers: Answers, ctx: QuestionnaireContext) => string;
  parse: (text: string, answers: Answers, ctx: QuestionnaireContext) => ParseResult;
}

export interface Questionnaire {
  /** A sequência depende das respostas anteriores (ex.: uma pergunta por pessoa). */
  questions: (answers: Answers, ctx: QuestionnaireContext) => Question[];
}

/** Próxima pergunta sem resposta, ou null quando o questionário terminou. */
export function nextQuestion(
  questionnaire: Questionnaire,
  answers: Answers,
  ctx: QuestionnaireContext,
): Question | null {
  return questionnaire.questions(answers, ctx).find((q) => !(q.id in answers)) ?? null;
}

export type AnswerOutcome =
  | { kind: 'error'; reply: string }
  | { kind: 'next'; answers: Answers; reply: string }
  | { kind: 'done'; answers: Answers };

/** Aplica a resposta à pergunta da vez e diz o que vem depois. */
export function answerQuestion(
  questionnaire: Questionnaire,
  answers: Answers,
  text: string,
  ctx: QuestionnaireContext,
): AnswerOutcome {
  const current: Question | null = nextQuestion(questionnaire, answers, ctx);
  if (!current) return { kind: 'done', answers };
  const parsed: ParseResult = current.parse(text, answers, ctx);
  if (!parsed.ok) return { kind: 'error', reply: parsed.error };
  const updated: Answers = { ...answers, [current.id]: parsed.value };
  const following: Question | null = nextQuestion(questionnaire, updated, ctx);
  if (!following) return { kind: 'done', answers: updated };
  return { kind: 'next', answers: updated, reply: following.prompt(updated, ctx) };
}
