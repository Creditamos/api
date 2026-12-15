import type { Supplier } from '../../suppliers/supplier.entity';
import type { Operator } from '../entities/operator.entity';

export interface OperatorSupplierRef {
  id: string;
  code: string;
  name: string;
}

export interface OperatorProductRef {
  id: string;
  code: string;
  name: string;
}

/** F05 e F06: produtos e DDDs do operador. */
export interface OperatorLinks {
  products: OperatorProductRef[];
  areaCodes: string[];
}

export interface OperatorResponse {
  id: string;
  supplier: OperatorSupplierRef | null;
  code: string;
  fullName: string;
  cpf: string;
  rg: string | null;
  birthDate: string | null;
  phone: string | null;
  email: string | null;
  region: string | null;
  isActive: boolean;
  isDefault: boolean;
  products: OperatorProductRef[];
  areaCodes: string[];
  createdAt: string;
}

export function toOperatorSupplierRef(
  supplier: Supplier | null | undefined,
): OperatorSupplierRef | null {
  if (!supplier) return null;
  return { id: supplier.id, code: supplier.code, name: supplier.name };
}

export function toOperatorResponse(
  operator: Operator,
  links: OperatorLinks = { products: [], areaCodes: [] },
): OperatorResponse {
  return {
    id: operator.id,
    supplier: toOperatorSupplierRef(operator.supplier),
    code: operator.code,
    fullName: operator.fullName,
    cpf: operator.cpf,
    rg: operator.rg ?? null,
    birthDate: operator.birthDate ? new Date(operator.birthDate).toISOString() : null,
    phone: operator.phone ?? null,
    email: operator.email ?? null,
    region: operator.region ?? null,
    isActive: operator.isActive,
    isDefault: operator.isDefault,
    products: links.products,
    areaCodes: links.areaCodes,
    createdAt: operator.createdAt.toISOString(),
  };
}

export function toOperatorResponseList(
  operators: Operator[],
  links: Map<string, OperatorLinks> = new Map(),
): OperatorResponse[] {
  return operators.map((operator) => toOperatorResponse(operator, links.get(operator.id)));
}
