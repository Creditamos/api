import type { Logger } from '@nestjs/common';

/**
 * F41: trabalho que roda depois de a página receber a resposta (avisos de
 * WhatsApp, a conversa do bot que segue). A decisão já está gravada; a pessoa
 * não fica esperando os envios, e uma falha aqui só vai para o log.
 */
const pending: Set<Promise<void>> = new Set();

export function runAfterResponse(
  logger: Logger,
  label: string,
  task: () => Promise<unknown>,
): void {
  const run: Promise<void> = Promise.resolve()
    .then(task)
    .then(
      () => undefined,
      (error: unknown) => {
        logger.error(`${label}: ${(error as Error).message}`, (error as Error).stack);
      },
    )
    .finally(() => pending.delete(run));
  pending.add(run);
}

/** Para os testes: espera o que ficou rodando depois da resposta. */
export async function settleAfterResponse(): Promise<void> {
  while (pending.size > 0) await Promise.allSettled([...pending]);
}
