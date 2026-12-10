import { describe, expect, it } from 'bun:test';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateOperatorDto } from '../../modules/operators/dto/operator.dto';
import { translateErrorMessage, validationErrorsToMessages } from './error-messages';

describe('P52 — mensagens em português', () => {
  it('traduz as mensagens genéricas das exceções', () => {
    expect(translateErrorMessage('Client not found')).toBe('Cliente não encontrado.');
    expect(translateErrorMessage('Proposal not found')).toBe('Proposta não encontrada.');
    expect(translateErrorMessage('Client class not found: 123')).toBe('Classe não encontrada.');
    expect(translateErrorMessage('Roles not found: a, b')).toBe('Perfis não encontrados.');
    expect(translateErrorMessage('Supplier code already in use: 341')).toBe(
      'Este código já está em uso por outro fornecedor.',
    );
    expect(translateErrorMessage('Internal server error')).toContain('Erro inesperado');
    expect(translateErrorMessage('Cannot transition from REJECTED to APPROVED')).toBe(
      'Esta mudança de status não é permitida.',
    );
    expect(translateErrorMessage('CPF/CNPJ já cadastrado.')).toBe('CPF/CNPJ já cadastrado.');
  });

  it('erros de validação viram mensagens com o nome do campo', async () => {
    const dto = plainToInstance(CreateOperatorDto, { code: '', full_name: 'Ab', extra: 1 });
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    const { messages, errors: byField } = validationErrorsToMessages(errors);

    expect(messages).toContain('Nome completo: informe ao menos 3 caracteres.');
    expect(messages).toContain('Fornecedor: preenchimento obrigatório.');
    expect(messages).toContain('Código: preenchimento obrigatório.');
    expect(byField.full_name).toHaveLength(1);
    expect(messages).toContain('O campo "extra" não é aceito aqui.');
    expect(Object.keys(byField)).toContain('full_name');
    expect(messages.some((message) => /must|should/.test(message))).toBe(false);
  });
});
