import { UniqueConstraintViolationException } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Document } from '../../../value-objects/document.vo';
import { Phone } from '../../../value-objects/phone.vo';
import { BotMessage } from '../../bot-flow/entities/bot-message.entity';
import { indication_released_message } from '../../bot-flow/messages/bot-messages';
import { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import { Client } from '../entities/client.entity';
import { IndicationRelease } from '../entities/indication-release.entity';
import { PARTNER_CLASS_CODE } from './partners.service';

export interface ReleaseResult {
  id: string;
  /** O parceiro recebeu o aviso no WhatsApp. */
  notified: boolean;
}

/** F55: liberação de um CPF ou CNPJ já cadastrado, para uma indicação de um parceiro. */
@Injectable()
export class IndicationReleasesService {
  private readonly logger: Logger = new Logger(IndicationReleasesService.name);

  public constructor(
    private readonly em: EntityManager,
    private readonly whatsapp: WhatsappProvider,
  ) {}

  public async release(
    partnerId: string,
    input: { document: string; transfer: boolean },
    userId?: string,
  ): Promise<ReleaseResult> {
    const partner: Client | null = await this.em.findOne(
      Client,
      { id: partnerId },
      { populate: ['class'] },
    );
    if (partner?.class?.code !== PARTNER_CLASS_CODE) {
      throw new NotFoundException('Parceiro não encontrado');
    }
    if (!partner.isActive) {
      throw new BadRequestException(
        'O parceiro está inativo. Reative o cadastro antes de liberar.',
      );
    }

    let document: Document;
    try {
      document = Document.create(input.document);
    } catch {
      throw new BadRequestException('CPF ou CNPJ inválido.');
    }
    const client: Client | null = await this.em.findOne(
      Client,
      { documentNumber: document.value, isActive: true },
      { populate: ['class', 'masterAgent'] },
    );
    if (!client) {
      throw new NotFoundException('Não há cadastro ativo com este CPF ou CNPJ.');
    }
    if (client.id === partner.id) {
      throw new BadRequestException('Este é o CPF ou CNPJ do próprio parceiro.');
    }
    if (input.transfer && client.class?.code === PARTNER_CLASS_CODE) {
      throw new BadRequestException(
        'Este cadastro também é de um parceiro. Para mudar a rede dele, troque o representante no cadastro.',
      );
    }

    const transferred: boolean = input.transfer && client.masterAgent?.id !== partner.id;
    const release: IndicationRelease = IndicationRelease.create({
      client,
      partner,
      transferred,
      previousAgent: transferred ? client.masterAgent : undefined,
      releasedBy: userId,
    });
    if (transferred) client.masterAgent = partner;
    this.em.persist(release);
    try {
      await this.em.flush();
    } catch (error: unknown) {
      if (error instanceof UniqueConstraintViolationException) {
        throw new ConflictException('Este CPF ou CNPJ já está liberado para o parceiro.');
      }
      throw error;
    }

    return { id: release.id, notified: await this.notify(partner, document) };
  }

  /** Desfaz uma liberação ainda não usada. A transferência do cliente, se houve, fica. */
  public async cancel(partnerId: string, releaseId: string): Promise<{ cancelled: true }> {
    const changed: number = await this.em.nativeUpdate(
      IndicationRelease,
      { id: releaseId, partner: partnerId, usedAt: null, cancelledAt: null },
      { cancelledAt: new Date() },
    );
    if (changed === 0) {
      throw new NotFoundException('Liberação não encontrada ou já usada.');
    }
    return { cancelled: true };
  }

  /** A liberação já está gravada: se o WhatsApp falhar, o painel avisa quem liberou. */
  private async notify(partner: Client, document: Document): Promise<boolean> {
    if (!partner.phone) return false;
    const text: string = indication_released_message(
      document.getFormatted(),
      document.isCpf() ? 'cpf' : 'cnpj',
    );
    if (!(await this.whatsapp.sendMessage(partner.phone, text))) return false;
    try {
      this.em.persist(
        BotMessage.create({ phone: Phone.canonical(partner.phone), direction: 'OUT', text }),
      );
      await this.em.flush();
    } catch (error: unknown) {
      this.logger.warn(`Aviso de liberação não guardado: ${(error as Error).message}`);
    }
    return true;
  }
}
