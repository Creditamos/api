import { describe, expect, it, mock } from 'bun:test';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { CreateLeadDto } from '../dto/create-lead.dto';
import { toLeadResponse } from '../dto/lead-response.dto';
import { LEAD_MAX_FILES, LeadsService, parseFields, parseLabels } from './leads.service';

const PDF = {
  buffer: Buffer.from('%PDF-1.4'),
  mimetype: 'application/pdf',
  size: 8,
  originalname: 'contrato.pdf',
  fieldname: 'contrato_social',
};

function build() {
  const persisted: unknown[] = [];
  const storage = {
    validateDocument: mock((file: { mimetype: string }) => {
      if (file.mimetype !== 'application/pdf') throw new BadRequestException('tipo');
    }),
    saveLeadDocument: mock(async (file: typeof PDF, leadId: string, field: string) => ({
      url: `/uploads/leads/${leadId}/${field}.pdf`,
      key: `leads/${leadId}/${field}.pdf`,
      mimeType: file.mimetype,
      size: file.size,
    })),
  };
  const em = {
    persist: mock((entity: unknown) => {
      persisted.push(entity);
      return { flush: async () => undefined };
    }),
  };
  // biome-ignore lint/suspicious/noExplicitAny: dublês mínimos dos colaboradores
  const service = new LeadsService({} as any, storage as any, em as any, {} as any);
  return { service, storage, persisted };
}

const base: CreateLeadDto = { kind: 'PARTNER', name: 'Maria', phone: '11987654321' };

describe('LeadsService.create', () => {
  it('grava o contato com os campos e os documentos rotulados', async () => {
    const { service, persisted } = build();
    const lead = await service.create(
      {
        ...base,
        person_type: 'CORPORATE',
        document: '12345678000190',
        fields: JSON.stringify([{ name: 'inscricao', label: 'Inscrição estadual', value: '123' }]),
        file_labels: JSON.stringify({ contrato_social: 'Contrato Social' }),
      },
      [PDF],
    );
    expect(persisted).toEqual([lead]);
    expect(lead.status).toBe('NEW');
    expect(lead.fields).toEqual([{ name: 'inscricao', label: 'Inscrição estadual', value: '123' }]);
    expect(lead.documents).toHaveLength(1);
    expect(lead.documents[0]).toMatchObject({
      field: 'contrato_social',
      label: 'Contrato Social',
      fileName: 'contrato.pdf',
      url: `/uploads/leads/${lead.id}/contrato_social.pdf`,
    });
  });

  it('não grava nada quando um dos arquivos é inválido', async () => {
    const { service, storage, persisted } = build();
    const bad = { ...PDF, mimetype: 'application/zip', fieldname: 'outro' };
    await expect(service.create(base, [PDF, bad])).rejects.toThrow(BadRequestException);
    expect(storage.saveLeadDocument).not.toHaveBeenCalled();
    expect(persisted).toEqual([]);
  });

  it(`recusa mais de ${LEAD_MAX_FILES} arquivos`, async () => {
    const { service } = build();
    const files = Array.from({ length: LEAD_MAX_FILES + 1 }, () => PDF);
    await expect(service.create(base, files)).rejects.toThrow(BadRequestException);
  });
});

describe('documentos privados (L25)', () => {
  it('o painel recebe a rota protegida, nunca o caminho no storage', async () => {
    const { service } = build();
    const lead = await service.create(base, [PDF]);
    const response = toLeadResponse(lead);
    expect(response.documents[0].url).toBe(`/api/leads/${lead.id}/documents/0`);
    expect(JSON.stringify(response)).not.toContain('/uploads/');
  });

  it('entrega o arquivo do documento pedido', async () => {
    const { service, storage } = build();
    const lead = await service.create(base, [PDF]);
    const bytes = new Uint8Array([1, 2, 3]);
    const readLeadDocument = mock(async () => bytes);
    const docs = new LeadsService(
      { findOne: async () => lead } as never,
      { ...storage, readLeadDocument } as never,
      {} as never,
      {} as never,
    );
    await expect(docs.getDocument(lead.id, 0)).resolves.toEqual({
      data: bytes,
      mimeType: 'application/pdf',
      fileName: 'contrato.pdf',
    });
    expect(readLeadDocument).toHaveBeenCalledWith(lead.documents[0].url, lead.id);
    await expect(docs.getDocument(lead.id, 1)).rejects.toThrow(NotFoundException);
  });

  it('contato inexistente dá 404', async () => {
    const docs = new LeadsService(
      { findOne: async () => null } as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(docs.getDocument('x', 0)).rejects.toThrow(NotFoundException);
  });
});

describe('parseFields', () => {
  it('ignora entradas malformadas e vazias e corta textos longos', () => {
    const fields = parseFields(
      JSON.stringify([
        { name: 'pix', label: 'Pix', value: ' chave ' },
        { name: 'vazio', label: 'Vazio', value: '   ' },
        { name: 1, value: 'x' },
        'texto',
        { name: 'semRotulo', value: 'abc' },
        { name: 'longo', label: 'Longo', value: 'a'.repeat(3000) },
      ]),
    );
    expect(fields.map((field) => field.name)).toEqual(['pix', 'semRotulo', 'longo']);
    expect(fields[0].value).toBe('chave');
    expect(fields[1].label).toBe('semRotulo');
    expect(fields[2].value).toHaveLength(2000);
  });

  it('recusa JSON inválido ou que não seja lista', () => {
    expect(() => parseFields('{')).toThrow(BadRequestException);
    expect(() => parseFields('{"a":1}')).toThrow(BadRequestException);
  });

  it('aceita ausência de campos', () => {
    expect(parseFields(undefined)).toEqual([]);
  });
});

describe('parseLabels', () => {
  it('mantém só rótulos em texto e ignora JSON inválido', () => {
    expect(parseLabels(JSON.stringify({ cnh: 'CNH', n: 1 }))).toEqual({ cnh: 'CNH' });
    expect(parseLabels('{')).toEqual({});
    expect(parseLabels('[]')).toEqual({});
  });
});
