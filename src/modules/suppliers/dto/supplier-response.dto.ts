import type { Supplier } from '../supplier.entity';
import type { SupplierClass } from '../entities/supplier-class.entity';
import type { SupplierSubclass } from '../entities/supplier-subclass.entity';

export interface SupplierClassRef {
  id: string;
  code: string;
  name: string;
}

export interface SupplierResponse {
  id: string;
  code: string;
  name: string;
  class: SupplierClassRef | null;
  subclass: SupplierClassRef | null;
  isActive: boolean;
  createdAt: string;
}

export interface SupplierClassResponse {
  id: string;
  code: string;
  name: string;
  subclasses: SupplierClassRef[];
}

export function toSupplierClassRef(target:
  | SupplierClass
  | SupplierSubclass
  | null
  | undefined,
): SupplierClassRef | null {
  if (!target) return null;
  return { id: target.id, code: target.code, name: target.name };
}

export function toSupplierResponse(supplier: Supplier): SupplierResponse {
  return {
    id: supplier.id,
    code: supplier.code,
    name: supplier.name,
    class: toSupplierClassRef(supplier.class),
    subclass: toSupplierClassRef(supplier.subclass),
    isActive: supplier.isActive,
    createdAt: supplier.createdAt.toISOString(),
  };
}

export function toSupplierResponseList(suppliers: Supplier[]): SupplierResponse[] {
  return suppliers.map(toSupplierResponse);
}

export function toSupplierClassResponse(
  supplierClass: SupplierClass,
  subclasses: SupplierSubclass[],
): SupplierClassResponse {
  return {
    id: supplierClass.id,
    code: supplierClass.code,
    name: supplierClass.name,
    subclasses: subclasses
      .map(toSupplierClassRef)
      .filter((ref): ref is SupplierClassRef => ref !== null),
  };
}