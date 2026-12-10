import { describe, expect, it } from 'bun:test';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateRoleDto } from '../../roles/dto/role.dto';
import { CreateUserDto } from './user.dto';

// P42: os IDs do banco são UUID v7 (uuidv7()); a validação aceitava só v4.
const V7_ID = '01a25c80-8254-7000-b67b-131cbfeb6a70';

describe('P42 — IDs de perfis e permissões', () => {
  it('aceita UUID v7 em role_ids', async () => {
    const dto = plainToInstance(CreateUserDto, {
      name: 'Ana',
      email: 'ana@example.com',
      password: 'Senha#2026qa',
      role_ids: [V7_ID],
    });
    expect(await validate(dto)).toEqual([]);
  });

  it('aceita UUID v7 em scope_ids', async () => {
    const dto = plainToInstance(CreateRoleDto, { name: 'ANALISTA', scope_ids: [V7_ID] });
    expect(await validate(dto)).toEqual([]);
  });

  it('recusa ID que não é UUID com mensagem em português', async () => {
    const dto = plainToInstance(CreateRoleDto, { name: 'ANALISTA', scope_ids: ['abc'] });
    const [error] = await validate(dto);
    expect(Object.values(error?.constraints ?? {})).toContain('Permissão inválida.');
  });
});
