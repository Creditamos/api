import { describe, expect, it } from 'bun:test';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateLeadDto } from './create-lead.dto';

// F37 (PROD-05): o pré-cadastro aceitava CPF ou CNPJ só pelo número de dígitos.
async function documentErrors(document: string): Promise<string[]> {
  const dto = plainToInstance(CreateLeadDto, {
    kind: 'PARTNER',
    name: 'Maria da Silva',
    phone: '11987654321',
    document,
  });
  const errors = await validate(dto);
  return errors
    .filter((e) => e.property === 'document')
    .flatMap((e) => Object.values(e.constraints ?? {}));
}

describe('F37 — CPF e CNPJ do pré-cadastro', () => {
  it('aceita CPF e CNPJ válidos, com ou sem máscara', async () => {
    expect(await documentErrors('529.982.247-25')).toEqual([]);
    expect(await documentErrors('11222333000181')).toEqual([]);
    expect(await documentErrors('11.222.333/0001-81')).toEqual([]);
  });

  it('recusa dígitos verificadores errados', async () => {
    expect(await documentErrors('529.982.247-24')).toHaveLength(1);
    expect(await documentErrors('11.222.333/0001-80')).toHaveLength(1);
  });

  it('recusa todos os dígitos iguais', async () => {
    expect(await documentErrors('111.111.111-11')).toHaveLength(1);
    expect(await documentErrors('11.111.111/1111-11')).toHaveLength(1);
  });

  it('recusa tamanho errado', async () => {
    expect(await documentErrors('1234567')).toHaveLength(1);
  });
});
