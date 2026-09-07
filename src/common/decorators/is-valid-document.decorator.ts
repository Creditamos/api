import type {
  ValidationArguments,
  ValidationOptions,
  ValidatorConstraintInterface,
} from 'class-validator';
import { registerDecorator, ValidatorConstraint } from 'class-validator';
import { Document } from '../../value-objects/document.vo';

@ValidatorConstraint({ name: 'IsValidDocument', async: false })
class IsValidDocumentConstraint implements ValidatorConstraintInterface {
  public validate(value: unknown): boolean {
    if (typeof value !== 'string') return false;
    try {
      Document.create(value);
      return true;
    } catch {
      return false;
    }
  }

  public defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be a valid CPF or CNPJ`;
  }
}

export function IsValidDocument(validationOptions?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyKey: string | symbol): void => {
    registerDecorator({
      target: target.constructor,
      propertyName: propertyKey as string,
      options: validationOptions,
      constraints: [],
      validator: IsValidDocumentConstraint,
    });
  };
}
