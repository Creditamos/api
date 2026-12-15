import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ProductSubclass } from '../../products/entities/product-subclass.entity';
import { Client } from '../entities/client.entity';
import { ClientProductLine } from '../entities/client-product-line.entity';

export interface ProductLineView {
  id: string;
  code: string;
  name: string;
}

/**
 * F23: em quais linhas de produto cada parceiro está habilitado. O bot mostra
 * só essas linhas na hora da indicação.
 */
@Injectable()
export class ProductLinesService {
  public constructor(private readonly em: EntityManager) {}

  public async list(clientId: string): Promise<ProductLineView[]> {
    const lines: ClientProductLine[] = await this.em.find(
      ClientProductLine,
      { client: clientId },
      { populate: ['productSubclass'], orderBy: { productSubclass: { code: 'ASC' } } },
    );
    return lines.map((line) => toView(line.productSubclass));
  }

  /** Troca as linhas do parceiro pelas informadas. */
  public async replace(clientId: string, subclassIds: string[]): Promise<ProductLineView[]> {
    const ids: string[] = [...new Set(subclassIds)];
    await this.em.transactional(async (em) => {
      const client: Client | null = await em.findOne(Client, { id: clientId });
      if (!client) throw new NotFoundException('Cliente não encontrado');

      const subclasses: ProductSubclass[] = ids.length
        ? await em.find(ProductSubclass, { id: { $in: ids }, isActive: true })
        : [];
      if (subclasses.length !== ids.length) {
        throw new BadRequestException('Linha de produto inexistente ou inativa');
      }

      const current: ClientProductLine[] = await em.find(ClientProductLine, { client: clientId });
      for (const line of current) {
        if (!ids.includes(line.productSubclass.id)) em.remove(line);
      }
      const kept: Set<string> = new Set(current.map((line) => line.productSubclass.id));
      for (const subclass of subclasses) {
        if (!kept.has(subclass.id)) em.persist(ClientProductLine.create(client, subclass));
      }
    });
    return this.list(clientId);
  }
}

function toView(subclass: ProductSubclass): ProductLineView {
  return { id: subclass.id, code: subclass.code, name: subclass.name };
}
