import { InvalidDocumentException } from '../errors';

export class Document {
  private static readonly CPF_LENGTH = 11;
  private static readonly CNPJ_LENGTH = 14;

  private readonly _digits: string;

  private constructor(digits: string) {
    this._digits = digits;
  }

  public get value(): string {
    return this._digits;
  }

  public static create(input: string): Document {
    const digits: string = input.replace(/\D/g, '');

    if (digits.length === Document.CNPJ_LENGTH) {
      if (!Document.isValidCnpj(digits)) {
        throw new InvalidDocumentException('Invalid CNPJ');
      }
      return new Document(digits);
    }

    if (digits.length === Document.CPF_LENGTH) {
      if (!Document.isValidCpf(digits)) {
        throw new InvalidDocumentException('Invalid CPF');
      }
      return new Document(digits);
    }

    throw new InvalidDocumentException(
      `Document must have ${Document.CPF_LENGTH} or ${Document.CNPJ_LENGTH} digits`,
    );
  }

  public getValue(): string {
    return this._digits;
  }

  public getFormatted(): string {
    if (this.isCnpj()) {
      return this.formatCnpj();
    }
    return this.formatCpf();
  }

  public isCpf(): boolean {
    return this._digits.length === Document.CPF_LENGTH;
  }

  public isCnpj(): boolean {
    return this._digits.length === Document.CNPJ_LENGTH;
  }

  public equals(other: Document): boolean {
    return this._digits === other._digits;
  }

  public toString(): string {
    return this._digits;
  }

  public toJSON(): string {
    return this._digits;
  }

  private formatCpf(): string {
    return this._digits.replace(
      /(\d{3})(\d{3})(\d{3})(\d{2})/,
      '$1.$2.$3-$4',
    );
  }

  private formatCnpj(): string {
    return this._digits.replace(
      /(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/,
      '$1.$2.$3/$4-$5',
    );
  }

  private static isValidCpf(cpf: string): boolean {
    if (/^(\d)\1{10}$/.test(cpf)) {
      return false;
    }

    const digits: number[] = cpf.split('').map(Number);

    let sum: number = 0;
    for (let i = 0; i < 9; i++) {
      sum += digits[i] * (10 - i);
    }
    let remainder: number = (sum * 10) % 11;
    if (remainder === 10) remainder = 0;
    if (remainder !== digits[9]) return false;

    sum = 0;
    for (let i = 0; i < 10; i++) {
      sum += digits[i] * (11 - i);
    }
    remainder = (sum * 10) % 11;
    if (remainder === 10) remainder = 0;

    return remainder === digits[10];
  }

  private static isValidCnpj(cnpj: string): boolean {
    if (/^(\d)\1{13}$/.test(cnpj)) {
      return false;
    }

    const digits: number[] = cnpj.split('').map(Number);

    const weights1: number[] = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum: number = 0;
    for (let i = 0; i < 12; i++) {
      sum += digits[i] * weights1[i];
    }
    let remainder: number = sum % 11;
    const firstCheckDigit: number = remainder < 2 ? 0 : 11 - remainder;
    if (firstCheckDigit !== digits[12]) return false;

    const weights2: number[] = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    sum = 0;
    for (let i = 0; i < 13; i++) {
      sum += digits[i] * weights2[i];
    }
    remainder = sum % 11;
    const secondCheckDigit: number = remainder < 2 ? 0 : 11 - remainder;

    return secondCheckDigit === digits[13];
  }
}
