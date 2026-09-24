import type { Supplier } from '../../suppliers/supplier.entity';
import type { Operator } from '../entities/operator.entity';

export interface OperatorSupplierRef {
  id: string;
  code: string;
  name: string;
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
  createdAt: string;
}

export function toOperatorSupplierRef(
  supplier: Supplier | null | undefined,
): OperatorSupplierRef | null {
  if (!supplier) return null;
  return { id: supplier.id, code: supplier.code, name: supplier.name };
}

export function toOperatorResponse(operator: Operator): OperatorResponse {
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
    createdAt: operator.createdAt.toISOString(),
  };
}

export function toOperatorResponseList(operators: Operator[]): OperatorResponse[] {
  return operators.map(toOperatorResponse);
}
